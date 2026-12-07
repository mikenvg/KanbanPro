const mongoose = require("mongoose");

const proyectoSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  propietario: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
  miembros: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],
  lectores: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],
}, { timestamps: true });

module.exports = mongoose.model("Proyecto", proyectoSchema);
