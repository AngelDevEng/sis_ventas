# AGENTS.md — MVP Sistema de Ventas con facturación electrónica SUNAT (Perú)

> Este archivo es la fuente de verdad para el agente que construye el sistema. Léelo completo antes de escribir código. Si algo no está aquí o es ambiguo, pregunta; no inventes reglas fiscales.

---

## 1. Contexto

- Sistema de ventas (POS + comprobantes electrónicos) para un cliente en Perú.
- **Se despliega en la PC del cliente** (sin hosting ni dominio). Debe **levantar solo al encender el equipo**.
- **El cliente aún no tiene RUC ni Clave SOL.** El sistema se construye y prueba completo en modo simulado (`mock`). El cliente configurará RUC, series y credenciales del proveedor fiscal después, desde la pantalla de configuración, sin cambiar código.
- Emisión fiscal vía un **PSE/OSE con API REST** (p. ej. Nubefact o EFACT), no generando XML UBL propio en el MVP.
- Objetivo: **MVP 100 % funcional** de punta a punta, seguro y listo para evolucionar con nuevos RF/RNF.

## 2. Alcance del MVP

### Dentro
| ID | Requisito | Prioridad |
|---|---|---|
| RF-01 | Login con roles (admin, cajero, contador) | Alta |
| RF-02 | CRUD productos: precio, unidad, afectación IGV (gravado/exonerado/inafecto) | Alta |
| RF-03 | CRUD clientes: tipo y número de documento (RUC, DNI, CE) | Alta |
| RF-04 | Venta con múltiples ítems, descuento por línea y forma de pago | Alta |
| RF-05 | Factura (01) y boleta (03) con serie y correlativo | Alta |
| RF-06 | Cálculo correcto de IGV, subtotal y total en PEN | Alta |
| RF-07 | Envío al proveedor fiscal; guardar estado y CDR | Alta |
| RF-08 | Reintento automático y reenvío manual de pendientes | Alta |
| RF-09 | Nota de crédito (07) por anulación o devolución | Alta |
| RF-10 | Comunicación de baja / anulación según tipo | Media |
| RF-11 | PDF A4 y ticket 80 mm con QR | Alta |
| RF-12 | Envío del comprobante por correo | Media |
| RF-13 | Stock básico (descuenta por venta) | Media |
| RF-14 | Reportes: ventas por día/producto/estado fiscal; exportar a Excel | Media |
| RF-15 | Configuración: empresa, RUC, series, credenciales del proveedor, `FISCAL_MODE` | Alta |

### Fuera del MVP (no implementar, solo dejar extensible)
Guía de remisión, retenciones, percepciones, detracciones, multi-sucursal/almacén, ERP contable, POS offline, pasarelas de pago, emisión directa a SUNAT (SEE-Contribuyente), USD (dejar el campo `moneda` listo pero operar en PEN).

## 3. Stack

| Capa | Tecnología |
|---|---|
| Frontend / POS | Next.js (React) + TypeScript + Tailwind (exportación estática o servido por el propio backend) |
| Backend | NestJS (Node.js LTS) + TypeScript estricto |
| Base de datos | PostgreSQL 16 |
| ORM / migraciones | Prisma (migraciones versionadas) |
| Cola de trabajos | **pg-boss** (sobre PostgreSQL; **sin Redis**) |
| Auth | JWT de acceso corto + refresh token rotatorio, RBAC |
| Hash contraseñas | argon2id |
| Validación | class-validator / zod en toda entrada |
| Dinero | `NUMERIC(14,2)` en BD y `decimal.js` en código. **Nunca `float`/`number` para importes** |
| PDF + QR | Plantilla HTML → PDF (Puppeteer) + librería QR |
| Almacenamiento | Carpeta local detrás de la interfaz `StorageService` (migrable a S3) |
| Logs | Pino (JSON) con `correlationId`; Sentry opcional |
| Pruebas | Jest, Supertest, Playwright |
| Servicios en Windows | PostgreSQL como servicio + app con NSSM o WinSW |
| Instalador | Inno Setup |
| CI | GitHub Actions (lint, tipos, pruebas, build) |

## 4. Arquitectura

Monolito modular. Cada módulo expone una interfaz; los módulos no acceden a las tablas de otros directamente.

