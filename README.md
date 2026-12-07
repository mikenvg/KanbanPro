# Gestor de tareas

## Requisitos
- Node.js
- npm
- Cuenta y cluster en MongoDB Atlas

## Configuración de Atlas
1. Crea un proyecto y un cluster gratuito.
2. En Database Access, crea un usuario de base de datos con contraseña.
3. En Network Access, añade tu dirección IP o `0.0.0.0/0` solo para pruebas.
4. Copia `.env.example` a `.env` y rellena:
   - `MONGODB_URI`: cadena de conexión del cluster (Connect → Drivers), con la base de datos `kanban`.
   - `SESSION_SECRET`: una cadena larga y aleatoria.
   - `DNS_SERVERS` (opcional): úsalo si la conexión falla con `querySrv ECONNREFUSED`.

## Ejecutar

```bash
npm install
npm run seed   # vacía la base de datos y carga los datos de demostración
npm start
```

Abre `http://localhost:3000`. Si la base de datos está vacía, `npm start` también carga los datos de demostración.

Para desarrollo con reinicio automático:

```bash
npm run dev
```

## Funcionalidades
- Registro, inicio de sesión y cierre de sesión con contraseñas cifradas (bcrypt) y sesiones.
- Proyectos con propietario, editores y lectores, gestionados desde el botón "Compartir".
- Tablero Kanban con arrastrar y soltar (SortableJS) desde el asa de cada tarjeta, o con las flechas ←/→ con el foco en el asa.
- Tarjetas asignables a participantes del proyecto y compartibles con cualquier usuario.
- Barra lateral con "Mis proyectos" y "Compartidos conmigo", y sección "Tarjetas compartidas conmigo".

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
