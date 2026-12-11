# Arquitectura, datos y decisiones

## 1. Recorrido de una petición: navegador → Express → Mongoose → Atlas

| Capa | Archivo | Responsabilidad |
|---|---|---|
| Navegador | `public/index.html`, `public/app.js`, `public/auth.js` | Pinta el tablero, recoge las acciones del usuario y llama a la API con `fetch` |
| Express | `server.js` | Sirve `public/`, gestiona la sesión, valida los datos, comprueba permisos y responde JSON |
| Mongoose | `server/models/*.js` | Define esquemas, valida campos y traduce las operaciones a consultas MongoDB |
| MongoDB Atlas | base de datos `kanban` | Guarda las colecciones `usuarios`, `proyectos` y `tarjetas` |

### Ejemplo: mover una tarjeta de "Pendiente" a "En progreso"

```mermaid
sequenceDiagram
    actor U as Usuario
    participant N as Navegador (app.js + SortableJS)
    participant E as Express (server.js)
    participant M as Mongoose (Tarjeta, Proyecto)
    participant A as MongoDB Atlas

    U->>N: Arrastra la tarjeta desde el asa
    N->>E: PATCH /api/tarjetas/:id { estado: "progreso" } + cookie de sesión
    E->>E: express-session recupera req.session.usuarioId (si no hay, 401)
    E->>M: Tarjeta.findById(id) y Proyecto.findById(tarjeta.proyecto)
    M->>A: find en tarjetas y proyectos
    A-->>M: Documentos
    E->>E: rolEnProyecto(): propietario o editor (si no, 403; sin acceso, 404)
    E->>M: tarjeta.set(campos) y tarjeta.save()
    M->>M: Valida el esquema (estado dentro del enum)
    M->>A: updateOne en tarjetas
    A-->>M: OK
    E-->>N: 200 con la tarjeta actualizada (o { error } con su código)
    N->>N: Aviso "movida a En progreso" y recarga de datos con GET
```

Pasos en el código:
1. **Navegador:** SortableJS lanza `onEnd` y `moverTarjeta(id, estado)` llama a `api()`, que hace el `fetch` y convierte cualquier error en un aviso visual.
2. **Express:** `express.json()` lee el cuerpo, `express-session` identifica al usuario y el middleware de `/api` exige sesión.
3. **Permisos:** `tarjetaEditable()` carga la tarjeta y su proyecto, y calcula el rol con `rolEnProyecto()`.
4. **Validación:** `camposEditablesTarjeta()` ignora los campos no permitidos y `validarUsuariosTarjeta()` comprueba asignación y compartición. Mongoose valida el esquema al guardar.
5. **Errores:** cualquier excepción llega al middleware final, y `traducirError()` la convierte en `{ error }` con 400, 401, 403, 404, 409, 413 o 500.

## 2. Modelo de datos

### Diagrama de clases

```mermaid
classDiagram
    class Usuario {
        +ObjectId _id
        +String nombre
        +String email
        +String password (hash bcrypt)
        +Date createdAt
        +Date updatedAt
        +comprobarPassword(password): Promise~Boolean~
    }

    class Proyecto {
        +ObjectId _id
        +String nombre
        +ObjectId propietario
        +ObjectId[] miembros
        +ObjectId[] lectores
        +Date createdAt
        +Date updatedAt
    }

    class Tarjeta {
        +ObjectId _id
        +String titulo
        +String descripcion
        +String estado
        +ObjectId proyecto
        +ObjectId creadaPor
        +ObjectId asignadaA
        +ObjectId[] compartidaCon
        +Date createdAt
        +Date updatedAt
    }

    Usuario "1" -- "0..*" Proyecto : "propietario"
    Usuario "*" -- "*" Proyecto : "miembros (editores)"
    Usuario "*" -- "*" Proyecto : "lectores"
    Proyecto "1" -- "0..*" Tarjeta : "contiene"
    Usuario "1" -- "0..*" Tarjeta : "creadaPor"
    Usuario "1" -- "0..*" Tarjeta : "asignadaA"
    Usuario "*" -- "*" Tarjeta : "compartidaCon"
```

