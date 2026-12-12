# Sis_Ventas API - Sistema de Ventas con Facturación Electrónica SUNAT

Backend NestJS para sistema de ventas POS con facturación electrónica SUNAT (Perú).

## Stack

- NestJS + TypeScript (strict)
- PostgreSQL 16 + Prisma ORM
- pg-boss (cola de trabajos sobre PostgreSQL, sin Redis)
- JWT (access token corto + refresh token rotatorio) + argon2id
- class-validator / zod
- decimal.js para dinero (nunca float/number)
- Pino (JSON logs con correlationId)

## Requisitos

- Node.js 20 LTS
- PostgreSQL 16

## Configuración

### Variables de entorno (.env)

```bash
DATABASE_URL="postgresql://user:password@localhost:5432/sis_ventas"
JWT_ACCESS_SECRET="..."
JWT_REFRESH_SECRET="..."
JWT_ACCESS_TTL="15m"
JWT_REFRESH_TTL="7d"
ENCRYPTION_KEY="32-byte-base64-key-for-aes-256-gcm"
FISCAL_MODE="mock"
INITIAL_ADMIN_EMAIL="admin@empresa.com"
INITIAL_ADMIN_PASSWORD="Cambiar123!"
PORT=3000
NODE_ENV=development
```

### Usuario de base de datos (NO owner)

El usuario de aplicación **NO debe ser owner** de la base de datos (para que no pueda hacer TRUNCATE en tablas append-only como `auditoria` y `comprobante_evento`).

```sql
-- Como superusuario (postgres)
CREATE USER sis_ventas_app WITH PASSWORD 'strong-password';
GRANT CONNECT ON DATABASE sis_ventas TO sis_ventas_app;
GRANT USAGE ON SCHEMA public TO sis_ventas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sis_ventas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sis_ventas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sis_ventas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sis_ventas_app;
-- IMPORTANTE: NO dar TRUNCATE ni permisos de DDL
```

Luego usar en DATABASE_URL:
```
postgresql://sis_ventas_app:strong-password@localhost:5432/sis_ventas
```

## Instalación

```bash
cd apps/api
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run build
npm run start:prod
```

## Desarrollo

```bash
npm run start:dev
npm run test
npm run test:watch
npm run typecheck
npm run lint
```

## Comandos disponibles

| Comando | Descripción |
|---------|-------------|
| `npm run build` | Compila a dist/ |
| `npm run start:prod` | Ejecuta en producción |
| `npm run start:dev` | Ejecuta con watch |
| `npm run test` | Tests unitarios (jest) |
| `npm run test:e2e` | Tests E2E (playwright) |
| `npm run typecheck` | tsc --noEmit |
| `npm run lint` | ESLint + Prettier |
| `npm run format` | Prettier write |
| `npm run prisma:generate` | Genera Prisma Client |
| `npm run prisma:migrate:dev` | Migración en desarrollo |
| `npm run prisma:migrate:deploy` | Migración en producción/CI |
| `npm run prisma:seed` | Seed idempotente |

## Seed (idempotente)

- Usa `INITIAL_ADMIN_EMAIL` y `INITIAL_ADMIN_PASSWORD` del .env
- Si no hay `INITIAL_ADMIN_PASSWORD`, genera una aleatoria y la muestra **una sola vez** en consola
- En `NODE_ENV=production` **NO crea datos demo** (solo admin + empresa)
- Es idempotente: se puede ejecutar múltiples veces sin duplicar

## Autenticación

- `POST /api/v1/auth/login` → accessToken (15m) + refreshToken (7d, HttpOnly cookie)
- `POST /api/v1/auth/refresh` → rota refresh token
- `POST /api/v1/auth/logout` → revoca refresh token actual
- `POST /api/v1/auth/logout-all` → revoca todos los refresh tokens del usuario
- `POST /api/v1/auth/change-password` → obliga si `mustChangePassword=true`
- `GET /api/v1/auth/me` → perfil del usuario autenticado

### mustChangePassword

