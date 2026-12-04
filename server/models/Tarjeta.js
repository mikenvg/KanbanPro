const mongoose = require("mongoose");

const tarjetaSchema = new mongoose.Schema({
  titulo: { type: String, required: true, trim: true },
  descripcion: { type: String, trim: true, default: "" },
  estado: { type: String, enum: ["pendiente", "progreso", "hecho"], default: "pendiente" },
  proyecto: { type: mongoose.Schema.Types.ObjectId, ref: "Proyecto", required: true },
  creadaPor: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
  asignadaA: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario" },
  compartidaCon: [{ type: mongoose.Schema.Types.ObjectId, ref: "Usuario" }],
}, { timestamps: true });

module.exports = mongoose.model("Tarjeta", tarjetaSchema);
