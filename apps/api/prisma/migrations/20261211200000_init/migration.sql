-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('ADMIN', 'CAJERO', 'CONTADOR');

-- CreateEnum
CREATE TYPE "TipoComprobante" AS ENUM ('FACTURA', 'BOLETA', 'NOTA_CREDITO');

-- CreateEnum
CREATE TYPE "EstadoComprobante" AS ENUM ('PENDIENTE', 'ACEPTADO', 'OBSERVADO', 'RECHAZADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "AfectacionIGV" AS ENUM ('GRAVADO', 'EXONERADO', 'INAFECTO', 'GRATUITO');

-- CreateEnum
CREATE TYPE "FiscalMode" AS ENUM ('MOCK', 'SANDBOX', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "TipoDocumentoIdentidad" AS ENUM ('RUC', 'DNI', 'CE');

-- CreateEnum
CREATE TYPE "UnidadMedida" AS ENUM ('NIU', 'KG', 'LT', 'M2', 'M3');

-- CreateTable
CREATE TABLE "empresa" (
    "id" UUID NOT NULL,
    "ruc" VARCHAR(11),
    "razon_social" TEXT,
    "nombre_comercial" TEXT,
    "direccion" TEXT,
    "ubigeo" VARCHAR(6),
    "logo" TEXT,
    "fiscal_mode" "FiscalMode" NOT NULL DEFAULT 'MOCK',
    "proveedor_fiscal" TEXT,
    "credenciales_cifradas" BYTEA,
    "correo_saliente" JSONB,
    "umbral_boleta_identificacion" DECIMAL(14,2) DEFAULT 700,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "empresa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "rol" "Rol" NOT NULL DEFAULT 'CAJERO',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "ultimo_acceso" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producto" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "descripcion" TEXT,
    "precio_unitario" DECIMAL(14,2) NOT NULL,
    "unidad_medida" "UnidadMedida" NOT NULL,
    "afectacion_igv" "AfectacionIGV" NOT NULL,
    "stock" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cliente" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "tipo_documento" "TipoDocumentoIdentidad" NOT NULL,
    "num_documento" VARCHAR(15) NOT NULL,
    "razon_social" VARCHAR(200) NOT NULL,
    "direccion" TEXT,
    "ubigeo" VARCHAR(6),
    "email" VARCHAR(255),
    "telefono" VARCHAR(20),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "serie" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "tipo" "TipoComprobante" NOT NULL,
    "serie" VARCHAR(4) NOT NULL,
    "ultimo_correlativo" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "serie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venta" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "cajero_id" UUID NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "igv" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "moneda" VARCHAR(3) NOT NULL DEFAULT 'PEN',
    "forma_pago" VARCHAR(50) NOT NULL,
    "observaciones" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "venta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "venta_subtotal_nonneg" CHECK ("subtotal" >= 0),
    CONSTRAINT "venta_igv_nonneg" CHECK ("igv" >= 0),
    CONSTRAINT "venta_total_nonneg" CHECK ("total" >= 0),
    CONSTRAINT "venta_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total")
);

-- CreateTable
CREATE TABLE "venta_item" (
    "id" UUID NOT NULL,
    "venta_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad" DECIMAL(14,4) NOT NULL,
    "precio_unitario" DECIMAL(14,2) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "afectacion_igv" "AfectacionIGV" NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "igv" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "venta_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "venta_item_cantidad_pos" CHECK ("cantidad" > 0),
    CONSTRAINT "venta_item_subtotal_nonneg" CHECK ("subtotal" >= 0),
    CONSTRAINT "venta_item_igv_nonneg" CHECK ("igv" >= 0),
    CONSTRAINT "venta_item_total_nonneg" CHECK ("total" >= 0),
    CONSTRAINT "venta_item_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total")
);

-- CreateTable
CREATE TABLE "refresh_token" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comprobante" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "venta_id" UUID,
    "serie_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "tipo" "TipoComprobante" NOT NULL,
    "serie" VARCHAR(4) NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha_emision" TIMESTAMPTZ(6) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "igv" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "moneda" VARCHAR(3) NOT NULL DEFAULT 'PEN',
    "estado" "EstadoComprobante" NOT NULL DEFAULT 'PENDIENTE',
    "hash_cdr" TEXT,
    "numero_orden" VARCHAR(50),
    "ticket" TEXT,
    "observaciones" TEXT,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximo_reintento_at" TIMESTAMPTZ(6),
    "ultimo_error" TEXT,
    "motivo_codigo" VARCHAR(10),
    "sustento" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "nota_credito_de_id" UUID,

    CONSTRAINT "comprobante_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "comprobante_subtotal_nonneg" CHECK ("subtotal" >= 0),
    CONSTRAINT "comprobante_igv_nonneg" CHECK ("igv" >= 0),
    CONSTRAINT "comprobante_total_nonneg" CHECK ("total" >= 0),
    CONSTRAINT "comprobante_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total"),
    CONSTRAINT "comprobante_numero_pos" CHECK ("numero" > 0)
);