Usuarios creados por admin o seed inicial tienen `mustChangePassword=true`.
Mientras sea `true`:
- ✅ Permitido: `login`, `refresh`, `change-password`, `me`
- ❌ Bloqueado: `logout`, `logout-all`, y **todos los endpoints de negocio**

## Roles y permisos (RBAC)

| Endpoint | ADMIN | CAJERO | CONTADOR |
|----------|-------|--------|----------|
| /auth/* (excepto login/refresh) | ✅ | ✅ | ✅ |
| /users (CRUD) | ✅ | ❌ | ❌ |
| /products, /customers | ✅ | ✅* | ✅* |
| /sales (crear venta) | ✅ | ✅ | ❌ |
| /documents (consultar) | ✅ | ✅ | ✅ |
| /documents (retry, void, credit-note) | ✅ | ❌ | ✅ |
| /reports | ✅ | ❌ | ✅ |
| /settings (config fiscal) | ✅ | ❌ | ❌ |

*CAJERO: solo lectura en catálogos. CONTADOR: lectura + exportar.

## Flujo fiscal (MVP)

1. **Venta** → guarda `venta` + `comprobante` estado `PENDIENTE` (transacción atómica)
2. **Worker pg-boss** toma comprobante `PENDIENTE` → llama `FiscalProvider.emit()`
3. **MockProvider** (dev) → simula ACEPTADO/OBSERVADO/RECHAZADO, genera CDR ficticio
4. **Producción** → adapta a Nubefact/EFACT vía `FiscalProvider` (adapter pattern)
5. Guarda eventos en `comprobante_evento` y archivos en `archivo_fiscal` (XML, CDR, PDF)
6. Reintentos automáticos con backoff exponencial (solo errores reintentables)
7. Antes de reenviar → `query` estado para evitar duplicados

## FISCAL_MODE

| Modo | Descripción |
|------|-------------|
| `mock` | Simula todo, PDF con marca "SIN VALIDEZ TRIBUTARIA" |
| `sandbox` | Pruebas contra proveedor real (Nubefact/EFACT sandbox) |
| `production` | Emisión real, requiere RUC, credenciales, series válidas y confirmación admin |

## Estructura del proyecto

```
apps/api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed/seed.ts
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── common/           # guards, interceptors, decorators, money utils
│   ├── config/           # env validation
│   └── modules/
│       ├── auth/
│       ├── users/
│       ├── company/
│       ├── catalog/
│       ├── customers/
│       ├── sales/
│       ├── billing/
│       ├── fiscal/
│       ├── reports/
│       ├── audit/
│       ├── storage/
│       └── mail/
├── .eslintrc.js
├── .eslintignore
├── package.json
└── tsconfig.json
```

## Seguridad

- Contraseñas: argon2id
- JWT: access token 15m, refresh token 7d rotatorio y revocable
- Cookies: HttpOnly, SameSite=lax, Secure en producción
- RBAC: deny-by-default, @Public y @Roles obligatorios en cada endpoint
- Secretos: fuera del repo (.env), credenciales proveedor cifradas en BD (AES-256-GCM)
- Auditoría: solo inserción, sin secrets en payloads
- Rate limit en /auth/login
- Helmet, CORS restringido, body size limits

## Tests

- Unitarios: cálculo tributario, validación RUC/DNI, máquina de estados comprobante
- Integración (requiere PostgreSQL real): correlativo concurrente, idempotencia worker, reintentos
- E2E: login → crear producto/cliente → vender → comprobante aceptado → PDF → nota crédito

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`):
- Lint + typecheck
- Tests con PostgreSQL 16 real (migrate deploy)
- Build

## Despliegue local (Windows)

Ver `installer/` y `docs/INSTALACION.md`:
- PostgreSQL como servicio Windows
- API como servicio (NSSM/WinSW) → inicio automático sin login
- Inno Setup: instalador único
- pg_dump diario programado (Task Scheduler) + retención 30 días
- Reloj sincronizado (health check advierte si hay desfase)

## Licencia

Privado - Cliente Perú