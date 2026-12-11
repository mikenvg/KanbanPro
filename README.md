# KanbanPro · Gestor de tareas

Gestor Kanban por proyectos con usuarios, permisos y tarjetas compartidas.

**Arquitectura:** Navegador (HTML, CSS y JavaScript en `public/`) → API REST con Express (`server.js`) → Modelos de Mongoose (`server/models/`) → MongoDB Atlas.

## Estructura del proyecto

```text
public/              Frontend servido por Express (index.html, app.js, auth.js, styles.css, media/)
server.js            Servidor Express: sesiones, API REST, permisos y gestión de errores
server/models/       Modelos de Mongoose: Usuario, Proyecto y Tarjeta
server/datos-demo.js Datos de demostración (usuarios, proyectos y tarjetas)
server/seed.js       Script para reiniciar la base de datos con datos de demostración
server/conexion.js   Conexión a Atlas con reintento DNS
test/api.test.js     Pruebas automáticas de CRUD, validación y permisos
.env.example         Plantilla de variables de entorno (el .env real no se sube a Git)
```

## Requisitos previos

- Node.js 20 o superior
- npm
- Cuenta en MongoDB Atlas (cluster gratuito M0)

## Instalación

### 1. Clonar el repositorio e instalar dependencias

```bash
git clone <url-del-repositorio>
cd KanbanPro
npm ci
```

`npm ci` instala exactamente las versiones de `package-lock.json`. La primera vez también descarga un binario de MongoDB que solo se usa en las pruebas (`npm test`).

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Edita `.env` y rellena las variables obligatorias:

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del servidor web (por defecto 3000) |
| `MONGODB_URI` | Cadena de conexión de MongoDB Atlas |
| `SESSION_SECRET` | Clave secreta para firmar las cookies de sesión (mínimo 32 caracteres) |