```
apps/
  api/            # NestJS
    src/
      modules/
        auth/ users/ company/ catalog/ customers/
        sales/ billing/ fiscal/ reports/ audit/ storage/ mail/
      common/     # guards, filtros, interceptores, utilidades de dinero
      config/     # carga y validación de variables de entorno
    prisma/       # schema.prisma + migrations + seed
  web/            # Next.js
installer/        # scripts Inno Setup, NSSM/WinSW, backup
docs/             # decisiones (ADR), manual de instalación
```

### Interfaz del proveedor fiscal (patrón Adapter / Ports & Adapters)
El dominio **no conoce** el JSON de ningún proveedor.

```ts
interface FiscalProvider {
  emit(doc: FiscalDocumentDto): Promise<EmitResult>;       // ACEPTADO | OBSERVADO | RECHAZADO | PENDIENTE
  query(ref: DocumentRef): Promise<EmitResult>;            // consultar estado antes de reenviar
  void(ref: DocumentRef, reason: string): Promise<VoidResult>;
  getFiles(ref: DocumentRef): Promise<{ xml?: Buffer; cdr?: Buffer; pdf?: Buffer }>;
}
```
Implementaciones: `MockProvider` (obligatoria), `NubefactProvider` o `EfactProvider` (una, tras el MVP en mock). Selección por `FISCAL_MODE` y config de empresa.

### `FISCAL_MODE`
- `mock`: simula emisión, devuelve CDR ficticio, permite forzar casos de rechazo/timeout para pruebas. **El PDF lleva la marca "SIN VALIDEZ TRIBUTARIA"**.
- `sandbox`: ambiente de pruebas del proveedor.
- `production`: emite con validez tributaria. **Solo se activa si hay RUC, credenciales y series válidos, y exige confirmación explícita del admin.**

## 5. Reglas del dominio fiscal (críticas)

1. **Correlativo sin saltos ni duplicados:** se asigna dentro de una transacción de BD con bloqueo de fila por serie (`SELECT ... FOR UPDATE`).
2. **Venta primero, emisión después:** al confirmar la venta se guarda venta + comprobante `PENDIENTE` en una transacción; la emisión corre en un worker. La caja **nunca se bloquea** por SUNAT/proveedor.
3. **Idempotencia:** identificador único `RUC-tipo-serie-número`. Un reintento no puede crear un segundo comprobante.
4. **Antes de reenviar, consultar estado** (`query`). Si no hubo respuesta, el documento pudo haber llegado. **Nunca** re-emitir la misma operación con otro número.
5. **Inmutabilidad:** un comprobante `ACEPTADO` no se edita ni se borra. Se corrige con nota de crédito/débito.
6. **Estados:** `PENDIENTE → ACEPTADO | OBSERVADO | RECHAZADO | ANULADO`. Errores reintentables (red, timeout, 5xx, códigos SUNAT 0100–1999 según el proveedor) vuelven a la cola con backoff exponencial; rechazos definitivos de negocio (2000–3999) **no se reintentan** y alertan al usuario.
7. **Evidencia:** guardar siempre payload enviado, respuesta, XML, CDR y PDF por comprobante (`comprobante_evento`, `archivo_fiscal`). Retener según indique el contador.
8. **Cálculo tributario centralizado** en un único módulo puro (sin I/O) con pruebas exhaustivas: IGV 18 % general (confirmar con el contador si aplica otra tasa), gravado/exonerado/inafecto/gratuito, descuento por línea, redondeo a 2 decimales con regla documentada. Total = suma de líneas, validado contra el proveedor.
9. **Documento del cliente:** factura exige RUC válido (11 dígitos, checksum). Boleta: DNI/CE/"sin documento" según monto; el umbral de identificación obligatoria debe confirmarse con el contador (referencia habitual: S/ 700) y ser configurable.
10. **No inventar** códigos de catálogo SUNAT. Usar los catálogos oficiales (unidades, tipos de documento, afectación IGV) cargados como seed versionado y revisados con el contador.

## 6. Modelo de datos (mínimo)

Todas las tablas: `id` (UUID), `empresa_id`, `created_at`, `updated_at`, `created_by`. Multi-empresa desde el día 1 (aunque el MVP use una).

`empresa` · `usuario` · `producto` · `cliente` · `serie` · `venta` · `venta_item` · `comprobante` · `comprobante_evento` · `archivo_fiscal` · `auditoria` · `configuracion`

Índices obligatorios: `UNIQUE(empresa_id, tipo, serie, numero)` en `comprobante`; índice por `estado` para el worker; índices por `num_doc` en cliente y `codigo` en producto.

