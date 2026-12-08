const mongoose = require("mongoose");

const tarjetaSchema = new mongoose.Schema({
  titulo: {
    type: String,
    required: [true, "El título de la tarjeta es obligatorio"],
    trim: true,
    maxlength: [100, "El título no puede superar los 100 caracteres"],
  },
  descripcion: {
    type: String,
    trim: true,
    default: "",
    maxlength: [1000, "La descripción no puede superar los 1000 caracteres"],
  },
  estado: {
    type: String,
    enum: { values: ["pendiente", "progreso", "hecho"], message: "El estado no es válido" },
    default: "pendiente",
  },
  proyecto: { type: mongoose.Schema.Types.ObjectId, ref: "Proyecto", required: true },
  creadaPor: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
  asignadaA: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario" },
  compartidaCon: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],     // Usuarios que ven la tarjeta en "Tarjetas compartidas" aunque no tengan acceso al proyecto.
}, { timestamps: true });

module.exports = mongoose.model("Tarjeta", tarjetaSchema);
