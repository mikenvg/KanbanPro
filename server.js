require("dotenv").config();

const dns = require("dns");
const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const session = require("express-session");

const Usuario = require("./server/models/Usuario");
const Proyecto = require("./server/models/Proyecto");
const Tarjeta = require("./server/models/Tarjeta");
const { crearDatosDemo } = require("./server/datos-demo");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(session({
  name: "gestor_tareas_sid",
  secret: process.env.SESSION_SECRET || "secreto-temporal-cambiar-en-produccion",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8,
  },
}));
app.use("/vendor/sortablejs", express.static(path.join(__dirname, "node_modules", "sortablejs")));
app.use(express.static(path.join(__dirname)));

app.get("/api/estado", (req, res) => {
  res.json({ conectado: mongoose.connection.readyState === 1 });
});

app.use("/api", (req, res, siguiente) => {
  if (req.path === "/estado" || req.path.startsWith("/auth/")) return siguiente();
  requiereAutenticacion(req, res, siguiente);
});

app.get("/api/usuarios", async (req, res, next) => {
  try {
    const usuarios = await Usuario.find().select("nombre email").sort({ nombre: 1 });
    res.json(usuarios);
  } catch (error) {
    next(error);
  }
});

app.get("/api/proyectos", async (req, res, next) => {
  try {
    const usuarioId = req.session.usuarioId;
    const proyectos = await Proyecto.find(filtroProyectosDe(usuarioId)).sort({ createdAt: 1 });
    res.json(proyectos.map((proyecto) => conRol(proyecto, usuarioId)));
  } catch (error) {
    next(error);
  }
});