## 7. API (REST, prefijo `/api/v1`)

Auth: `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
Catálogo: `/products`, `/customers` (CRUD paginado)
Ventas: `POST /sales` (crea venta + comprobante pendiente), `GET /sales/:id`
Comprobantes: `GET /documents`, `GET /documents/:id`, `POST /documents/:id/retry`, `POST /documents/:id/credit-note`, `POST /documents/:id/void`, `GET /documents/:id/pdf|xml|cdr`, `POST /documents/:id/email`
Config: `GET/PUT /settings/company`, `/settings/series`, `/settings/fiscal` (credenciales nunca se devuelven en claro)
Reportes: `GET /reports/sales`, `GET /reports/sales/export.xlsx`
Salud: `GET /health` (BD, cola, proveedor)

Reglas: DTOs validados, paginación, errores con formato uniforme `{code, message, details, correlationId}`, documentación OpenAPI.

## 8. Seguridad (obligatorio)

- Contraseñas con **argon2id**; política mínima de longitud; bloqueo temporal tras intentos fallidos (rate limit en `/auth/login`).
- JWT de acceso de vida corta; refresh token rotatorio y revocable; cookies `HttpOnly` + `SameSite` si el front va en el mismo origen.
- **RBAC** en cada endpoint (guards). Cajero: vender y consultar; contador: reportes y comprobantes; admin: todo, incluida configuración fiscal.
- **Secretos fuera del código y del repo:** `.env` ignorado por Git, `.env.example` sin valores reales. Credenciales del proveedor y tokens **cifrados en BD** (AES-256-GCM con clave maestra en variable de entorno/archivo protegido del equipo). Nunca en logs ni respuestas.
- Validar y sanear toda entrada; consultas solo parametrizadas (Prisma); protección contra inyección, XSS (escape en plantillas y PDF) y CSRF.
- `helmet`, CORS restringido al origen del front, límites de tamaño de body, rate limiting global.
- Escucha de red: por defecto solo `localhost`; si se habilita red local, hacerlo explícitamente por configuración y con aviso al admin.
- PostgreSQL: usuario de aplicación con mínimos privilegios, puerto no expuesto fuera de la máquina, contraseña fuerte generada por el instalador.
- **Auditoría:** registrar quién emitió, anuló, reintentó o cambió configuración, con antes/después. La tabla de auditoría es solo de inserción.
- Dependencias: `npm audit` en CI, versiones fijadas con lockfile, sin paquetes abandonados.
- Cumplimiento de datos personales (Ley 29733): recopilar el mínimo de datos del cliente final, controlar accesos y no exponerlos en logs.
- Modo `production`: bloquear cambios de serie/correlativo salvo admin y con auditoría.

## 9. Buenas prácticas de código

- TypeScript `strict`, ESLint + Prettier, commits convencionales, ramas cortas con PR.
- Funciones pequeñas, un módulo = una responsabilidad; lógica de negocio en servicios/dominio, no en controladores.
- Sin `any`; sin números mágicos; constantes y catálogos centralizados.
- Errores tipados; nunca tragar excepciones; logs con `correlationId` por comprobante.
- Configuración validada al arrancar (falla rápido si falta una variable).
- Migraciones reversibles y probadas; seed idempotente.
- Cada decisión importante se documenta en `docs/adr/NNN-titulo.md`.
- Nada de datos reales de clientes en el repo ni en las pruebas.

## 10. Pruebas (criterio de calidad)

- **Unitarias:** cálculo tributario (todos los tipos de afectación, descuentos, redondeo), validación de RUC/DNI, máquina de estados del comprobante.
- **Integración (BD real de pruebas):** asignación de correlativo con concurrencia (sin saltos ni duplicados), idempotencia del worker, reintentos con backoff, venta que no se pierde si el proveedor falla.
- **E2E (Playwright):** login → crear producto y cliente → vender → ver comprobante aceptado en `mock` → descargar PDF → nota de crédito.
- **Casos mock obligatorios:** aceptado, observado, rechazado, timeout con reintento, respuesta perdida seguida de `query`.
- Cobertura mínima razonable en dominio fiscal (objetivo ≥ 90 % en el módulo de cálculo y emisión).

## 11. Despliegue local en la PC del cliente

- Objetivo: PC con Windows (confirmar con el cliente). Acceso por `http://localhost:<puerto>` y, si se habilita, por IP/nombre local desde otras PCs.
- **Servicios de Windows con inicio automático y reinicio ante fallas:** PostgreSQL (servicio) y la API (con NSSM/WinSW). El front se sirve desde la API o un servidor estático ligero. Debe funcionar **sin iniciar sesión** de usuario.
- **Instalador único (Inno Setup):** instala PostgreSQL, la app y los servicios, genera contraseñas y clave de cifrado, ejecuta migraciones y seed, crea acceso directo y el usuario admin inicial (con cambio obligatorio de contraseña).
- **Actualizaciones:** mismo instalador, con respaldo previo automático de la BD y migraciones.
- **Respaldos:** `pg_dump` diario programado (Programador de tareas) a una carpeta + copia a USB/nube del cliente; retención de al menos 30 días; script de restauración documentado y **probado**. Incluir también los archivos fiscales (XML, CDR, PDF).
- **Reloj:** verificar sincronización horaria; avisar en `/health` si hay desfase notable.
- **Sin internet:** las ventas continúan, los comprobantes quedan `PENDIENTE` y el panel muestra alerta; al volver la conexión el worker los envía en orden.
- Registrar logs en archivo con rotación en una carpeta conocida.

