require("dotenv").config();

const mongoose = require("mongoose");
const { usuariosDemo, vaciarBaseDeDatos, crearDatosDemo } = require("./datos-demo");
const { conectarMongo } = require("./conexion");

async function sembrar() {
  await conectarMongo(process.env.MONGODB_URI);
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
