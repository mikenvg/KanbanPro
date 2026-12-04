const formularioTarjeta = document.querySelector("#formulario-tarjeta");
const formularioProyecto = document.querySelector("#formulario-proyecto");
const listaProyectos = document.querySelector("#lista-proyectos");
const tituloTablero = document.querySelector("#titulo-tablero");
const usuarioAsignado = document.querySelector("#usuario-asignado");
const usuarioCompartido = document.querySelector("#usuario-compartido");
const listaCompartidas = document.querySelector("#lista-compartidas");
const modalTarjeta = document.querySelector("#modal-tarjeta");
const abrirModalTarjeta = document.querySelector("#abrir-modal-tarjeta");
const cerrarModalTarjeta = document.querySelector("#cerrar-modal-tarjeta");

const columnas = {
  pendiente: document.querySelector("#titulo-pendiente").parentElement,
  progreso: document.querySelector("#titulo-progreso").parentElement,
  hecho: document.querySelector("#titulo-hecho").parentElement,
};

let usuarios = [];
let proyectos = [];
let tarjetas = [];
let usuarioActivoId = null;
let proyectoActivoId = null;

async function api(url, opciones = {}) {
  const respuesta = await fetch(url, {
    ...opciones,
    headers: {
      "Content-Type": "application/json",
      ...(opciones.headers || {}),
    },
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new Error(cuerpo.error || `Error HTTP ${respuesta.status}`);
  }

  if (respuesta.status === 204) return null;
  return respuesta.json();
}

function usuarioPorId(id) {
  return usuarios.find((usuario) => usuario._id === id);
}

function proyectoActivo() {
  return proyectos.find((proyecto) => proyecto._id === proyectoActivoId);
}

function crearElemento(etiqueta, texto, clase) {
  const elemento = document.createElement(etiqueta);
  if (texto) elemento.textContent = texto;
  if (clase) elemento.classList.add(clase);
  return elemento;
}

function limpiarTarjetasDinamicas() {
  Object.values(columnas).forEach((columna) => {
    columna.querySelectorAll("article.task-card[data-api='true']")
      .forEach((tarjeta) => tarjeta.remove());
  });
}

function cargarUsuarios() {
  usuarioAsignado.replaceChildren();
  usuarioCompartido.replaceChildren();

  const opcionSinCompartir = crearElemento("option", "No compartir");
  opcionSinCompartir.value = "";
  usuarioCompartido.append(opcionSinCompartir);

  usuarios.forEach((usuario) => {
    const opcionAsignado = crearElemento("option", usuario.nombre);
    opcionAsignado.value = usuario._id;
    usuarioAsignado.append(opcionAsignado);

    if (usuario._id !== usuarioActivoId) {
      const opcionCompartido = crearElemento("option", usuario.nombre);
      opcionCompartido.value = usuario._id;
      usuarioCompartido.append(opcionCompartido);
    }
  });

  usuarioAsignado.value = usuarioActivoId;
}

function cargarProyectos() {
  listaProyectos.replaceChildren();

  proyectos.forEach((proyecto) => {
    const item = document.createElement("li");
    const enlace = document.createElement("a");
    enlace.href = `#${proyecto._id}`;
    enlace.textContent = proyecto.nombre;

    if (proyecto._id === proyectoActivoId) {
      enlace.setAttribute("aria-current", "page");
    }

    enlace.addEventListener("click", (evento) => {
      evento.preventDefault();
      proyectoActivoId = proyecto._id;
      cargarVista();
    });

    const botonEliminar = document.createElement("button");
    botonEliminar.type = "button";
    botonEliminar.classList.add("delete-project-action");
    botonEliminar.textContent = "×";
    botonEliminar.setAttribute("aria-label", `Eliminar proyecto ${proyecto.nombre}`);
    botonEliminar.addEventListener("click", async () => {
      if (!window.confirm(`¿Eliminar el proyecto «${proyecto.nombre}» y todas sus tarjetas?`)) return;

      await api(`/api/proyectos/${proyecto._id}`, { method: "DELETE" });
      await cargarDatos();

      if (!proyectos.some((item) => item._id === proyectoActivoId)) {
        proyectoActivoId = proyectos[0]?._id || null;
        cargarVista();
      }
    });

    item.classList.add("project-list-item");
    item.append(enlace, botonEliminar);
    listaProyectos.append(item);
  });

  const proyecto = proyectoActivo();
  if (proyecto) tituloTablero.textContent = proyecto.nombre;
}

async function moverTarjeta(id, nuevoEstado) {
  await api(`/api/tarjetas/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ estado: nuevoEstado }),
  });
  await cargarDatos();
}

async function editarTarjeta(id, tarjetaActual) {
  const tarjeta = tarjetas.find((elemento) => elemento._id === id);
  if (!tarjeta) return;

  const formulario = crearElemento("form", null, "edit-task-form");
  const titulo = document.createElement("input");
  titulo.value = tarjeta.titulo;
  titulo.required = true;

  const descripcion = document.createElement("textarea");
  descripcion.rows = 3;
  descripcion.value = tarjeta.descripcion || "";

  const acciones = crearElemento("div", null, "task-actions");
  const guardar = crearElemento("button", "Guardar");
  guardar.type = "submit";
  const cancelar = crearElemento("button", "Cancelar", "secondary-action");
  cancelar.type = "button";
  cancelar.addEventListener("click", cargarVista);
  acciones.append(guardar, cancelar);
  formulario.append(titulo, descripcion, acciones);
  tarjetaActual.replaceChildren(formulario);
  titulo.focus();

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const nuevoTitulo = titulo.value.trim();
    if (!nuevoTitulo) return;

    await api(`/api/tarjetas/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        titulo: nuevoTitulo,
        descripcion: descripcion.value.trim(),
      }),
    });
    await cargarDatos();
  });
}

