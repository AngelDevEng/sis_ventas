# Sistema de ventas

MVP local de ventas y comprobantes electrónicos para Perú. Durante el desarrollo,
la emisión fiscal debe permanecer en modo `mock`; nunca se deben ejecutar
emisiones reales desde este entorno.

## Requisitos de desarrollo

- Node.js 22 LTS y npm
- Docker Desktop con Docker Compose, o PostgreSQL 16 disponible localmente

## Iniciar la base de datos de desarrollo

```powershell
Copy-Item .env.example .env
Copy-Item apps\api\.env.example apps\api\.env
docker compose up -d
```

Los archivos de entorno de ejemplo contienen solo valores locales de desarrollo.
Si cambias la contraseña de PostgreSQL en `.env`, actualiza también `DATABASE_URL`
en `apps\api\.env`. Reemplaza los valores de ejemplo antes de usar la base de datos
fuera de una máquina desechable. La base de datos solo publica su puerto en
`localhost`.

## API

```powershell
Set-Location apps\api
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
npm run start:dev
```

La API escucha en `http://127.0.0.1:3001`; su endpoint de salud es
`http://127.0.0.1:3001/api/v1/health`.

## Aplicación web

En otra terminal:

```powershell
Set-Location apps\web
npm ci
npm run dev
```

La aplicación web de desarrollo está disponible en `http://localhost:3000`.

## Validación

En `apps\api`: `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`.
En `apps\web`: `npm run lint` y `npm run build`.

La configuración fiscal, catálogos SUNAT y reglas pendientes de confirmar con el
contador no deben inventarse; consulta `AGENTS.md` antes de implementarlas.
