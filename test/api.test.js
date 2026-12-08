const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

const app = require("../server");
const { crearDatosDemo } = require("../server/datos-demo");
const Proyecto = require("../server/models/Proyecto");
const Tarjeta = require("../server/models/Tarjeta");

let mongo;
let servidor;
let base;

// Antes de las pruebas: MongoDB temporal en memoria (no se toca Atlas), datos demo
// y servidor en un puerto libre.
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("kanban-test"));
  await crearDatosDemo();
  servidor = app.listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  servidor.close();
  await mongoose.disconnect();
  await mongo.stop();
});

// Cliente HTTP mínimo que guarda la cookie de sesión, como haría un navegador.
function cliente() {
  let cookie = "";
  async function peticion(metodo, ruta, cuerpo, { crudo } = {}) {
    const respuesta = await fetch(base + ruta, {
      method: metodo,
      headers: { "Content-Type": "application/json", ...(cookie && { cookie }) },
      body: crudo ?? (cuerpo === undefined ? undefined : JSON.stringify(cuerpo)),
    });
    const nueva = respuesta.headers.get("set-cookie");
    if (nueva) cookie = nueva.split(";")[0];
    const texto = await respuesta.text();
    let datos = null;
    try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
    return { estado: respuesta.status, datos };
  }
  return {
    get: (ruta) => peticion("GET", ruta),
    post: (ruta, cuerpo, opciones) => peticion("POST", ruta, cuerpo, opciones),
    patch: (ruta, cuerpo) => peticion("PATCH", ruta, cuerpo),
    delete: (ruta) => peticion("DELETE", ruta),
  };
}

async function entrar(email, password) {
  const c = cliente();
  const { estado } = await c.post("/api/auth/login", { email, password });
  assert.equal(estado, 200, `login de ${email}`);
  return c;
}

const idDe = async (Modelo, filtro) => (await Modelo.findOne(filtro))._id.toString();

describe("Autenticación y validación", () => {
  test("sin sesión la API devuelve 401", async () => {
    const c = cliente();
    for (const ruta of ["/api/proyectos", "/api/tarjetas", "/api/usuarios"]) {
      assert.equal((await c.get(ruta)).estado, 401);
    }
  });

  test("login con contraseña incorrecta devuelve 401", async () => {
    const r = await cliente().post("/api/auth/login", { email: "ana@example.com", password: "mala" });
    assert.equal(r.estado, 401);
    assert.ok(r.datos.error);
  });

  test("login con tipos no válidos devuelve 400", async () => {
    const r = await cliente().post("/api/auth/login", { email: { $gt: "" }, password: "x" });
    assert.equal(r.estado, 400);
  });

  test("registro valida email, contraseña y duplicados", async () => {
    const c = cliente();
    assert.equal((await c.post("/api/auth/registro", { nombre: "Nuevo", email: "no-es-email", password: "123456" })).estado, 400);
    assert.equal((await c.post("/api/auth/registro", { nombre: "Nuevo", email: "nuevo@example.com", password: "123" })).estado, 400);
    assert.equal((await c.post("/api/auth/registro", { nombre: "Nuevo", email: "ANA@example.com", password: "123456" })).estado, 409);
    const ok = await c.post("/api/auth/registro", { nombre: "Nuevo Usuario", email: "nuevo@example.com", password: "123456" });
    assert.equal(ok.estado, 201);
    assert.equal(ok.datos.password, undefined);
    assert.equal((await c.get("/api/auth/sesion")).datos.usuario.email, "nuevo@example.com");
  });

  test("logout cierra la sesión", async () => {
    const c = await entrar("javier@example.com", "javier123");
    assert.equal((await c.post("/api/auth/logout", {})).estado, 200);
    assert.equal((await c.get("/api/proyectos")).estado, 401);
  });

  test("JSON mal formado, ruta inexistente e id no válido", async () => {
    const c = await entrar("ana@example.com", "ana123");
    assert.equal((await c.post("/api/proyectos", null, { crudo: "{malo" })).estado, 400);
    assert.equal((await c.get("/api/no-existe")).estado, 404);
    assert.equal((await c.patch("/api/tarjetas/123", { titulo: "x" })).estado, 400);
  });

  test("no se sirve el código del servidor ni el .env", async () => {
    assert.equal((await fetch(`${base}/`)).status, 200);
    for (const ruta of ["/server.js", "/.env", "/server/datos-demo.js", "/package.json"]) {
      assert.equal((await fetch(base + ruta)).status, 404, ruta);
    }
  });
});

