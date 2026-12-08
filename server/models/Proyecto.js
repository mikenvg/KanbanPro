const mongoose = require("mongoose");

const proyectoSchema = new mongoose.Schema({
  nombre: {
    type: String,
    required: [true, "El nombre del proyecto es obligatorio"],
    trim: true,
    maxlength: [60, "El nombre del proyecto no puede superar los 60 caracteres"],
  },
  propietario: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
  // miembros son los editores: pueden crear, mover, editar y borrar tarjetas.
  miembros: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],
  // lectores solo pueden ver el proyecto y sus tarjetas.
  lectores: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],
}, { timestamps: true });

module.exports = mongoose.model("Proyecto", proyectoSchema);