### Colecciones y reglas

| Colección | Campos | Reglas |
|---|---|---|
| `usuarios` | `nombre`, `email`, `password`, fechas | Nombre de 2 a 60 caracteres. Email único, en minúsculas y con formato válido. La contraseña se guarda como hash bcrypt (10 rondas, hook `pre("save")`) y nunca se devuelve al cliente |
| `proyectos` | `nombre`, `propietario`, `miembros[]`, `lectores[]`, fechas | Nombre de hasta 60 caracteres y único por propietario (sin distinguir mayúsculas). `miembros` son los editores |
| `tarjetas` | `titulo`, `descripcion`, `estado`, `proyecto`, `creadaPor`, `asignadaA`, `compartidaCon[]`, fechas | Título de hasta 100 caracteres y descripción de hasta 1000. `estado` ∈ {pendiente, progreso, hecho}. Solo se asigna a participantes del proyecto |

Las relaciones son referencias por `ObjectId` y no documentos incrustados: un usuario participa en muchos proyectos y una tarjeta se comparte con muchos usuarios, así que incrustar duplicaría datos.

## 3. Decisiones de diseño

| Decisión | Motivo |
|---|---|
| Sesiones con `express-session` en lugar de JWT | La app y la API están en el mismo servidor. La cookie es `httpOnly` (JavaScript no puede leerla) y `sameSite=lax`, y el logout invalida la sesión en el servidor. La sesión se regenera al iniciar sesión para evitar la fijación de sesión |
| bcrypt para las contraseñas | Hash lento y con sal. El login compara con `bcrypt.compare` y da el mismo mensaje si falla el email o la contraseña |
| El servidor decide propietario y creador | `propietario` y `creadaPor` salen de `req.session.usuarioId`, nunca del cuerpo de la petición |
| Roles guardados en el proyecto (`miembros`, `lectores`) | Un permiso por proyecto es fácil de consultar (`filtroProyectosDe`) y de gestionar desde el modal "Compartir" |
| `compartidaCon` independiente del proyecto | Permite enseñar una tarjeta suelta a alguien sin darle acceso al proyecto. Compartir una tarjeta da lectura, no edición |
| 404 si no tienes acceso y 403 si solo puedes leer | No revela que existe un proyecto ajeno, pero explica por qué no puedes modificar algo que ves |
| Lista blanca de campos | `camposEditablesTarjeta()` solo acepta título, descripción, estado, asignación y compartición. Además, `esTexto()` rechaza objetos en login y registro, lo que evita inyecciones del tipo `{ "$ne": null }` |
| Borrado en cascada | Al eliminar un proyecto se eliminan sus tarjetas, para no dejar tarjetas huérfanas |
| Solo se publica `public/` | Express no puede servir `server.js`, `package.json` ni los datos de demostración |
| Middleware central de errores | Todas las rutas lanzan `ErrorHttp` y el formato de respuesta es siempre el mismo. Los 500 no muestran detalles internos |
| El frontend usa `textContent` y no `innerHTML` con datos de usuario | Evita XSS: un título como `<script>` se muestra como texto |
| SortableJS para arrastrar y soltar | Librería madura, sin dependencias, que funciona con ratón y pantallas táctiles. Se mueve solo desde el asa y el teclado tiene alternativa (flechas ←/→) |
| Pruebas con `mongodb-memory-server` | Cada ejecución usa una base de datos limpia y nunca toca Atlas |
| Reintento DNS en `server/conexion.js` | Algunas redes no resuelven `mongodb+srv` (`querySrv ECONNREFUSED`). Se reintenta con DNS públicos sin configurar nada |

## 4. Limitaciones y mejoras posibles
- Las sesiones se guardan en memoria: al reiniciar el servidor hay que volver a entrar. En producción se usaría `connect-mongo`.
- No se guarda el orden de las tarjetas dentro de una misma columna.
- No hay límite de intentos de login ni HTTPS. En producción se añadirían `express-rate-limit` y `cookie.secure`.