**Obtener `MONGODB_URI`:**
1. En [MongoDB Atlas](https://cloud.mongodb.com), entra en tu cluster y pulsa **Connect → Drivers**.
2. Copia la cadena `mongodb+srv://<usuario>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority...`.
3. Sustituye `<password>` por la contraseña del usuario de base de datos (Database Access).
4. Añade el nombre de la base de datos `kanban` antes de `?`: `...mongodb.net/kanban?retryWrites=true&w=majority`.
5. Si la contraseña tiene caracteres especiales, codifícalos: `@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`, `?` → `%3F`, `%` → `%25`.

Ejemplo:
```env
PORT=3000
MONGODB_URI=mongodb+srv://usuario:MiClave%402025@cluster.abc123.mongodb.net/kanban?retryWrites=true&w=majority
SESSION_SECRET=una-clave-secreta-muy-larga-y-aleatoria-de-al-menos-32-caracteres
```

El archivo `.env` está en `.gitignore`: **nunca lo subas al repositorio**.

### 3. Permitir la IP en Atlas

En Atlas → **Network Access → Add IP Address**, añade la IP pública del ordenador. Puedes verla con:
```bash
curl -s https://ifconfig.me; echo
```

Para pruebas puntuales también puedes permitir `0.0.0.0/0`, pero elimínalo después.

### 4. Arrancar la aplicación

```bash
npm start
```

Debe aparecer `Servidor disponible en http://localhost:3000`. Ábrelo en el navegador.

Para comprobar la conexión con Atlas:
```bash
curl http://localhost:3000/api/estado
# {"conectado":true}
```

Si la base de datos está vacía, el servidor carga los datos de demostración al arrancar. Si ya tiene datos, los respeta.

### 5. Datos de demostración (opcional)

```bash
npm run seed
```

**Advertencia:** Borra todo el contenido de la base de datos configurada en `MONGODB_URI` y carga de nuevo los datos de `server/datos-demo.js`.

### 6. Pruebas automáticas

```bash
npm test
```

Las pruebas arrancan un MongoDB temporal en memoria, así que **no tocan Atlas** y no necesitan el `.env`.

### Otros comandos

| Comando | Descripción |
|---|---|
| `npm run dev` | Arranca el servidor y lo reinicia al guardar cambios |
| `npm run check` | Comprueba la sintaxis de los archivos JavaScript |

## Solución de problemas

| Error | Causa y solución |
|---|---|
| `Falta MONGODB_URI en el archivo .env` | No existe el `.env` o está mal nombrado. Repite el paso 2. |
| `Falta SESSION_SECRET en el archivo .env` | Falta la variable `SESSION_SECRET` en `.env`. Añádela con una clave segura. |
| `El DNS de la red no resuelve Atlas; reintentando...` | No es un error: el servidor reintenta solo con DNS públicos. Si después falla, la red bloquea el acceso a Atlas. |
| `bad auth : authentication failed` | Usuario o contraseña de base de datos incorrectos, o caracteres especiales sin codificar. |
| `Could not connect to any servers` | La IP no está permitida en Network Access, o la red bloquea el puerto 27017. |
| `EADDRINUSE: address already in use :::3000` | Ya hay otro servidor en el puerto 3000. Ciérralo o cambia `PORT` en el `.env`. |
| `npm test` falla al descargar MongoDB | Hace falta internet la primera vez. Si tu distribución no es compatible, prueba con `MONGOMS_DISTRO=ubuntu-22.04 npm test`. |
| Al iniciar sesión vuelve a pedir el login | Las sesiones se guardan en memoria: al reiniciar el servidor hay que volver a entrar. En producción se usaría `connect-mongo`. |

## Funcionalidades

- Registro, inicio y cierre de sesión con contraseñas cifradas (bcrypt) y sesiones (`express-session`).
- Proyectos con propietario, editores y lectores, gestionados desde el botón "Compartir". El propietario puede renombrarlos.
- Tablero Kanban con arrastrar y soltar (SortableJS) desde el asa de cada tarjeta, o con las flechas ←/→ con el foco en el asa.
- Tarjetas asignables a participantes del proyecto y compartibles con cualquier usuario.
- Barra lateral con "Mis proyectos" y "Compartidos conmigo", y sección "Tarjetas compartidas conmigo".
- Avisos visuales de éxito y error, errores en los formularios y contador de tarjetas por columna.
- Accesibilidad: enlace para saltar al tablero, foco visible, avisos anunciados por lectores de pantalla y respeto de "reducir movimiento".

## Validación y errores

- Los modelos limitan longitudes y formatos: nombre de usuario de 2 a 60 caracteres, email válido, nombre de proyecto de hasta 60, título de tarjeta de hasta 100 y descripción de hasta 1000.
- La contraseña debe tener entre 6 y 72 caracteres. Un usuario no puede tener dos proyectos con el mismo nombre.
- Todas las respuestas de error tienen la forma `{ "error": "mensaje" }`:

| Código | Cuándo |
|---|---|
| 400 | Datos no válidos, JSON mal formado o identificador incorrecto |
| 401 | Sin sesión o credenciales incorrectas |
| 403 | Tienes acceso, pero no permiso para esa acción |
| 404 | El recurso no existe o no tienes acceso a él |
| 409 | Email ya registrado o proyecto con nombre repetido |
| 500 | Error interno (el detalle solo se muestra en la consola del servidor) |

## API disponible

Todas las rutas salvo `/api/estado` y `/api/auth/*` requieren sesión iniciada.

- `GET /api/estado`
- `POST /api/auth/registro`
- `POST /api/auth/login`
- `GET /api/auth/sesion`
- `POST /api/auth/logout`
- `GET /api/usuarios`
- `GET /api/proyectos` (proyectos donde eres propietario, editor o lector; incluye tu `rol`)
- `POST /api/proyectos` (el propietario es el usuario de la sesión)
- `PATCH /api/proyectos/:id` (solo el propietario: `nombre`, `miembros` = editores, `lectores`)
- `DELETE /api/proyectos/:id` (solo el propietario)
- `GET /api/tarjetas` (tarjetas de tus proyectos y las compartidas contigo)
- `POST /api/tarjetas` (propietario o editor del proyecto; el creador es el usuario de la sesión)
- `PATCH /api/tarjetas/:id` (propietario o editor del proyecto)
- `DELETE /api/tarjetas/:id` (propietario o editor del proyecto)

## Permisos

| Rol | Ver tarjetas | Crear, mover, editar y eliminar tarjetas | Compartir, renombrar y eliminar el proyecto |
|---|---|---|---|
| Propietario | Sí | Sí | Sí |
| Editor (`miembros`) | Sí | Sí | No |
| Lector (`lectores`) | Sí | No | No |
| Tarjeta compartida (`compartidaCon`) | Esa tarjeta | Solo si además es propietario o editor del proyecto | No |

Todos los permisos se comprueban en el servidor: una petición directa a la API sin permiso devuelve 403 (o 404 si no tienes acceso al proyecto).

## Datos de demostración

`npm run seed` crea estos usuarios y datos (definidos en `server/datos-demo.js`):

| Usuario | Email | Contraseña | Escenario |
|---|---|---|---|
| Ana García | `ana@example.com` | `ana123` | Propietaria de 2 proyectos, editora en uno y lectora en otro |
| Luis Pérez | `luis@example.com` | `luis123` | Propietario, editor y lector; recibe tarjetas compartidas |
| Marta López | `marta@example.com` | `marta123` | Propietaria y editora; recibe una tarjeta de un proyecto ajeno |
| Carlos Ruiz | `carlos@example.com` | `carlos123` | Propietario de un proyecto privado, editor y lector |
| Eva Sánchez | `eva@example.com` | `eva123` | Sin proyectos propios: solo lectora y tarjetas compartidas |
| Javier Moreno | `javier@example.com` | `javier123` | Usuario nuevo sin datos (estados vacíos) |

## Documentación adicional

- [Arquitectura, datos y decisiones](ARQUITECTURA.md) — Diagramas, modelo de datos y decisiones de diseño.
- [Guía de defensa](docs/DEFENSA.md) — Guion de demostración y preguntas probables (no se sube a git).

## Licencia

ISC