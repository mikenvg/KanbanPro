const formularioTarjeta = document.querySelector("#formulario-tarjeta");
const formularioProyecto = document.querySelector("#formulario-proyecto");
const listaProyectos = document.querySelector("#lista-proyectos");
const listaProyectosCompartidos = document.querySelector("#lista-proyectos-compartidos");
const rolProyecto = document.querySelector("#rol-proyecto");
const abrirModalCompartir = document.querySelector("#abrir-modal-compartir");
const modalCompartir = document.querySelector("#modal-compartir");
const formularioCompartir = document.querySelector("#formulario-compartir");
const listaPermisos = document.querySelector("#lista-permisos");
const compartirError = document.querySelector("#compartir-error");
const tituloTablero = document.querySelector("#titulo-tablero");
const filaTitulo = document.querySelector(".board-title-row");
const botonRenombrar = document.querySelector("#renombrar-proyecto");
const formularioRenombrar = document.querySelector("#formulario-renombrar");
const nuevoNombreProyecto = document.querySelector("#nuevo-nombre-proyecto");
const usuarioAsignado = document.querySelector("#usuario-asignado");
let compartirTarjeta = document.querySelector("#compartir-tarjeta");
const listaCompartidas = document.querySelector("#lista-compartidas");
const modalTarjeta = document.querySelector("#modal-tarjeta");
const abrirModalTarjeta = document.querySelector("#abrir-modal-tarjeta");
const cerrarModalTarjeta = document.querySelector("#cerrar-modal-tarjeta");
const tarjetaError = document.querySelector("#tarjeta-error");
const regionAvisos = document.querySelector("#avisos");
const reducirMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const columnas = {
  pendiente: document.querySelector("#titulo-pendiente").parentElement,
  progreso: document.querySelector("#titulo-progreso").parentElement,
  hecho: document.querySelector("#titulo-hecho").parentElement,
};

const ordenEstados = ["pendiente", "progreso", "hecho"];
const nombresEstado = { pendiente: "Pendiente", progreso: "En progreso", hecho: "Hecho" };
const iconoArrastrar = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
  <circle cx="9" cy="5" r="1.6"/><circle cx="15" cy="5" r="1.6"/>
  <circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>
  <circle cx="9" cy="19" r="1.6"/><circle cx="15" cy="19" r="1.6"/>
