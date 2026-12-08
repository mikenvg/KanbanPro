require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const session = require("express-session");

const Usuario = require("./server/models/Usuario");
const Proyecto = require("./server/models/Proyecto");
const Tarjeta = require("./server/models/Tarjeta");
const { crearDatosDemo } = require("./server/datos-demo");
const { conectarMongo } = require("./server/conexion");

const app = express();
const port = process.env.PORT || 3000;

// Error con código HTTP. Las rutas lo lanzan y el middleware de errores del final
// lo convierte en una respuesta { error } con ese código.
class ErrorHttp extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

// Lee el cuerpo JSON de las peticiones. El límite evita peticiones enormes (413).
app.use(express.json({ limit: "100kb" }));
// Sesión guardada en el servidor; el navegador solo recibe una cookie con su id.
// httpOnly impide leerla desde JavaScript y sameSite=lax la protege frente a CSRF.
// Caduca a las 8 horas.
app.use(session({
  name: "gestor_tareas_sid",
  secret: process.env.SESSION_SECRET || "kanbanpro-secreto-de-desarrollo",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8,
  },
}));
// Solo se publica la carpeta public/ (y SortableJS desde node_modules), así
// el navegador no puede descargar server.js, package.json ni los datos demo.
app.use("/vendor/sortablejs", express.static(path.join(__dirname, "node_modules", "sortablejs")));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/estado", (req, res) => {
  res.json({ conectado: mongoose.connection.readyState === 1 });
});

// Protege toda la API: salvo /api/estado y /api/auth/*, hace falta sesión para el resto.
app.use("/api", (req, res, siguiente) => {
  if (req.path === "/estado" || req.path.startsWith("/auth/")) return siguiente();
  if (!req.session.usuarioId) throw new ErrorHttp(401, "Debes iniciar sesión");
  siguiente();
});

app.get("/api/usuarios", async (req, res) => {
  const usuarios = await Usuario.find().select("nombre email").sort({ nombre: 1 });
  res.json(usuarios);
});

// Proyectos donde el usuario es propietario, editor o lector, con su rol añadido.
app.get("/api/proyectos", async (req, res) => {
  const usuarioId = req.session.usuarioId;
  const proyectos = await Proyecto.find(filtroProyectosDe(usuarioId)).sort({ createdAt: 1 });
  res.json(proyectos.map((proyecto) => conRol(proyecto, usuarioId)));
});

// El propietario siempre es el usuario de la sesión, nunca lo que mande el cliente.
app.post("/api/proyectos", async (req, res) => {
  const usuarioId = req.session.usuarioId;
  const nombre = textoObligatorio(req.body?.nombre, "El nombre del proyecto es obligatorio");
  await comprobarNombreLibre(nombre, usuarioId);

  const proyecto = await Proyecto.create({ nombre, propietario: usuarioId });
  res.status(201).json(conRol(proyecto, usuarioId));
});

// Solo el propietario puede renombrar el proyecto o cambiar editores y lectores.
app.patch("/api/proyectos/:id", async (req, res) => {
  const usuarioId = req.session.usuarioId;
  const proyecto = await proyectoDelPropietario(req.params.id, usuarioId, "modificar");
  const { nombre, miembros, lectores } = req.body || {};

  if (nombre !== undefined) {
    proyecto.nombre = textoObligatorio(nombre, "El nombre del proyecto es obligatorio");
    await comprobarNombreLibre(proyecto.nombre, usuarioId, proyecto._id);
  }

  if (miembros !== undefined || lectores !== undefined) {
    const propietarioId = proyecto.propietario.toString();
    // Si solo llega una de las dos listas, la otra conserva sus valores actuales.
    const actuales = (lista) => lista.map(String).filter((id) => id !== propietarioId);
    const editores = idsUnicos(miembros ?? actuales(proyecto.miembros));
    const soloLectura = idsUnicos(lectores ?? actuales(proyecto.lectores));

    if (!editores || !soloLectura) {
      throw new ErrorHttp(400, "Miembros y lectores deben ser listas de usuarios");
    }
    if ([...editores, ...soloLectura].includes(propietarioId)) {
      throw new ErrorHttp(400, "El propietario no puede ser miembro ni lector");
    }
    if (editores.some((id) => soloLectura.includes(id))) {
      throw new ErrorHttp(400, "Un usuario no puede ser editor y lector a la vez");
    }
    if (!(await existenUsuarios([...editores, ...soloLectura]))) {
      throw new ErrorHttp(400, "Alguno de los usuarios no existe");
    }

    proyecto.miembros = editores;
    proyecto.lectores = soloLectura;
  }

  await proyecto.save();
  res.json(conRol(proyecto, usuarioId));
});