app.post("/api/proyectos", async (req, res, next) => {
  try {
    const usuarioId = req.session.usuarioId;
    const proyecto = await Proyecto.create({
      nombre: req.body?.nombre,
      propietario: usuarioId,
    });
    res.status(201).json(conRol(proyecto, usuarioId));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/proyectos/:id", async (req, res, next) => {
  try {
    const usuarioId = req.session.usuarioId;
    const proyecto = await Proyecto.findById(req.params.id);

    if (!proyecto || !rolEnProyecto(proyecto, usuarioId)) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    if (rolEnProyecto(proyecto, usuarioId) !== "propietario") {
      return res.status(403).json({ error: "Solo el propietario puede modificar el proyecto" });
    }

    const { nombre, miembros, lectores } = req.body || {};
    if (nombre !== undefined) proyecto.nombre = nombre;

    if (miembros !== undefined || lectores !== undefined) {
      const propietarioId = proyecto.propietario.toString();
      const actuales = (lista) => lista.map(String).filter((id) => id !== propietarioId);
      const editores = idsUnicos(miembros ?? actuales(proyecto.miembros));
      const soloLectura = idsUnicos(lectores ?? actuales(proyecto.lectores));

      if (!editores || !soloLectura) {
        return res.status(400).json({ error: "Miembros y lectores deben ser listas de usuarios" });
      }
      if ([...editores, ...soloLectura].includes(propietarioId)) {
        return res.status(400).json({ error: "El propietario no puede ser miembro ni lector" });
      }
      if (editores.some((id) => soloLectura.includes(id))) {
        return res.status(400).json({ error: "Un usuario no puede ser editor y lector a la vez" });
      }
      if (!(await existenUsuarios([...editores, ...soloLectura]))) {
        return res.status(400).json({ error: "Alguno de los usuarios no existe" });
      }

      proyecto.miembros = editores;
      proyecto.lectores = soloLectura;
    }

    await proyecto.save();
    res.json(conRol(proyecto, usuarioId));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/proyectos/:id", async (req, res, next) => {
  try {
    const proyecto = await Proyecto.findById(req.params.id);

    if (!proyecto || !rolEnProyecto(proyecto, req.session.usuarioId)) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    if (rolEnProyecto(proyecto, req.session.usuarioId) !== "propietario") {
      return res.status(403).json({ error: "Solo el propietario puede eliminar el proyecto" });
    }

    await proyecto.deleteOne();
    await Tarjeta.deleteMany({ proyecto: proyecto._id });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.get("/api/tarjetas", async (req, res, next) => {
  try {
    const usuarioId = req.session.usuarioId;
    const proyectos = await Proyecto.find(filtroProyectosDe(usuarioId)).select("_id");
    const filtro = {
      $or: [
        { proyecto: { $in: proyectos.map((proyecto) => proyecto._id) } },
        { compartidaCon: usuarioId },
      ],
    };
    if (req.query.proyecto) filtro.proyecto = req.query.proyecto;

    const tarjetas = await Tarjeta.find(filtro).sort({ createdAt: 1 });
    res.json(tarjetas);
  } catch (error) {
    next(error);
  }
});

app.post("/api/tarjetas", async (req, res, next) => {
  try {
    const usuarioId = req.session.usuarioId;
    const proyecto = req.body?.proyecto ? await Proyecto.findById(req.body.proyecto) : null;
    const rol = proyecto && rolEnProyecto(proyecto, usuarioId);

    if (!rol) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    if (!puedeEditar(rol)) {
      return res.status(403).json({ error: "Tienes acceso de solo lectura a este proyecto" });
    }

    const campos = camposEditablesTarjeta(req.body);
    const errorUsuarios = await validarUsuariosTarjeta(campos, proyecto);
    if (errorUsuarios) return res.status(400).json({ error: errorUsuarios });

    const tarjeta = await Tarjeta.create({
      ...campos,
      proyecto: proyecto._id,
      creadaPor: usuarioId,
    });
    res.status(201).json(tarjeta);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/tarjetas/:id", async (req, res, next) => {
  try {
    const acceso = await accesoTarjeta(req.params.id, req.session.usuarioId);
    if (acceso.error) return res.status(acceso.estado).json({ error: acceso.error });

    const campos = camposEditablesTarjeta(req.body);
    const errorUsuarios = await validarUsuariosTarjeta(campos, acceso.proyecto);
    if (errorUsuarios) return res.status(400).json({ error: errorUsuarios });

    acceso.tarjeta.set(campos);
    await acceso.tarjeta.save();
    res.json(acceso.tarjeta);
  } catch (error) {
    next(error);
  }
});

app.delete("/api/tarjetas/:id", async (req, res, next) => {
  try {
    const acceso = await accesoTarjeta(req.params.id, req.session.usuarioId);
    if (acceso.error) return res.status(acceso.estado).json({ error: acceso.error });

    await acceso.tarjeta.deleteOne();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/registro", async (req, res, next) => {
  try {
    const { nombre, email, password } = req.body || {};

    if (!nombre || !email || !password) {
      return res.status(400).json({ error: "Nombre, email y contraseña son obligatorios" });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" });
    }

    const usuarioExistente = await Usuario.findOne({ email: email.toLowerCase().trim() });
    if (usuarioExistente) {
      return res.status(409).json({ error: "Ya existe un usuario con ese email" });
    }

    const usuario = await Usuario.create({ nombre, email, password });
    req.session.usuarioId = usuario._id.toString();

    res.status(201).json({
      _id: usuario._id,
      nombre: usuario.nombre,
      email: usuario.email,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ error: "Email y contraseña son obligatorios" });
    }

    const usuario = await Usuario.findOne({ email: email.toLowerCase().trim() });
    if (!usuario || !(await usuario.comprobarPassword(password))) {
      return res.status(401).json({ error: "Credenciales incorrectas" });
    }

    req.session.usuarioId = usuario._id.toString();

    res.json({
      _id: usuario._id,
      nombre: usuario.nombre,
      email: usuario.email,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/sesion", async (req, res, next) => {
  try {
    if (!req.session.usuarioId) {
      return res.status(401).json({ autenticado: false });
    }

    const usuario = await Usuario.findById(req.session.usuarioId).select("nombre email");
    if (!usuario) {
      return res.status(401).json({ autenticado: false });
    }

    res.json({ autenticado: true, usuario });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("gestor_tareas_sid");
    res.json({ cerrado: true });
  });
});

app.use((error, req, res, next) => {
  if (error.name === "CastError") {
    return res.status(400).json({ error: "Identificador no válido" });
  }
  if (error.name === "ValidationError") {
    return res.status(400).json({ error: error.message });
  }
  console.error(error);
  res.status(error.status || 500).json({ error: error.message });
});

function requiereAutenticacion(req, res, siguiente) {
  if (!req.session.usuarioId) {
    return res.status(401).json({ error: "Debes iniciar sesión" });
  }
  siguiente();
}

function filtroProyectosDe(usuarioId) {
  return { $or: [{ propietario: usuarioId }, { miembros: usuarioId }, { lectores: usuarioId }] };
}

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

function idsUnicos(lista) {
  if (!Array.isArray(lista)) return null;
  return [...new Set(lista.map(String))];
}

async function existenUsuarios(ids) {
  if (!ids.every((id) => mongoose.isValidObjectId(id))) return false;
  const cantidad = await Usuario.countDocuments({ _id: { $in: ids } });
  return cantidad === ids.length;
}

function camposEditablesTarjeta(datos = {}) {
  const campos = {};
  ["titulo", "descripcion", "estado", "asignadaA", "compartidaCon"].forEach((campo) => {
    if (datos[campo] !== undefined) campos[campo] = datos[campo];
  });
  if (campos.asignadaA === "") campos.asignadaA = null;
  return campos;
}

async function validarUsuariosTarjeta(campos, proyecto) {
  if (campos.asignadaA
    && (!mongoose.isValidObjectId(campos.asignadaA) || !rolEnProyecto(proyecto, campos.asignadaA))) {
    return "Solo puedes asignar la tarjeta a participantes del proyecto";
  }

  if (campos.compartidaCon !== undefined) {
    const compartidaCon = idsUnicos(campos.compartidaCon);
    if (!compartidaCon || !(await existenUsuarios(compartidaCon))) {
      return "Alguno de los usuarios con los que compartes no existe";
    }
    campos.compartidaCon = compartidaCon;
  }

  return null;
}

async function accesoTarjeta(tarjetaId, usuarioId) {
  const tarjeta = await Tarjeta.findById(tarjetaId);
  const proyecto = tarjeta && await Proyecto.findById(tarjeta.proyecto);
  const rol = proyecto && rolEnProyecto(proyecto, usuarioId);
  const compartida = tarjeta?.compartidaCon.some((id) => id.equals(usuarioId));

  if (!tarjeta || (!rol && !compartida)) {
    return { estado: 404, error: "Tarjeta no encontrada" };
  }
  if (!puedeEditar(rol)) {
    return { estado: 403, error: "Tienes acceso de solo lectura a esta tarjeta" };
  }
  return { tarjeta, proyecto };
}

async function crearDatosIniciales() {
  if (await Usuario.countDocuments() === 0) await crearDatosDemo();
}

async function iniciarServidor() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Falta MONGODB_URI en el archivo .env");
  }

  if (process.env.DNS_SERVERS) {
    dns.setServers(process.env.DNS_SERVERS.split(",").map((servidor) => servidor.trim()));
  }

  await mongoose.connect(process.env.MONGODB_URI);
  await crearDatosIniciales();
  app.listen(port, () => {
    console.log(`Servidor disponible en http://localhost:${port}`);
  });
}

iniciarServidor().catch((error) => {
  console.error("No se pudo iniciar el servidor:", error.message);
  process.exit(1);
});
