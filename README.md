# Gestor de tareas

## Requisitos
- Node.js
- npm
- Cuenta y cluster en MongoDB Atlas

## Configuración de Atlas
1. Crea un proyecto y un cluster gratuito.
2. En Database Access, crea un usuario de base de datos con contraseña.
3. En Network Access, añade tu dirección IP o `0.0.0.0/0` solo para pruebas.
4. Crea una base de datos llamada `gestor_tareas` o usa el nombre que prefieras.
5. Copia `.env.example` a `.env`.
6. Sustituye `MONGODB_URI` por la cadena de conexión de tu cluster.
7. Reemplaza `<username>` y `<password>` por tus credenciales.

Ejemplo:

```text
PORT=3000
MONGODB_URI=mongodb+srv://usuario:contraseña@cluster.g0xxxx.mongodb.net/gestor_tareas?retryWrites=true&w=majority
```

## Ejecutar

```bash
npm start
```

Abre `http://localhost:3000`.

Para desarrollo con reinicio automático:

```bash
npm run dev
```

## API disponible
- `GET /api/estado`
- `GET /api/proyectos`
- `POST /api/proyectos`
- `GET /api/tarjetas`
- `POST /api/tarjetas`
- `PATCH /api/tarjetas/:id`
- `DELETE /api/tarjetas/:id`
