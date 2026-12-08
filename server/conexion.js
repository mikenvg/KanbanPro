const dns = require("dns");
const mongoose = require("mongoose");

const DNS_PUBLICOS = ["8.8.8.8", "1.1.1.1"];

// Algunas redes (o mi DNS local de Windows, no lo se) no resuelven los registros SRV de
// mongodb+srv; en ese caso se reintenta con servidores DNS públicos.
async function conectarMongo(uri) {
  if (!uri) throw new Error("Falta MONGODB_URI en el archivo .env");

  try {
    await mongoose.connect(uri);
  } catch (error) {
    if (!String(error.message).includes("querySrv")) throw error;
    console.warn("El DNS de la red no resuelve Atlas; reintentando con DNS públicos...");
    dns.setServers(DNS_PUBLICOS);
    await mongoose.connect(uri);
  }
}

module.exports = { conectarMongo };
