const modalAutenticacion = document.querySelector("#modal-autenticacion");
const formularioLogin = document.querySelector("#formulario-login");
const formularioRegistro = document.querySelector("#formulario-registro");
const loginError = document.querySelector("#login-error");
const registroError = document.querySelector("#registro-error");
const aplicarHeader = document.querySelector(".app-header");
const aplicarLayout = document.querySelector(".app-layout");

function mostrarFormulario(formulario) {
  formularioLogin.hidden = formulario !== "login";
  formularioRegistro.hidden = formulario !== "registro";
  loginError.textContent = "";
  registroError.textContent = "";
}

async function apiAuth(url, opciones = {}) {
  const respuesta = await fetch(url, {
    credentials: "include",
    ...opciones,
    headers: {
      "Content-Type": "application/json",
      ...(opciones.headers || {}),
    },
  });

  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw new Error(datos.error || `Error HTTP ${respuesta.status}`);
  }
  return datos;
}

function aplicarAutenticacion(usuario) {
  if (aplicarHeader) aplicarHeader.hidden = !usuario;
  if (aplicarLayout) aplicarLayout.hidden = !usuario;

  if (usuario) {
    const nombreUsuario = document.querySelector("#usuario-activo-nombre");
    if (nombreUsuario) nombreUsuario.textContent = usuario.nombre;
    if (modalAutenticacion.open) modalAutenticacion.close();
  } else {
    const nombreUsuario = document.querySelector("#usuario-activo-nombre");
    if (nombreUsuario) nombreUsuario.textContent = "";
    if (typeof modalAutenticacion.showModal === "function") {
      modalAutenticacion.showModal();
    } else {
      modalAutenticacion.setAttribute("open", "");
    }
  }
}

async function comprobarSesion() {
  try {
    const datos = await apiAuth("/api/auth/sesion");
    aplicarAutenticacion(datos.usuario);
  } catch (error) {
    aplicarAutenticacion(null);
  }
}

formularioLogin.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  loginError.textContent = "";

  const datos = new FormData(formularioLogin);
  try {
    const usuario = await apiAuth("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: datos.get("email"),
        password: datos.get("password"),
      }),
    });
    formularioLogin.reset();
    aplicarAutenticacion(usuario);
    window.location.reload();
  } catch (error) {
    loginError.textContent = error.message;
  }
});

formularioRegistro.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  registroError.textContent = "";

  const datos = new FormData(formularioRegistro);
  try {
    const usuario = await apiAuth("/api/auth/registro", {
      method: "POST",
      body: JSON.stringify({
        nombre: datos.get("nombre"),
        email: datos.get("email"),
        password: datos.get("password"),
      }),
    });
    formularioRegistro.reset();
    aplicarAutenticacion(usuario);
    window.location.reload();
  } catch (error) {
    registroError.textContent = error.message;
  }
});

document.querySelector("#mostrar-registro").addEventListener("click", () => mostrarFormulario("registro"));
document.querySelector("#mostrar-login").addEventListener("click", () => mostrarFormulario("login"));

const botonCerrarSesion = document.querySelector("#cerrar-sesion");
if (botonCerrarSesion) {
  botonCerrarSesion.addEventListener("click", async () => {
    try {
      await apiAuth("/api/auth/logout", { method: "POST", body: "{}" });
      aplicarAutenticacion(null);
    } catch (error) {
      console.error(error);
    }
  });
}

comprobarSesion();