</svg>`;

//Copia en la memoria lo que devuelve la API.
let usuarios = [];
let proyectos = [];
let tarjetas = [];
let usuarioActivoId = null;
let proyectoActivoId = null;

// Muestra un toast. La región #avisos tiene aria-live, ademas los errores usan role="alert".
function avisar(mensaje, tipo = "exito") {
  const aviso = crearElemento("div", mensaje, "toast");
  aviso.classList.add(`toast-${tipo}`);
  if (tipo === "error") aviso.setAttribute("role", "alert");

  const cerrar = crearElemento("button", "×", "toast-close");
  cerrar.type = "button";
  cerrar.setAttribute("aria-label", "Cerrar aviso");
  cerrar.addEventListener("click", () => aviso.remove());
  aviso.append(cerrar);

  regionAvisos.append(aviso);
  setTimeout(() => aviso.remove(), tipo === "error" ? 7000 : 3500);
}

//Envoltorio de fetch para la API que convierte cualquier fallo en un Error con mensaje de servidor. Si la sesión ha caducado (401), vuelve al login.
// 
async function api(url, opciones = {}) {
  const respuesta = await fetch(url, {
    ...opciones,
    headers: {
      "Content-Type": "application/json",
      ...(opciones.headers || {}),
    },
  }).catch(() => {
    throw new Error("No se pudo conectar con el servidor. Comprueba tu conexión.");
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 401 && !url.startsWith("/api/auth/")) {
      avisar("Tu sesión ha caducado. Vuelve a iniciar sesión.", "error");
      setTimeout(() => window.location.reload(), 1500);
    }
    if (respuesta.status >= 500) throw new Error("Error del servidor. Inténtalo de nuevo en unos segundos.");
    throw new Error(cuerpo.error || `Error HTTP ${respuesta.status}`);
  }

  if (respuesta.status === 204) return null;
  return respuesta.json();
}

function usuarioPorId(id) {
  return usuarios.find((usuario) => usuario._id === id);
}

const nombresRol = { propietario: "Propietario", editor: "Editor", lector: "Lector" };

function puedeEditar(rol) {
  return rol === "propietario" || rol === "editor";
}

// Solo decide qué botones se muestran porque el permiso real lo comprueba el server.
function puedeModificarTarjeta(tarjeta) {
  const proyecto = proyectos.find((item) => item._id === tarjeta.proyecto);
  return puedeEditar(proyecto?.rol);
}

function participantes(proyecto) {
  if (!proyecto) return [];
  const ids = new Set([proyecto.propietario, ...proyecto.miembros, ...(proyecto.lectores || [])]);
  return usuarios.filter((usuario) => ids.has(usuario._id));
}

function abrirDialogo(dialogo) {
  if (typeof dialogo.showModal === "function") {
    dialogo.showModal();
  } else {
    dialogo.setAttribute("open", "");
  }
}

function proyectoActivo() {
  return proyectos.find((proyecto) => proyecto._id === proyectoActivoId);
}

// Usa textContent y no innerHTML asi que el texto de los usuarios nunca se interpreta como HTML.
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

//Marcadores para seleccionar con qué usuarios se comparte una tarjeta (todos menos uno mismo).
function crearSelectorCompartir(seleccionados = []) {
  const grupo = crearElemento("fieldset", null, "share-picker");
  grupo.append(crearElemento("legend", "Compartir con (opcional)"));

  const otros = usuarios.filter((usuario) => usuario._id !== usuarioActivoId);
  if (otros.length === 0) {
    grupo.append(crearElemento("p", "No hay otros usuarios registrados."));
  }

  otros.forEach((usuario) => {
    const opcion = crearElemento("label", null, "share-option");
    const casilla = document.createElement("input");
    casilla.type = "checkbox";
    casilla.name = "compartido";
    casilla.value = usuario._id;
    casilla.checked = seleccionados.includes(usuario._id);
    opcion.append(casilla, document.createTextNode(usuario.nombre));
    grupo.append(opcion);
  });

  return grupo;
}

function usuariosMarcados(contenedor) {
  return [...contenedor.querySelectorAll("input[name='compartido']:checked")].map((casilla) => casilla.value);
}

function nombresUsuarios(ids) {
  return ids.map((id) => usuarioPorId(id)?.nombre || "Usuario desconocido").join(", ");
}

function cargarUsuarios() {
  usuarioAsignado.replaceChildren();

  const opcionSinAsignar = crearElemento("option", "Sin asignar");
  opcionSinAsignar.value = "";
  usuarioAsignado.append(opcionSinAsignar);

  participantes(proyectoActivo()).forEach((usuario) => {
    const opcionAsignado = crearElemento("option", usuario.nombre);
    opcionAsignado.value = usuario._id;
    usuarioAsignado.append(opcionAsignado);
  });

  usuarioAsignado.value = usuarioActivoId;
  compartirTarjeta.replaceWith(compartirTarjeta = Object.assign(crearSelectorCompartir(), { id: "compartir-tarjeta" }));
}

function crearItemProyecto(proyecto) {
  const item = crearElemento("li", null, "project-list-item");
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

  item.append(enlace);

  if (proyecto.rol !== "propietario") {
    item.append(crearElemento("span", nombresRol[proyecto.rol], "project-role"));
    return item;
  }

  const botonEliminar = crearElemento("button", "×", "delete-project-action");
  botonEliminar.type = "button";
  botonEliminar.setAttribute("aria-label", `Eliminar proyecto ${proyecto.nombre}`);
  botonEliminar.addEventListener("click", async () => {
    if (!window.confirm(`¿Eliminar el proyecto «${proyecto.nombre}» y todas sus tarjetas?`)) return;

    try {
      await api(`/api/proyectos/${proyecto._id}`, { method: "DELETE" });
      avisar(`Proyecto «${proyecto.nombre}» eliminado`);
      await cargarDatos();
    } catch (error) {
      avisar(error.message, "error");
    }
  });

  item.append(botonEliminar);
  return item;
}

function rellenarListaProyectos(lista, proyectosLista, textoVacio) {
  lista.replaceChildren();
  if (proyectosLista.length === 0) {
    lista.append(crearElemento("li", textoVacio, "project-list-empty"));
    return;
  }
  proyectosLista.forEach((proyecto) => lista.append(crearItemProyecto(proyecto)));
}

function cargarProyectos() {
  rellenarListaProyectos(
    listaProyectos,
    proyectos.filter((proyecto) => proyecto.rol === "propietario"),
    "Aún no has creado proyectos."
  );
  rellenarListaProyectos(
    listaProyectosCompartidos,
    proyectos.filter((proyecto) => proyecto.rol !== "propietario"),
    "Nadie ha compartido proyectos contigo."
  );

  const proyecto = proyectoActivo();
  tituloTablero.textContent = proyecto ? proyecto.nombre : "Crea un proyecto para empezar";
  rolProyecto.textContent = proyecto ? `Proyecto · ${nombresRol[proyecto.rol]}` : "Proyecto";
  abrirModalTarjeta.hidden = !puedeEditar(proyecto?.rol);
  abrirModalCompartir.hidden = proyecto?.rol !== "propietario";
  botonRenombrar.hidden = proyecto?.rol !== "propietario";
  mostrarRenombrar(false);
}

function mostrarRenombrar(visible) {
  formularioRenombrar.hidden = !visible;
  filaTitulo.hidden = visible;
  if (visible) {
    nuevoNombreProyecto.value = proyectoActivo()?.nombre || "";
    nuevoNombreProyecto.select();
  }
}

function cargarPermisos() {
  const proyecto = proyectoActivo();
  listaPermisos.replaceChildren();
  compartirError.textContent = "";

  usuarios
    .filter((usuario) => usuario._id !== proyecto.propietario)
    .forEach((usuario) => {
      const fila = crearElemento("div", null, "permission-row");
      const idSelector = `permiso-${usuario._id}`;
      const etiqueta = crearElemento("label", null, "permission-user");
      etiqueta.htmlFor = idSelector;
      etiqueta.append(crearElemento("strong", usuario.nombre), crearElemento("span", usuario.email));

      const selector = document.createElement("select");
      selector.id = idSelector;
      selector.dataset.usuario = usuario._id;
      [["", "Sin acceso"], ["lector", "Lector"], ["editor", "Editor"]].forEach(([valor, texto]) => {
        const opcion = crearElemento("option", texto);
        opcion.value = valor;
        selector.append(opcion);
      });

      if (proyecto.miembros.includes(usuario._id)) selector.value = "editor";
      else if ((proyecto.lectores || []).includes(usuario._id)) selector.value = "lector";

      fila.append(etiqueta, selector);
      listaPermisos.append(fila);
    });
}

// Guarda el nuevo estado y recarga los datos. En caso de que el servidor lo rechace, al recargar la tarjeta vuelve a su columna.

async function moverTarjeta(id, nuevoEstado) {
  try {
    const tarjeta = await api(`/api/tarjetas/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ estado: nuevoEstado }),
    });
    avisar(`«${tarjeta.titulo}» movida a ${nombresEstado[nuevoEstado]}`);
  } catch (error) {
    avisar(error.message, "error");
  }
  await cargarDatos().catch((error) => avisar(error.message, "error"));
}