// Al eliminar el proyecto se eliminan también sus tarjetas.
app.delete("/api/proyectos/:id", async (req, res) => {
  const proyecto = await proyectoDelPropietario(req.params.id, req.session.usuarioId, "eliminar");
  await Tarjeta.deleteMany({ proyecto: proyecto._id });
  await proyecto.deleteOne();
  res.status(204).send();
});

// Tarjetas de los proyectos del usuario más las que le han compartido sueltas.
app.get("/api/tarjetas", async (req, res) => {
  const usuarioId = req.session.usuarioId;
  const proyectos = await Proyecto.find(filtroProyectosDe(usuarioId)).select("_id");
  const filtro = {
    $or: [
      { proyecto: { $in: proyectos.map((proyecto) => proyecto._id) } },
      { compartidaCon: usuarioId },
    ],
  };
  if (req.query.proyecto) filtro.proyecto = idValido(req.query.proyecto);

  const tarjetas = await Tarjeta.find(filtro).sort({ createdAt: 1 });
  res.json(tarjetas);
});

// Hace falta ser propietario o editor del proyecto para crear tarjets.

app.post("/api/tarjetas", async (req, res) => {
  const usuarioId = req.session.usuarioId;
  const proyectoId = req.body?.proyecto;
  const proyecto = mongoose.isValidObjectId(proyectoId) ? await Proyecto.findById(proyectoId) : null;
  const rol = proyecto && rolEnProyecto(proyecto, usuarioId);

  if (!rol) throw new ErrorHttp(404, "Proyecto no encontrado");
  if (!puedeEditar(rol)) throw new ErrorHttp(403, "Tienes acceso de solo lectura a este proyecto");

  const campos = camposEditablesTarjeta(req.body);
  campos.titulo = textoObligatorio(campos.titulo, "El título de la tarjeta es obligatorio");
  await validarUsuariosTarjeta(campos, proyecto);

  const tarjeta = await Tarjeta.create({ ...campos, proyecto: proyecto._id, creadaPor: usuarioId });
  res.status(201).json(tarjeta);
});

// tarjetaEditable() lanza 404/403 si el usuario no puede modificar la tarjeta.
app.patch("/api/tarjetas/:id", async (req, res) => {
  const { tarjeta, proyecto } = await tarjetaEditable(req.params.id, req.session.usuarioId);
  const campos = camposEditablesTarjeta(req.body);
  if (campos.titulo !== undefined) {
    campos.titulo = textoObligatorio(campos.titulo, "El título de la tarjeta es obligatorio");
  }
  await validarUsuariosTarjeta(campos, proyecto);

  tarjeta.set(campos);
  await tarjeta.save();
  res.json(tarjeta);
});

app.delete("/api/tarjetas/:id", async (req, res) => {
  const { tarjeta } = await tarjetaEditable(req.params.id, req.session.usuarioId);
  await tarjeta.deleteOne();
  res.status(204).send();
});

// Valida los datos, crea el usuario e inicia la sesión directamente.


app.post("/api/auth/registro", async (req, res) => {
  const { nombre, email, password } = req.body || {};

  if (!esTexto(nombre) || !esTexto(email) || !esTexto(password) || !nombre.trim() || !email.trim() || !password) {
    throw new ErrorHttp(400, "Nombre, email y contraseña son obligatorios");
  }
  // bcrypt solo usa los primeros 72 bytes de la contraseña.
  if (password.length < 6 || password.length > 72) {
    throw new ErrorHttp(400, "La contraseña debe tener entre 6 y 72 caracteres");
  }
  if (await Usuario.exists({ email: email.toLowerCase().trim() })) {
    throw new ErrorHttp(409, "Ya existe un usuario con ese email");
  }

  const usuario = await Usuario.create({ nombre, email, password });
  await iniciarSesion(req, usuario);
  res.status(201).json(datosPublicos(usuario));
});


