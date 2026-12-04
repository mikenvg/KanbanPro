require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const session = require("express-session");

const Usuario = require("./server/models/Usuario");
const Proyecto = require("./server/models/Proyecto");
const Tarjeta = require("./server/models/Tarjeta");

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
app.use(express.static(path.join(__dirname)));

app.get("/api/estado", (req, res) => {
  res.json({ conectado: mongoose.connection.readyState === 1 });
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
    const proyectos = await Proyecto.find().sort({ createdAt: 1 });
    res.json(proyectos);
  } catch (error) {
    next(error);
  }
});

app.post("/api/proyectos", requiereAutenticacion, async (req, res, next) => {
  try {
    const proyecto = await Proyecto.create(req.body);
    res.status(201).json(proyecto);
  } catch (error) {
    next(error);
  }
});

app.delete("/api/proyectos/:id", requiereAutenticacion, async (req, res, next) => {
  try {
    const proyecto = await Proyecto.findByIdAndDelete(req.params.id);

    if (!proyecto) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    await Tarjeta.deleteMany({ proyecto: req.params.id });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.get("/api/tarjetas", async (req, res, next) => {
  try {
    const filtro = req.query.proyecto ? { proyecto: req.query.proyecto } : {};
    const tarjetas = await Tarjeta.find(filtro).sort({ createdAt: 1 });
    res.json(tarjetas);
  } catch (error) {
    next(error);
  }
});

app.post("/api/tarjetas", requiereAutenticacion, async (req, res, next) => {
  try {
    const tarjeta = await Tarjeta.create(req.body);
    res.status(201).json(tarjeta);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/tarjetas/:id", requiereAutenticacion, async (req, res, next) => {
  try {
    const tarjeta = await Tarjeta.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!tarjeta) {
      return res.status(404).json({ error: "Tarjeta no encontrada" });
    }

    res.json(tarjeta);
  } catch (error) {
    next(error);
  }
});

app.delete("/api/tarjetas/:id", requiereAutenticacion, async (req, res, next) => {
  try {
    const tarjeta = await Tarjeta.findByIdAndDelete(req.params.id);

    if (!tarjeta) {
      return res.status(404).json({ error: "Tarjeta no encontrada" });
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/registro", async (req, res, next) => {
  try {
    const { nombre, email, password } = req.body;

    if (!nombre || !email || !password) {
      return res.status(400).json({ error: "Nombre, email y contraseña son obligatorios" });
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
    const { email, password } = req.body;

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
  console.error(error);
  res.status(error.status || 500).json({ error: error.message });
});

function requiereAutenticacion(req, res, siguiente) {
  if (!req.session.usuarioId) {
    return res.status(401).json({ error: "Debes iniciar sesión" });
  }
  siguiente();
}

app.use("/api/proyectos", requiereAutenticacion);
app.use("/api/tarjetas", requiereAutenticacion);

async function crearDatosIniciales() {
  const cantidadUsuarios = await Usuario.countDocuments();
  if (cantidadUsuarios > 0) return;

  const ana = await Usuario.create({
    nombre: "Ana García",
    email: "ana@example.com",
    password: "cambio-en-fase-4",
  });

  const luis = await Usuario.create({
    nombre: "Luis Pérez",
    email: "luis@example.com",
    password: "cambio-en-fase-4",
  });

  await Proyecto.create([
    { nombre: "Lanzamiento web", propietario: ana._id, miembros: [ana._id, luis._id] },
    { nombre: "Trabajo de clase", propietario: ana._id, miembros: [ana._id, luis._id] },
  ]);
}

async function iniciarServidor() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Falta MONGODB_URI en el archivo .env");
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