// Asa de arrastre y botón para que con el teclado se pueda mover la tarjeta de columna.

function crearAsaArrastre(tarjeta) {
  const asa = crearElemento("button", null, "drag-handle");
  asa.type = "button";
  asa.innerHTML = iconoArrastrar;
  asa.title = "Arrastra para mover la tarjeta";
  asa.setAttribute(
    "aria-label",
    `Mover «${tarjeta.titulo}», ahora en ${nombresEstado[tarjeta.estado]}. Usa las flechas izquierda y derecha`
  );

  asa.addEventListener("keydown", async (evento) => {
    const desplazamiento = { ArrowLeft: -1, ArrowRight: 1 }[evento.key];
    const nuevoEstado = ordenEstados[ordenEstados.indexOf(tarjeta.estado) + (desplazamiento || 0)];
    if (!desplazamiento || !nuevoEstado) return;

    evento.preventDefault();
    await moverTarjeta(tarjeta._id, nuevoEstado);
    document.querySelector(`.task-card[data-id="${tarjeta._id}"] .drag-handle`)?.focus();
  });

  return asa;
}

// Convierte cada columna en una zona de SortableJS. Solo se arrastran tarjetas
// editables y solo desde el asa. El sort esta false porque el orden dentro de la columna no se guarda.
function activarArrastre() {
  const tablero = document.querySelector(".board-columns");

  Object.values(columnas).forEach((columna) => {
    Sortable.create(columna, {
      group: "tablero",
      draggable: ".task-card[data-editable='true']",
      handle: ".drag-handle",
      sort: false,
      animation: reducirMovimiento ? 0 : 150,
      ghostClass: "task-card-ghost",
      chosenClass: "task-card-chosen",
      onStart: () => tablero.classList.add("is-dragging"),
      onEnd: (evento) => {
        tablero.classList.remove("is-dragging");
        if (evento.from !== evento.to) {
          moverTarjeta(evento.item.dataset.id, evento.to.dataset.estado);
        }
      },
    });
  });
}

