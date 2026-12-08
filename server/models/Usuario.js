const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const usuarioSchema = new mongoose.Schema({
  nombre: {
    type: String,
    required: [true, "El nombre es obligatorio"],
    trim: true,
    minlength: [2, "El nombre debe tener al menos 2 caracteres"],
    maxlength: [60, "El nombre no puede superar los 60 caracteres"],
  },
  email: {
    type: String,
    required: [true, "El email es obligatorio"],
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: [120, "El email no puede superar los 120 caracteres"],
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "El email no tiene un formato válido"],
  },
  password: { type: String, required: true },
}, { timestamps: true });

// Antes de guardar, cifra la contraseña con bcrypt (10 salts).
usuarioSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// Compara la contraseña con el hash.
usuarioSchema.methods.comprobarPassword = function (password) {
  return bcrypt.compare(password, this.password);
};

module.exports = mongoose.model("Usuario", usuarioSchema);