describe("CRUD de proyectos y tarjetas", () => {
  test("Ana crea, renombra y elimina un proyecto con sus tarjetas", async () => {
    const ana = await entrar("ana@example.com", "ana123");
    const creado = await ana.post("/api/proyectos", { nombre: "  Proyecto de prueba  ", propietario: "otro" });
    assert.equal(creado.estado, 201);
    assert.equal(creado.datos.nombre, "Proyecto de prueba");
    assert.equal(creado.datos.rol, "propietario");

    const id = creado.datos._id;
    assert.equal((await ana.post("/api/proyectos", { nombre: "proyecto DE prueba" })).estado, 409);
    assert.equal((await ana.post("/api/proyectos", { nombre: "   " })).estado, 400);
    assert.equal((await ana.post("/api/proyectos", { nombre: "x".repeat(61) })).estado, 400);
    assert.equal((await ana.patch(`/api/proyectos/${id}`, { nombre: "Prueba renombrada" })).datos.nombre, "Prueba renombrada");

    const tarjeta = await ana.post("/api/tarjetas", { titulo: "Tarea", proyecto: id, creadaPor: "otro" });
    assert.equal(tarjeta.estado, 201);
    assert.equal(tarjeta.datos.estado, "pendiente");

    assert.equal((await ana.delete(`/api/proyectos/${id}`)).estado, 204);
    assert.equal(await Tarjeta.countDocuments({ proyecto: id }), 0);
  });

  test("crear, mover, editar y borrar una tarjeta", async () => {
    const ana = await entrar("ana@example.com", "ana123");
    const proyecto = await idDe(Proyecto, { nombre: "Lanzamiento web corporativa" });
    const { datos } = await ana.post("/api/tarjetas", { titulo: "Nueva", proyecto });

    assert.equal((await ana.patch(`/api/tarjetas/${datos._id}`, { estado: "hecho" })).datos.estado, "hecho");
    assert.equal((await ana.patch(`/api/tarjetas/${datos._id}`, { estado: "inventado" })).estado, 400);
    assert.equal((await ana.patch(`/api/tarjetas/${datos._id}`, { titulo: "" })).estado, 400);
    assert.equal((await ana.patch(`/api/tarjetas/${datos._id}`, { descripcion: "d".repeat(1001) })).estado, 400);
    assert.equal((await ana.delete(`/api/tarjetas/${datos._id}`)).estado, 204);
    assert.equal((await ana.delete(`/api/tarjetas/${datos._id}`)).estado, 404);
  });

  test("validación de asignación y compartición", async () => {
    const ana = await entrar("ana@example.com", "ana123");
    const proyecto = await idDe(Proyecto, { nombre: "Lanzamiento web corporativa" });
    const eva = (await ana.get("/api/usuarios")).datos.find((u) => u.email === "eva@example.com")._id;

    assert.equal((await ana.post("/api/tarjetas", { titulo: "X", proyecto, asignadaA: eva })).estado, 400);
    assert.equal((await ana.post("/api/tarjetas", { titulo: "X", proyecto, compartidaCon: [new mongoose.Types.ObjectId().toString()] })).estado, 400);
    const ok = await ana.post("/api/tarjetas", { titulo: "X", proyecto, compartidaCon: [eva, eva] });
    assert.deepEqual(ok.datos.compartidaCon, [eva]);
  });
});