## 12. Pantalla de configuración (RF-15)

Empresa (RUC, razón social, dirección, ubigeo, logo), series por tipo, proveedor fiscal y credenciales (campos enmascarados), `FISCAL_MODE`, correo saliente, umbrales (boleta con identificación), respaldo. Cambiar a `production` requiere: RUC válido, credenciales verificadas con una llamada de prueba, series definidas y confirmación del admin.

## 13. Orden de construcción sugerido

1. Repo, CI, lint, estructura, validación de entorno, Prisma + Postgres, `/health`.
2. Auth + usuarios + RBAC + auditoría.
3. Empresa/configuración, catálogos SUNAT (seed), productos y clientes.
4. Series y correlativo transaccional (con pruebas de concurrencia).
5. Módulo de cálculo tributario (puro, con pruebas).
6. Ventas + creación de comprobante `PENDIENTE`.
7. `FiscalProvider` + `MockProvider` + worker pg-boss (reintentos, idempotencia, `query`).
8. PDF/QR, almacenamiento de archivos, correo.
9. Nota de crédito y baja.
10. Stock y reportes (Excel).
11. Front POS: venta rápida con teclado/lector de barras (meta: venta en menos de 6 clics).
12. Instalador, servicios de Windows, respaldos, manual de instalación y operación.
13. Adaptador del proveedor real (cuando el cliente tenga proveedor y credenciales) y pruebas en `sandbox`.

## 14. Definición de terminado (MVP)

- [ ] Todos los RF de prioridad Alta funcionan de punta a punta en modo `mock`.
- [ ] Pruebas unitarias, de integración y E2E en verde en CI.
- [ ] Cero correlativos duplicados o saltados bajo concurrencia.
- [ ] Una venta nunca se pierde si el proveedor falla o no hay internet.
- [ ] Secretos cifrados, sin credenciales en logs ni repo; RBAC verificado.
- [ ] El sistema levanta solo al encender la PC, sin iniciar sesión.
- [ ] Respaldo y restauración probados.
- [ ] Manual de instalación y de operación en `docs/`.
- [ ] Cambio `mock → sandbox → production` posible solo desde configuración.

## 15. Pendientes que NO debes resolver tú (los hace el cliente / contador)

- Obtener RUC activo, habilitarlo como emisor electrónico y activar Clave SOL.
- Elegir y contratar el PSE/OSE; entregar credenciales de pruebas y producción.
- Confirmar con el contador: tasa de IGV aplicable, umbral de identificación en boletas, plazos de envío, política de conservación y definición de series.
- Verificar con el proveedor elegido la vigencia de normas recientes de SUNAT antes del paso a producción.

## 16. Reglas de trabajo para el agente

- No inventar reglas tributarias ni códigos de catálogo; ante duda, dejar un `TODO(contador)` y preguntar.
- No agregar funcionalidades fuera del alcance sin que se registre como RF/RNF.
- Cada nuevo RF/RNF se agrega al backlog con ID, prioridad, impacto fiscal y criterio de aceptación antes de implementarse.
- Entregar en incrementos pequeños y verificables; correr pruebas antes de dar algo por terminado.
- Nunca ejecutar emisiones reales (`production`) durante el desarrollo.