-- CreateTable
CREATE TABLE "comprobante_evento" (
    "id" UUID NOT NULL,
    "comprobante_id" UUID NOT NULL,
    "tipo" VARCHAR(50) NOT NULL,
    "request_payload" JSONB,
    "response_payload" JSONB,
    "estado" "EstadoComprobante",
    "error_code" VARCHAR(20),
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "comprobante_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "archivo_fiscal" (
    "id" UUID NOT NULL,
    "comprobante_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "contenido" BYTEA NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "archivo_fiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracion" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "clave" VARCHAR(100) NOT NULL,
    "valor" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "configuracion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID,
    "accion" VARCHAR(50) NOT NULL,
    "entidad" VARCHAR(50) NOT NULL,
    "entidad_id" UUID NOT NULL,
    "antes" JSONB,
    "despues" JSONB,
    "ip" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "empresa_ruc_key" ON "empresa"("ruc");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_email_key" ON "usuario"("email");

-- CreateIndex
CREATE INDEX "usuario_empresa_id_idx" ON "usuario"("empresa_id");

-- CreateIndex
CREATE INDEX "producto_empresa_id_idx" ON "producto"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "producto_empresa_id_codigo_key" ON "producto"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "cliente_empresa_id_idx" ON "cliente"("empresa_id");

-- CreateIndex
CREATE INDEX "cliente_num_documento_idx" ON "cliente"("num_documento");

-- CreateIndex
CREATE UNIQUE INDEX "cliente_empresa_id_tipo_documento_num_documento_key" ON "cliente"("empresa_id", "tipo_documento", "num_documento");

-- CreateIndex
CREATE INDEX "serie_empresa_id_idx" ON "serie"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "serie_empresa_id_tipo_serie_key" ON "serie"("empresa_id", "tipo", "serie");

-- CreateIndex
CREATE INDEX "venta_empresa_id_idx" ON "venta"("empresa_id");

-- CreateIndex
CREATE INDEX "venta_created_at_idx" ON "venta"("created_at");

-- CreateIndex
CREATE INDEX "venta_item_venta_id_idx" ON "venta_item"("venta_id");

-- CreateIndex
CREATE INDEX "venta_item_producto_id_idx" ON "venta_item"("producto_id");

-- CreateIndex
CREATE INDEX "refresh_token_usuario_id_idx" ON "refresh_token"("usuario_id");

-- CreateIndex
CREATE INDEX "refresh_token_family_id_idx" ON "refresh_token"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "comprobante_venta_id_key" ON "comprobante"("venta_id");

-- CreateIndex
CREATE INDEX "comprobante_empresa_id_idx" ON "comprobante"("empresa_id");

-- CreateIndex
CREATE INDEX "comprobante_estado_idx" ON "comprobante"("estado");

-- CreateIndex
CREATE INDEX "comprobante_fecha_emision_idx" ON "comprobante"("fecha_emision");

-- CreateIndex
CREATE INDEX "comprobante_cliente_id_idx" ON "comprobante"("cliente_id");

-- CreateIndex
CREATE INDEX "comprobante_proximo_reintento_at_idx" ON "comprobante"("proximo_reintento_at");

-- CreateIndex
CREATE UNIQUE INDEX "comprobante_empresa_id_tipo_serie_numero_key" ON "comprobante"("empresa_id", "tipo", "serie", "numero");

-- CreateIndex
CREATE INDEX "comprobante_evento_comprobante_id_idx" ON "comprobante_evento"("comprobante_id");

-- CreateIndex
CREATE INDEX "comprobante_evento_created_at_idx" ON "comprobante_evento"("created_at");

-- CreateIndex
CREATE INDEX "archivo_fiscal_comprobante_id_idx" ON "archivo_fiscal"("comprobante_id");

-- CreateIndex
CREATE UNIQUE INDEX "configuracion_empresa_id_clave_key" ON "configuracion"("empresa_id", "clave");

-- CreateIndex
CREATE INDEX "auditoria_empresa_id_idx" ON "auditoria"("empresa_id");

-- CreateIndex
CREATE INDEX "auditoria_created_at_idx" ON "auditoria"("created_at");

-- CreateIndex
CREATE INDEX "auditoria_entidad_entidad_id_idx" ON "auditoria"("entidad", "entidad_id");

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto" ADD CONSTRAINT "producto_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serie" ADD CONSTRAINT "serie_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta" ADD CONSTRAINT "venta_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta" ADD CONSTRAINT "venta_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta" ADD CONSTRAINT "venta_cajero_id_fkey" FOREIGN KEY ("cajero_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_item" ADD CONSTRAINT "venta_item_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "venta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_item" ADD CONSTRAINT "venta_item_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "venta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_serie_id_fkey" FOREIGN KEY ("serie_id") REFERENCES "serie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_nota_credito_de_id_fkey" FOREIGN KEY ("nota_credito_de_id") REFERENCES "comprobante"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comprobante_evento" ADD CONSTRAINT "comprobante_evento_comprobante_id_fkey" FOREIGN KEY ("comprobante_id") REFERENCES "comprobante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivo_fiscal" ADD CONSTRAINT "archivo_fiscal_comprobante_id_fkey" FOREIGN KEY ("comprobante_id") REFERENCES "comprobante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configuracion" ADD CONSTRAINT "configuracion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Triggers to prevent UPDATE/DELETE on append-only tables
CREATE OR REPLACE FUNCTION prevent_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only: UPDATE and DELETE are not allowed', TG_TABLE_NAME;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER comprobante_evento_prevent_update
BEFORE UPDATE ON "comprobante_evento"
FOR EACH ROW EXECUTE FUNCTION prevent_modification();

CREATE TRIGGER comprobante_evento_prevent_delete
BEFORE DELETE ON "comprobante_evento"
FOR EACH ROW EXECUTE FUNCTION prevent_modification();

CREATE TRIGGER auditoria_prevent_update
BEFORE UPDATE ON "auditoria"
FOR EACH ROW EXECUTE FUNCTION prevent_modification();

CREATE TRIGGER auditoria_prevent_delete
BEFORE DELETE ON "auditoria"
FOR EACH ROW EXECUTE FUNCTION prevent_modification();