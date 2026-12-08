const mongoose = require("mongoose");
const Usuario = require("./models/Usuario");
const Proyecto = require("./models/Proyecto");
const Tarjeta = require("./models/Tarjeta");

const usuariosDemo = [
  { clave: "ana", nombre: "Ana García", email: "ana@example.com", password: "ana123" },
  { clave: "luis", nombre: "Luis Pérez", email: "luis@example.com", password: "luis123" },
  { clave: "marta", nombre: "Marta López", email: "marta@example.com", password: "marta123" },
  { clave: "carlos", nombre: "Carlos Ruiz", email: "carlos@example.com", password: "carlos123" },
  { clave: "eva", nombre: "Eva Sánchez", email: "eva@example.com", password: "eva123" },
  { clave: "javier", nombre: "Javier Moreno", email: "javier@example.com", password: "javier123" },
];

// [titulo, descripcion, estado, creadaPor, asignadaA, compartidaCon]
const proyectosDemo = [
  {
    nombre: "Lanzamiento web corporativa",
    propietario: "ana",
    editores: ["luis", "marta"],
    lectores: ["carlos"],
    tarjetas: [
      ["Definir mapa del sitio", "Estructura de páginas: inicio, servicios, equipo, blog y contacto.", "hecho", "ana", "ana"],
      ["Diseñar maqueta de la home", "Versión de escritorio y móvil en Figma con la nueva paleta corporativa.", "hecho", "marta", "marta"],
      ["Maquetar cabecera y menú adaptable", "Menú hamburguesa por debajo de 768 px y cabecera fija al hacer scroll.", "progreso", "luis", "luis", ["marta"]],
      ["Redactar textos de servicios", "Tres bloques de servicios con llamada a la acción. Revisar el tono con Eva.", "progreso", "ana", "marta", ["eva"]],
      ["Formulario de contacto con validación", "Campos obligatorios, aviso de errores y envío por correo.", "pendiente", "luis", "luis"],
      ["Optimizar imágenes y rendimiento", "Objetivo: más de 90 en Lighthouse móvil. Pasar imágenes a WebP.", "pendiente", "ana", "luis"],
      ["Revisión legal de cookies y privacidad", "Banner de cookies y páginas de aviso legal y política de privacidad.", "pendiente", "ana", "ana", ["carlos"]],
      ["Publicar en producción", "Configurar dominio, HTTPS y redirecciones de la web antigua.", "pendiente", "ana", null],
    ],
  },
  {
    nombre: "App móvil de reservas",
    propietario: "luis",
    editores: ["carlos"],
    lectores: ["ana"],
    tarjetas: [
      ["Entrevistas con usuarios", "Cinco entrevistas para conocer cómo reservan salas hoy.", "hecho", "luis", "luis"],
      ["Wireframes del flujo de reserva", "Buscar sala, elegir franja horaria y confirmar.", "hecho", "carlos", "carlos"],
      ["API de disponibilidad de salas", "Endpoint que devuelve las franjas libres por sala y día.", "progreso", "luis", "luis", ["carlos"]],
      ["Pantalla de confirmación y recordatorios", "Notificación 15 minutos antes de la reserva.", "progreso", "carlos", "carlos", ["marta"]],
      ["Pruebas con usuarios beta", "Reclutar a diez personas de la oficina para probar la beta.", "pendiente", "luis", null],
      ["Publicación en Google Play", "Capturas, descripción de la ficha y política de privacidad.", "pendiente", "luis", "luis"],
    ],
  },
  {
    nombre: "Campaña de marketing de primavera",
    propietario: "marta",
    editores: ["ana"],
    lectores: ["luis", "eva"],
    tarjetas: [
      ["Definir público objetivo", "Pymes de entre 10 y 50 empleados del sector servicios.", "hecho", "marta", "marta"],
      ["Calendario editorial de redes", "Tres publicaciones por semana en LinkedIn e Instagram durante abril.", "progreso", "marta", "ana"],
      ["Diseño de banners", "Formatos 1080x1080, 1200x628 y stories.", "progreso", "marta", "marta"],
      ["Newsletter de lanzamiento", "Enviar a la lista de clientes el día de la publicación de la web.", "pendiente", "ana", "ana", ["luis"]],
      ["Informe de resultados", "Alcance, clics y contactos conseguidos al terminar la campaña.", "pendiente", "marta", "eva"],
    ],
  },
  {
    nombre: "Trabajo de fin de módulo",
    propietario: "carlos",
    editores: [],
    lectores: [],
    tarjetas: [
      ["Elegir tema y tutor", "Tema aprobado: gestor de reservas para coworkings.", "hecho", "carlos", "carlos"],
      ["Redactar memoria", "Introducción, análisis, diseño, implementación y conclusiones.", "progreso", "carlos", "carlos"],
      ["Preparar presentación", "Diez minutos de exposición y demo en directo. Pedir opinión a Ana.", "pendiente", "carlos", "carlos", ["ana"]],
    ],
  },
  {
    nombre: "Organización de la oficina",
    propietario: "ana",
    editores: [],
    lectores: [],
    tarjetas: [
      ["Pedir sillas ergonómicas", "Seis sillas para la zona de desarrollo.", "hecho", "ana", "ana"],
      ["Renovar contrato de internet", "Comparar ofertas de fibra de 1 Gb simétrico.", "progreso", "ana", "ana", ["luis"]],
      ["Organizar la comida de equipo", "Viernes 19 a las 14:00. Confirmad asistencia a Ana.", "pendiente", "ana", "ana", ["luis", "marta", "carlos", "eva"]],
    ],
  },
];

// Borra todas las colecciones y vuelve a crear los índices (por ejemplo, el email único).
async function vaciarBaseDeDatos() {
  const colecciones = await mongoose.connection.db.listCollections().toArray();
  for (const { name } of colecciones) {
    if (!name.startsWith("system.")) await mongoose.connection.db.dropCollection(name);
  }
  await Promise.all([Usuario.syncIndexes(), Proyecto.syncIndexes(), Tarjeta.syncIndexes()]);
}

// Crea usuarios, proyectos y tarjetas. Los datos usan claves ("ana", "luis"...) que
// aquí se sustituyen por los _id reales de MongoDB. Se usa create() para que se
// ejecute el hook que cifra las contraseñas.
async function crearDatosDemo() {
  const usuarios = {};
  for (const { clave, ...datos } of usuariosDemo) {
    usuarios[clave] = await Usuario.create(datos);
  }
  const ids = (claves) => claves.map((clave) => usuarios[clave]._id);

  for (const datos of proyectosDemo) {
    const proyecto = await Proyecto.create({
      nombre: datos.nombre,
      propietario: usuarios[datos.propietario]._id,
      miembros: ids(datos.editores),
      lectores: ids(datos.lectores),
    });

    await Tarjeta.create(datos.tarjetas.map(([titulo, descripcion, estado, creadaPor, asignadaA, compartidaCon = []]) => ({
      titulo,
      descripcion,
      estado,
      proyecto: proyecto._id,
      creadaPor: usuarios[creadaPor]._id,
      asignadaA: asignadaA ? usuarios[asignadaA]._id : undefined,
      compartidaCon: ids(compartidaCon),
    })));
  }
}

module.exports = { usuariosDemo, vaciarBaseDeDatos, crearDatosDemo };