async function eliminarTarjeta(id) {
  const tarjeta = tarjetas.find((elemento) => elemento._id === id);
  if (!tarjeta || !window.confirm(`¿Eliminar la tarjeta «${tarjeta.titulo}»?`)) return;

  await api(`/api/tarjetas/${id}`, { method: "DELETE" });
  await cargarDatos();
}

function mostrarTarjeta(tarjeta) {
  const elemento = crearElemento("article", null, "task-card");
  elemento.dataset.api = "true";
  elemento.dataset.id = tarjeta._id;

  elemento.append(crearElemento("h3", tarjeta.titulo));
  if (tarjeta.descripcion) elemento.append(crearElemento("p", tarjeta.descripcion));

  const asignado = usuarioPorId(tarjeta.asignadaA);
  elemento.append(crearElemento("p", `Asignada a: ${asignado?.nombre || "Sin asignar"}`));

  const soloLectura = (tarjeta.compartidaCon || []).includes(usuarioActivoId)
    && tarjeta.creadaPor !== usuarioActivoId;

  if (soloLectura) {
    elemento.append(crearElemento("p", "Solo lectura"));
    columnas[tarjeta.estado].append(elemento);
    return;
  }

  const etiqueta = crearElemento("label", "Mover a:", "task-state-label");
  const selector = document.createElement("select");
  selector.classList.add("task-state-select");

  [["pendiente", "Pendiente"], ["progreso", "En progreso"], ["hecho", "Hecho"]].forEach(([valor, texto]) => {
    const opcion = document.createElement("option");
    opcion.value = valor;
    opcion.textContent = texto;
    opcion.selected = tarjeta.estado === valor;
    selector.append(opcion);
  });

  selector.addEventListener("change", () => moverTarjeta(tarjeta._id, selector.value));
  etiqueta.append(selector);

  const acciones = crearElemento("div", null, "task-actions");
  const editar = crearElemento("button", "Editar", "edit-action");
  editar.type = "button";
  editar.addEventListener("click", () => editarTarjeta(tarjeta._id, elemento));

  const eliminar = crearElemento("button", "Eliminar", "delete-action");
  eliminar.type = "button";
  eliminar.addEventListener("click", () => eliminarTarjeta(tarjeta._id));

  acciones.append(editar, eliminar);
  elemento.append(etiqueta, acciones);
  columnas[tarjeta.estado].append(elemento);
}