// El mismo mensaje para email o contraseña incorrectos.
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};

  // Comprueba que son textos y  evita inyecciones en la consulta.
  if (!esTexto(email) || !esTexto(password) || !email.trim() || !password) {
    throw new ErrorHttp(400, "Email y contraseña son obligatorios");
  }

  const usuario = await Usuario.findOne({ email: email.toLowerCase().trim() });
  if (!usuario || !(await usuario.comprobarPassword(password))) {
    throw new ErrorHttp(401, "Email o contraseña incorrectos");
  }

  await iniciarSesion(req, usuario);
  res.json(datosPublicos(usuario));
});

app.get("/api/auth/sesion", async (req, res) => {
  const usuario = req.session.usuarioId
    && await Usuario.findById(req.session.usuarioId).select("nombre email");

  if (!usuario) return res.status(401).json({ autenticado: false, error: "No hay sesión iniciada" });
  res.json({ autenticado: true, usuario });
});

app.post("/api/auth/logout", (req, res, siguiente) => {
  req.session.destroy((error) => {
    if (error) return siguiente(error);
    res.clearCookie("gestor_tareas_sid");
    res.json({ cerrado: true });
  });
});


// Cualquier otra ruta de la API que no exista.
app.use("/api", () => {
  throw new ErrorHttp(404, "Ruta de la API no encontrada");
});

// Todas las respuestas de error tienen la forma { error: "mensaje" }.
//  Los 500 se registran en consola sin mostrar detalles al cliente.
app.use((error, req, res, siguiente) => {
  const { estado, mensaje } = traducirError(error);
  if (estado >= 500) console.error(error);
  if (res.headersSent) return siguiente(error);
  res.status(estado).json({ error: mensaje });
});

// Traduce los errores de Express, Mongoose y MongoDB a un código HTTP y un mensaje.
function traducirError(error) {
  if (error instanceof ErrorHttp) return { estado: error.estado, mensaje: error.message };
  if (error.name === "ValidationError") {
    return { estado: 400, mensaje: Object.values(error.errors).map((detalle) => detalle.message).join(". ") };
  }
  if (error.name === "CastError") return { estado: 400, mensaje: "Identificador o valor no válido" };
  if (error.code === 11000) return { estado: 409, mensaje: "Ese registro ya existe" };
  if (error.type === "entity.parse.failed") return { estado: 400, mensaje: "El cuerpo de la petición no es un JSON válido" };
  if (error.type === "entity.too.large") return { estado: 413, mensaje: "La petición es demasiado grande" };
  return { estado: 500, mensaje: "Error interno del servidor" };
}

function esTexto(valor) {
  return typeof valor === "string";
}

function textoObligatorio(valor, mensaje) {
  if (!esTexto(valor) || !valor.trim()) throw new ErrorHttp(400, mensaje);
  return valor.trim();
}

// Un id mal formado devuelve 400 en lugar de provocar un error 500 en Mongoose.
function idValido(id) {
  if (!mongoose.isValidObjectId(id)) throw new ErrorHttp(400, "Identificador no válido");
  return id;
}

// Datos del usuario que se pueden enviar al navegador (nunca el hash de la contraseña).
function datosPublicos(usuario) {
  return { _id: usuario._id, nombre: usuario.nombre, email: usuario.email };
}

// Regenera el id de sesión al entrar para evitar ataques de fijación de sesión.
function iniciarSesion(req, usuario) {
  return new Promise((resolver, rechazar) => {
    req.session.regenerate((error) => {
      if (error) return rechazar(error);
      req.session.usuarioId = usuario._id.toString();
      resolver();
    });
  });
}

// Filtro de MongoDB con los proyectos en los que participa el usuario.
function filtroProyectosDe(usuarioId) {
  return { $or: [{ propietario: usuarioId }, { miembros: usuarioId }, { lectores: usuarioId }] };
}

// Rol del usuario en el proyecto: propietario, editor (miembros), lector o null.
function rolEnProyecto(proyecto, usuarioId) {
  if (proyecto.propietario.equals(usuarioId)) return "propietario";
  if (proyecto.miembros.some((id) => id.equals(usuarioId))) return "editor";
  if (proyecto.lectores.some((id) => id.equals(usuarioId))) return "lector";
  return null;
}

function puedeEditar(rol) {
  return rol === "propietario" || rol === "editor";
}

function conRol(proyecto, usuarioId) {
  return { ...proyecto.toObject(), rol: rolEnProyecto(proyecto, usuarioId) };
}

