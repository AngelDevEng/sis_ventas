import * as fs from 'fs';
import * as path from 'path';

describe('Append-only tables migration', () => {
  const migrationPath = path.join(
    process.cwd(),
    'prisma/migrations/20261211200000_init/migration.sql',
  );

  let migrationSql: string;

  beforeAll(() => {
    migrationSql = fs.readFileSync(migrationPath, 'utf-8');
  });

  it('should contain prevent_modification function', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION prevent_modification()',
    );
    expect(migrationSql).toContain(
      "RAISE EXCEPTION 'Table % is append-only: UPDATE and DELETE are not allowed'",
    );
    // Verify SECURITY DEFINER is NOT present
    expect(migrationSql).not.toContain('SECURITY DEFINER');
  });

  it('should have triggers on comprobante_evento', () => {
    expect(migrationSql).toContain(
      'CREATE TRIGGER comprobante_evento_prevent_update',
    );
    expect(migrationSql).toContain('BEFORE UPDATE ON "comprobante_evento"');
    expect(migrationSql).toContain(
      'FOR EACH ROW EXECUTE FUNCTION prevent_modification();',
    );

    expect(migrationSql).toContain(
      'CREATE TRIGGER comprobante_evento_prevent_delete',
    );
    expect(migrationSql).toContain('BEFORE DELETE ON "comprobante_evento"');
    expect(migrationSql).toContain(
      'FOR EACH ROW EXECUTE FUNCTION prevent_modification();',
    );
  });

  it('should have triggers on auditoria', () => {
    expect(migrationSql).toContain('CREATE TRIGGER auditoria_prevent_update');
    expect(migrationSql).toContain('BEFORE UPDATE ON "auditoria"');
    expect(migrationSql).toContain(
      'FOR EACH ROW EXECUTE FUNCTION prevent_modification();',
    );

    expect(migrationSql).toContain('CREATE TRIGGER auditoria_prevent_delete');
    expect(migrationSql).toContain('BEFORE DELETE ON "auditoria"');
    expect(migrationSql).toContain(
      'FOR EACH ROW EXECUTE FUNCTION prevent_modification();',
    );
  });

  it('should have CHECK constraints on comprobante', () => {
    expect(migrationSql).toContain(
      'CONSTRAINT "comprobante_subtotal_nonneg" CHECK ("subtotal" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "comprobante_igv_nonneg" CHECK ("igv" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "comprobante_total_nonneg" CHECK ("total" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "comprobante_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total")',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "comprobante_numero_pos" CHECK ("numero" > 0)',
    );
  });

  it('should have CHECK constraints on venta', () => {
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_subtotal_nonneg" CHECK ("subtotal" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_igv_nonneg" CHECK ("igv" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_total_nonneg" CHECK ("total" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total")',
    );
  });

  it('should have CHECK constraints on venta_item', () => {
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_item_cantidad_pos" CHECK ("cantidad" > 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_item_subtotal_nonneg" CHECK ("subtotal" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_item_igv_nonneg" CHECK ("igv" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_item_total_nonneg" CHECK ("total" >= 0)',
    );
    expect(migrationSql).toContain(
      'CONSTRAINT "venta_item_subtotal_igv_total" CHECK ("subtotal" + "igv" = "total")',
    );
  });

  it('should have comprobante fields: intentos, proximo_reintento_at, ultimo_error, motivo_codigo, sustento, fecha_emision', () => {
    expect(migrationSql).toContain('"intentos" INTEGER NOT NULL DEFAULT 0');
    expect(migrationSql).toContain('"proximo_reintento_at" TIMESTAMPTZ(6)');
    expect(migrationSql).toContain('"ultimo_error" TEXT');
    expect(migrationSql).toContain('"motivo_codigo" VARCHAR(10)');
    expect(migrationSql).toContain('"sustento" TEXT');
    expect(migrationSql).toContain('"fecha_emision" TIMESTAMPTZ(6) NOT NULL');
  });

  it('should have unique constraint on comprobante (empresa_id, tipo, serie, numero)', () => {
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "comprobante_empresa_id_tipo_serie_numero_key" ON "comprobante"("empresa_id", "tipo", "serie", "numero")',
    );
  });
});
