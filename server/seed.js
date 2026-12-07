require("dotenv").config();

const dns = require("dns");
const mongoose = require("mongoose");
const { usuariosDemo, vaciarBaseDeDatos, crearDatosDemo } = require("./datos-demo");

async function sembrar() {
  if (!process.env.MONGODB_URI) throw new Error("Falta MONGODB_URI en el archivo .env");
  if (process.env.DNS_SERVERS) {
    dns.setServers(process.env.DNS_SERVERS.split(",").map((servidor) => servidor.trim()));
  }

  await mongoose.connect(process.env.MONGODB_URI);
  await vaciarBaseDeDatos();
  await crearDatosDemo();
  console.log(`Base de datos "${mongoose.connection.name}" reiniciada con los datos de demostración:`);
  usuariosDemo.forEach(({ nombre, email, password }) => console.log(`  ${nombre}: ${email} / ${password}`));
}

sembrar()
  .catch((error) => {
    console.error("No se pudo sembrar la base de datos:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