function cargarVista() {
  limpiarTarjetasDinamicas();
  cargarUsuarios();
  cargarProyectos();

  tarjetas
    .filter((tarjeta) => tarjeta.proyecto === proyectoActivoId)
    .forEach(mostrarTarjeta);

  listaCompartidas.replaceChildren();
  const compartidas = tarjetas.filter((tarjeta) =>
    (tarjeta.compartidaCon || []).includes(usuarioActivoId)
    && tarjeta.creadaPor !== usuarioActivoId
  );

  if (compartidas.length === 0) {
    listaCompartidas.append(crearElemento("p", "No tienes tarjetas compartidas."));
  } else {
    compartidas.forEach((tarjeta) => {
      const proyecto = proyectos.find((item) => item._id === tarjeta.proyecto);
      const creador = usuarioPorId(tarjeta.creadaPor);
      const elemento = crearElemento("article", null, "task-card");
      elemento.classList.add("shared-card");
      elemento.append(
        crearElemento("h3", tarjeta.titulo),
        crearElemento("p", tarjeta.descripcion),
        crearElemento("p", `Proyecto: ${proyecto?.nombre || "Sin proyecto"}`),
        crearElemento("p", `Compartida por: ${creador?.nombre || "Usuario desconocido"}`),
        crearElemento("p", "Solo lectura")
      );
      listaCompartidas.append(elemento);
    });
  }
}

async function cargarDatos() {
  usuarios = await api("/api/usuarios");
  proyectos = await api("/api/proyectos");

  const sesion = await api("/api/auth/sesion");
  usuarioActivoId = sesion.autenticado ? sesion.usuario._id : null;

  if (!proyectoActivoId) proyectoActivoId = proyectos[0]?._id || null;

  tarjetas = await api("/api/tarjetas");
  cargarVista();
}

formularioProyecto.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const nombre = new FormData(formularioProyecto).get("nombre").trim();
  if (!nombre) return;

  const proyecto = await api("/api/proyectos", {
    method: "POST",
    body: JSON.stringify({ nombre, propietario: usuarioActivoId }),
  });

  formularioProyecto.reset();
  await cargarDatos();
  proyectoActivoId = proyecto._id;
  cargarVista();
});

formularioTarjeta.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const datosFormulario = new FormData(formularioTarjeta);
  const titulo = datosFormulario.get("titulo").trim();
  if (!titulo) return;

  await api("/api/tarjetas", {
    method: "POST",
    body: JSON.stringify({
      titulo,
      descripcion: datosFormulario.get("descripcion").trim(),
      estado: "pendiente",
      proyecto: proyectoActivoId,
      creadaPor: usuarioActivoId,
      asignadaA: datosFormulario.get("asignado"),
      compartidaCon: datosFormulario.get("compartido") ? [datosFormulario.get("compartido")] : [],
    }),
  });

  formularioTarjeta.reset();
  await cargarDatos();
  modalTarjeta.close();
  abrirModalTarjeta.focus();
});

cargarDatos().catch((error) => {
  console.error(error);
  alert("No se pudo conectar con el servidor. Comprueba MongoDB Atlas y el archivo .env.");
});

abrirModalTarjeta.addEventListener("click", () => {
  if (typeof modalTarjeta.showModal === "function") {
    modalTarjeta.showModal();
  } else {
    modalTarjeta.setAttribute("open", "");
  }
  document.querySelector("#titulo-tarjeta").focus();
});

cerrarModalTarjeta.addEventListener("click", () => {
  formularioTarjeta.reset();
  modalTarjeta.close();
});

modalTarjeta.addEventListener("click", (evento) => {
  if (evento.target === modalTarjeta) {
    formularioTarjeta.reset();
    modalTarjeta.close();
  }
});