// Devuelve el proyecto si el usuario es su propietario; si no, 404 o 403.
async function proyectoDelPropietario(proyectoId, usuarioId, accion) {
  const proyecto = await Proyecto.findById(idValido(proyectoId));
  const rol = proyecto && rolEnProyecto(proyecto, usuarioId);

  if (!rol) throw new ErrorHttp(404, "Proyecto no encontrado");
  if (rol !== "propietario") throw new ErrorHttp(403, `Solo el propietario puede ${accion} el proyecto`);
  return proyecto;
}

// Un usuario no puede tener dos proyectos con el mismo nombre.
async function comprobarNombreLibre(nombre, propietario, excluirId) {
  const escapado = nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const repetido = await Proyecto.exists({
    propietario,
    nombre: new RegExp(`^${escapado}$`, "i"),
    ...(excluirId && { _id: { $ne: excluirId } }),
  });
  if (repetido) throw new ErrorHttp(409, "Ya tienes un proyecto con ese nombre");
}

// Normaliza una lista de ids quitando repetidos; devuelve null si no es una lista.
function idsUnicos(lista) {
  if (!Array.isArray(lista)) return null;
  return [...new Set(lista.map(String))];
}

async function existenUsuarios(ids) {
  if (!ids.every((id) => mongoose.isValidObjectId(id))) return false;
  const cantidad = await Usuario.countDocuments({ _id: { $in: ids } });
  return cantidad === ids.length;
}

// Solo estos campos se pueden modificar desde el cliente. Así no se
// puede cambiar el proyecto o el creador de una tarjeta por ejemplo.
function camposEditablesTarjeta(datos = {}) {
  const campos = {};
  ["titulo", "descripcion", "estado", "asignadaA", "compartidaCon"].forEach((campo) => {
    if (datos[campo] !== undefined) campos[campo] = datos[campo];
  });
  if (campos.asignadaA === "") campos.asignadaA = null;
  if (campos.descripcion !== undefined && !esTexto(campos.descripcion)) {
    throw new ErrorHttp(400, "La descripción debe ser un texto");
  }
  return campos;
}


// Solo se puede asignar a participantes del proyecto, y compartir con usuarios que existan.
async function validarUsuariosTarjeta(campos, proyecto) {
  if (campos.asignadaA
    && (!mongoose.isValidObjectId(campos.asignadaA) || !rolEnProyecto(proyecto, campos.asignadaA))) {
    throw new ErrorHttp(400, "Solo puedes asignar la tarjeta a participantes del proyecto");
  }

  if (campos.compartidaCon !== undefined) {
    const compartidaCon = idsUnicos(campos.compartidaCon);
    if (!compartidaCon || !(await existenUsuarios(compartidaCon))) {
      throw new ErrorHttp(400, "Alguno de los usuarios con los que compartes no existe");
    }
    campos.compartidaCon = compartidaCon;
  }
}

// Carga una tarjeta y comprueba que el usuario puede modificarla.
// Tener la tarjeta compartida permite verla (403 al modificar); sin ningún acceso, 404.
async function tarjetaEditable(tarjetaId, usuarioId) {
  const tarjeta = await Tarjeta.findById(idValido(tarjetaId));
  const proyecto = tarjeta && await Proyecto.findById(tarjeta.proyecto);
  const rol = proyecto && rolEnProyecto(proyecto, usuarioId);
  const compartida = tarjeta?.compartidaCon.some((id) => id.equals(usuarioId));

  if (!tarjeta || (!rol && !compartida)) throw new ErrorHttp(404, "Tarjeta no encontrada");
  if (!puedeEditar(rol)) throw new ErrorHttp(403, "Tienes acceso de solo lectura a esta tarjeta");
  return { tarjeta, proyecto };
}

async function iniciarServidor() {
  await conectarMongo(process.env.MONGODB_URI);
  // Si la base de datos está vacía, carga los datos de demostración por si acaso.
  if (await Usuario.countDocuments() === 0) await crearDatosDemo();

  app.listen(port, () => {
    console.log(`Servidor disponible en http://localhost:${port}`);
  });
}

// arranca al ejecutar `node server.js`.
if (require.main === module) {
  iniciarServidor().catch((error) => {
    console.error("No se pudo iniciar el servidor:", error.message);
    process.exit(1);
  });
}

module.exports = app;