async function editarTarjeta(id, tarjetaActual) {
  const tarjeta = tarjetas.find((elemento) => elemento._id === id);
  if (!tarjeta) return;

  const formulario = crearElemento("form", null, "edit-task-form");
  formulario.setAttribute("aria-label", `Editar tarjeta «${tarjeta.titulo}»`);
  const titulo = document.createElement("input");
  titulo.value = tarjeta.titulo;
  titulo.required = true;
  titulo.maxLength = 100;
  titulo.setAttribute("aria-label", "Título de la tarjeta");

  const descripcion = document.createElement("textarea");
  descripcion.rows = 3;
  descripcion.maxLength = 1000;
  descripcion.value = tarjeta.descripcion || "";
  descripcion.setAttribute("aria-label", "Descripción de la tarjeta");

  const compartir = crearSelectorCompartir(tarjeta.compartidaCon || []);

  const acciones = crearElemento("div", null, "task-actions");
  const guardar = crearElemento("button", "Guardar");
  guardar.type = "submit";
  const cancelar = crearElemento("button", "Cancelar", "secondary-action");
  cancelar.type = "button";
  cancelar.addEventListener("click", cargarVista);
  acciones.append(guardar, cancelar);
  formulario.append(titulo, descripcion, compartir, acciones);
  tarjetaActual.replaceChildren(formulario);
  titulo.focus();

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const nuevoTitulo = titulo.value.trim();
    if (!nuevoTitulo) return;

    try {
      await api(`/api/tarjetas/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          titulo: nuevoTitulo,
          descripcion: descripcion.value.trim(),
          compartidaCon: usuariosMarcados(compartir),
        }),
      });
      avisar("Tarjeta guardada");
      await cargarDatos();
    } catch (error) {
      avisar(error.message, "error");
    }
  });
}

async function eliminarTarjeta(id) {
  const tarjeta = tarjetas.find((elemento) => elemento._id === id);
  if (!tarjeta || !window.confirm(`¿Eliminar la tarjeta «${tarjeta.titulo}»?`)) return;

  try {
    await api(`/api/tarjetas/${id}`, { method: "DELETE" });
    avisar(`Tarjeta «${tarjeta.titulo}» eliminada`);
    await cargarDatos();
  } catch (error) {
    avisar(error.message, "error");
  }
}

// Pinta una tarjeta en su respectiva columna.
function mostrarTarjeta(tarjeta) {
  const elemento = crearElemento("article", null, "task-card");
  elemento.dataset.api = "true";
  elemento.dataset.id = tarjeta._id;

  elemento.append(crearElemento("h3", tarjeta.titulo));
  if (tarjeta.descripcion) elemento.append(crearElemento("p", tarjeta.descripcion));

  const asignado = usuarioPorId(tarjeta.asignadaA);
  elemento.append(crearElemento("p", `Asignada a: ${asignado?.nombre || "Sin asignar"}`));
  if (tarjeta.compartidaCon?.length) {
    elemento.append(crearElemento("p", `Compartida con: ${nombresUsuarios(tarjeta.compartidaCon)}`));
  }

  const soloLectura = !puedeModificarTarjeta(tarjeta);

  if (soloLectura) {
    elemento.append(crearElemento("p", "Solo lectura"));
    columnas[tarjeta.estado].append(elemento);
    return;
  }

  elemento.dataset.editable = "true";
  elemento.prepend(crearAsaArrastre(tarjeta));

  const acciones = crearElemento("div", null, "task-actions");
  const editar = crearElemento("button", "Editar", "edit-action");
  editar.type = "button";
  editar.addEventListener("click", () => editarTarjeta(tarjeta._id, elemento));

  const eliminar = crearElemento("button", "Eliminar", "delete-action");
  eliminar.type = "button";
  eliminar.addEventListener("click", () => eliminarTarjeta(tarjeta._id));

  acciones.append(editar, eliminar);
  elemento.append(acciones);
  columnas[tarjeta.estado].append(elemento);
}

// Pinta toda la interfaz otra vez a partir del estado en memoria.
function cargarVista() {
  limpiarTarjetasDinamicas();
  cargarUsuarios();
  cargarProyectos();

  const delProyecto = tarjetas.filter((tarjeta) => tarjeta.proyecto === proyectoActivoId);
  delProyecto.forEach(mostrarTarjeta);
  Object.entries(columnas).forEach(([estado, columna]) => {
    const cantidad = delProyecto.filter((tarjeta) => tarjeta.estado === estado).length;
    const contador = columna.querySelector(".column-count");
    contador.textContent = cantidad;
  });

  listaCompartidas.replaceChildren();
  // Sección "Tarjetas compartidas conmigo".
  const compartidas = tarjetas.filter((tarjeta) =>
    (tarjeta.compartidaCon || []).includes(usuarioActivoId)
  );

  if (compartidas.length === 0) {
    listaCompartidas.append(crearElemento("p", "No tienes tarjetas compartidas."));
  } else {
    compartidas.forEach((tarjeta) => {
      const proyecto = proyectos.find((item) => item._id === tarjeta.proyecto);
      const creador = usuarioPorId(tarjeta.creadaPor);
      const editable = puedeModificarTarjeta(tarjeta);
      const elemento = crearElemento("article", null, "task-card");
      elemento.classList.add("shared-card");
      const permiso = crearElemento("span", editable ? "Puedes editar" : "Solo lectura", "share-badge");
      if (!editable) permiso.classList.add("share-badge-readonly");

      elemento.append(
        permiso,
        crearElemento("h3", tarjeta.titulo),
        crearElemento("p", tarjeta.descripcion),
        crearElemento("p", `Proyecto: ${proyecto?.nombre || "Proyecto no compartido contigo"}`),
        crearElemento("p", `Estado: ${nombresEstado[tarjeta.estado]}`),
        crearElemento("p", `Creada por: ${creador?.nombre || "Usuario desconocido"}`)
      );

      if (proyecto) {
        const verTablero = crearElemento("button", "Ver en el tablero", "secondary-action");
        verTablero.type = "button";
        verTablero.addEventListener("click", () => {
          proyectoActivoId = proyecto._id;
          cargarVista();
          const enTablero = document.querySelector(`.board-columns .task-card[data-id="${tarjeta._id}"]`);
          enTablero?.scrollIntoView({ behavior: reducirMovimiento ? "auto" : "smooth", block: "center" });
          enTablero?.classList.add("task-card-highlight");
          setTimeout(() => enTablero?.classList.remove("task-card-highlight"), 1600);
        });
        const acciones = crearElemento("div", null, "task-actions");
        acciones.append(verTablero);
        elemento.append(acciones);
      }

      listaCompartidas.append(elemento);
    });
  }
}

// Descarga usuarios, proyectos y tarjetas en paralelo. Sin sesión no hace nada porque auth.js muestra el login.

async function cargarDatos() {
  const sesion = await api("/api/auth/sesion").catch(() => null);
  if (!sesion?.autenticado) return;

  usuarioActivoId = sesion.usuario._id;
  [usuarios, proyectos, tarjetas] = await Promise.all([
    api("/api/usuarios"),
    api("/api/proyectos"),
    api("/api/tarjetas"),
  ]);

  if (!proyectos.some((proyecto) => proyecto._id === proyectoActivoId)) {
    proyectoActivoId = proyectos[0]?._id || null;
  }

  cargarVista();
}

botonRenombrar.addEventListener("click", () => mostrarRenombrar(true));

document.querySelector("#cancelar-renombrar").addEventListener("click", () => {
  mostrarRenombrar(false);
  botonRenombrar.focus();
});

formularioRenombrar.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    mostrarRenombrar(false);
    botonRenombrar.focus();
  }
});

formularioRenombrar.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const nombre = nuevoNombreProyecto.value.trim();
  if (!nombre) return;

  try {
    await api(`/api/proyectos/${proyectoActivoId}`, {
      method: "PATCH",
      body: JSON.stringify({ nombre }),
    });
    avisar(`Proyecto renombrado a «${nombre}»`);
    await cargarDatos();
    botonRenombrar.focus();
  } catch (error) {
    avisar(error.message, "error");
  }
});

abrirModalCompartir.addEventListener("click", () => {
  cargarPermisos();
  abrirDialogo(modalCompartir);
});

document.querySelector("#cerrar-modal-compartir").addEventListener("click", () => modalCompartir.close());

modalCompartir.addEventListener("click", (evento) => {
  if (evento.target === modalCompartir) modalCompartir.close();
});

formularioCompartir.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const selectores = [...listaPermisos.querySelectorAll("select")];
  const conRol = (rol) => selectores.filter((selector) => selector.value === rol)
    .map((selector) => selector.dataset.usuario);

  try {
    await api(`/api/proyectos/${proyectoActivoId}`, {
      method: "PATCH",
      body: JSON.stringify({ miembros: conRol("editor"), lectores: conRol("lector") }),
    });
    modalCompartir.close();
    avisar("Permisos actualizados");
    await cargarDatos();
  } catch (error) {
    compartirError.textContent = error.message;
  }
});

formularioProyecto.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const nombre = new FormData(formularioProyecto).get("nombre").trim();
  if (!nombre) return;

  try {
    const proyecto = await api("/api/proyectos", {
      method: "POST",
      body: JSON.stringify({ nombre }),
    });

    formularioProyecto.reset();
    await cargarDatos();
    proyectoActivoId = proyecto._id;
    cargarVista();
    avisar(`Proyecto «${proyecto.nombre}» creado`);
  } catch (error) {
    avisar(error.message, "error");
  }
});

formularioTarjeta.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const datosFormulario = new FormData(formularioTarjeta);
  const titulo = datosFormulario.get("titulo").trim();
  if (!titulo) return;

  const boton = formularioTarjeta.querySelector("button[type='submit']");
  boton.disabled = true;
  tarjetaError.textContent = "";

  try {
    await api("/api/tarjetas", {
      method: "POST",
      body: JSON.stringify({
        titulo,
        descripcion: datosFormulario.get("descripcion").trim(),
        estado: "pendiente",
        proyecto: proyectoActivoId,
        asignadaA: datosFormulario.get("asignado"),
        compartidaCon: datosFormulario.getAll("compartido"),
      }),
    });

    modalTarjeta.close();
    avisar(`Tarjeta «${titulo}» creada`);
    await cargarDatos();
    abrirModalTarjeta.focus();
  } catch (error) {
    tarjetaError.textContent = error.message;
  } finally {
    boton.disabled = false;
  }
});

activarArrastre();

// Carga inicial al abrir la página.
cargarDatos().catch((error) => {
  console.error(error);
  avisar(`No se pudieron cargar los datos: ${error.message}`, "error");
});

abrirModalTarjeta.addEventListener("click", () => {
  cargarUsuarios();
  abrirDialogo(modalTarjeta);
  document.querySelector("#titulo-tarjeta").focus();
});

cerrarModalTarjeta.addEventListener("click", () => modalTarjeta.close());

modalTarjeta.addEventListener("click", (evento) => {
  if (evento.target === modalTarjeta) modalTarjeta.close();
});

modalTarjeta.addEventListener("close", () => {
  formularioTarjeta.reset();
  tarjetaError.textContent = "";
});