describe("Permisos", () => {
  test("cada usuario ve solo sus proyectos con su rol", async () => {
    const esperado = {
      "luis@example.com:luis123": { "Lanzamiento web corporativa": "editor", "App móvil de reservas": "propietario", "Campaña de marketing de primavera": "lector" },
      "eva@example.com:eva123": { "Campaña de marketing de primavera": "lector" },
      "javier@example.com:javier123": {},
    };
    for (const [credenciales, roles] of Object.entries(esperado)) {
      const [email, password] = credenciales.split(":");
      const c = await entrar(email, password);
      const proyectos = (await c.get("/api/proyectos")).datos;
      assert.deepEqual(Object.fromEntries(proyectos.map((p) => [p.nombre, p.rol])), roles, email);
    }
  });

  test("un editor puede crear y mover tarjetas, pero no gestionar el proyecto", async () => {
    const luis = await entrar("luis@example.com", "luis123");
    const proyecto = await idDe(Proyecto, { nombre: "Lanzamiento web corporativa" });
    const tarjeta = await idDe(Tarjeta, { titulo: "Publicar en producción" });

    assert.equal((await luis.post("/api/tarjetas", { titulo: "De Luis", proyecto })).estado, 201);
    assert.equal((await luis.patch(`/api/tarjetas/${tarjeta}`, { estado: "progreso" })).estado, 200);
    assert.equal((await luis.patch(`/api/proyectos/${proyecto}`, { nombre: "Mío" })).estado, 403);
    assert.equal((await luis.patch(`/api/proyectos/${proyecto}`, { lectores: [] })).estado, 403);
    assert.equal((await luis.delete(`/api/proyectos/${proyecto}`)).estado, 403);
  });

  test("un lector no puede modificar nada aunque llame a la API", async () => {
    const carlos = await entrar("carlos@example.com", "carlos123");
    const proyecto = await idDe(Proyecto, { nombre: "Lanzamiento web corporativa" });
    const tarjeta = await idDe(Tarjeta, { titulo: "Definir mapa del sitio" });

    assert.equal((await carlos.post("/api/tarjetas", { titulo: "No", proyecto })).estado, 403);
    assert.equal((await carlos.patch(`/api/tarjetas/${tarjeta}`, { estado: "pendiente" })).estado, 403);
    assert.equal((await carlos.delete(`/api/tarjetas/${tarjeta}`)).estado, 403);
  });

  test("una tarjeta compartida sin acceso al proyecto es de solo lectura", async () => {
    const eva = await entrar("eva@example.com", "eva123");
    const tarjeta = await idDe(Tarjeta, { titulo: "Redactar textos de servicios" });
    const visibles = (await eva.get("/api/tarjetas")).datos.map((t) => t.titulo);

    assert.ok(visibles.includes("Redactar textos de servicios"));
    assert.ok(!visibles.includes("Definir mapa del sitio"));
    assert.equal((await eva.patch(`/api/tarjetas/${tarjeta}`, { titulo: "Cambio" })).estado, 403);
  });

  test("un usuario sin acceso recibe 404", async () => {
    const javier = await entrar("javier@example.com", "javier123");
    const proyecto = await idDe(Proyecto, { nombre: "Trabajo de fin de módulo" });
    const tarjeta = await idDe(Tarjeta, { titulo: "Redactar memoria" });

    assert.equal((await javier.post("/api/tarjetas", { titulo: "No", proyecto })).estado, 404);
    assert.equal((await javier.patch(`/api/tarjetas/${tarjeta}`, { estado: "hecho" })).estado, 404);
    assert.equal((await javier.delete(`/api/proyectos/${proyecto}`)).estado, 404);
    assert.equal((await javier.get(`/api/tarjetas?proyecto=${proyecto}`)).datos.length, 0);
  });

  test("el propietario gestiona editores y lectores", async () => {
    const carlos = await entrar("carlos@example.com", "carlos123");
    const proyecto = await idDe(Proyecto, { nombre: "Trabajo de fin de módulo" });
    const usuarios = (await carlos.get("/api/usuarios")).datos;
    const id = (email) => usuarios.find((u) => u.email === email)._id;

    assert.equal((await carlos.patch(`/api/proyectos/${proyecto}`, { miembros: [id("carlos@example.com")] })).estado, 400);
    assert.equal((await carlos.patch(`/api/proyectos/${proyecto}`, { miembros: [id("ana@example.com")], lectores: [id("ana@example.com")] })).estado, 400);
    assert.equal((await carlos.patch(`/api/proyectos/${proyecto}`, { miembros: "ana" })).estado, 400);

    const ok = await carlos.patch(`/api/proyectos/${proyecto}`, { lectores: [id("javier@example.com")] });
    assert.equal(ok.estado, 200);
    const javier = await entrar("javier@example.com", "javier123");
    assert.equal((await javier.get("/api/proyectos")).datos[0].rol, "lector");
  });
});
