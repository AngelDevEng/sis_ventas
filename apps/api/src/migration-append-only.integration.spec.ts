import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import * as path from 'path';

const prisma = new PrismaClient();

const hasDatabase =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('localhost:5432/db');

describe('Migration append-only tables - Integration (requires PostgreSQL)', () => {
  const testEmpresaId = '00000000-0000-0000-0000-000000000001';
  const testUserId = '00000000-0000-0000-0000-000000000002';
  const testClienteId = '00000000-0000-0000-0000-000000000003';
  const testSerieId = '00000000-0000-0000-0000-000000000004';
  const testVentaId = '00000000-0000-0000-0000-000000000005';
  const testComprobanteId = '00000000-0000-0000-0000-000000000006';

  beforeAll(() => {
    if (!hasDatabase) {
      console.log(
        '⏭️  Skipping integration tests: DATABASE_URL not configured for real PostgreSQL',
      );
      return;
    }
    try {
      execSync('npx prisma migrate reset --force --skip-seed', {
        cwd: path.join(__dirname, '../../'),
        stdio: 'inherit',
      });
      execSync('npx prisma migrate deploy', {
        cwd: path.join(__dirname, '../../'),
        stdio: 'inherit',
      });
    } catch (e) {
      console.log('Migration reset/deploy failed:', e);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    if (!hasDatabase) return;
    await prisma.comprobanteEvento.deleteMany({
      where: { comprobanteId: testComprobanteId },
    });
    await prisma.auditoria.deleteMany({ where: { empresaId: testEmpresaId } });
    await prisma.comprobante.deleteMany({ where: { id: testComprobanteId } });
    await prisma.ventaItem.deleteMany({ where: { ventaId: testVentaId } });
    await prisma.venta.deleteMany({ where: { id: testVentaId } });
    await prisma.serie.deleteMany({ where: { id: testSerieId } });
    await prisma.cliente.deleteMany({ where: { id: testClienteId } });
    await prisma.usuario.deleteMany({ where: { id: testUserId } });
    await prisma.empresa.deleteMany({ where: { id: testEmpresaId } });
  });

  async function setupTestData() {
    await prisma.empresa.create({
      data: {
        id: testEmpresaId,
        ruc: '20000000001',
        razonSocial: 'Test SAC',
        fiscalMode: 'MOCK',
      },
    });

    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'test@test.com',
        passwordHash: 'hash',
        nombre: 'Test User',
        rol: 'ADMIN',
        mustChangePassword: false,
      },
    });

    await prisma.cliente.create({
      data: {
        id: testClienteId,
        empresaId: testEmpresaId,
        tipoDocumento: 'RUC',
        numDocumento: '20000000002',
        razonSocial: 'Cliente Test',
      },
    });

    await prisma.serie.create({
      data: {
        id: testSerieId,
        empresaId: testEmpresaId,
        tipo: 'FACTURA',
        serie: 'F001',
        ultimoCorrelativo: 0,
      },
    });

    await prisma.venta.create({
      data: {
        id: testVentaId,
        empresaId: testEmpresaId,
        clienteId: testClienteId,
        cajeroId: testUserId,
        subtotal: 100.0,
        igv: 18.0,
        total: 118.0,
        formaPago: 'EFECTIVO',
      },
    });

    await prisma.comprobante.create({
      data: {
        id: testComprobanteId,
        empresaId: testEmpresaId,
        ventaId: testVentaId,
        serieId: testSerieId,
        clienteId: testClienteId,
        usuarioId: testUserId,
        tipo: 'FACTURA',
        serie: 'F001',
        numero: 1,
        fechaEmision: new Date(),
        subtotal: 100.0,
        igv: 18.0,
        total: 118.0,
        estado: 'PENDIENTE',
      },
    });
  }

  describe('Append-only triggers', () => {
    beforeEach(async () => {
      if (!hasDatabase) return;
      await setupTestData();
    });

    it('should allow INSERT on auditoria', async () => {
      if (!hasDatabase) return;
      await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testUserId,
          accion: 'TEST',
          entidad: 'test',
          entidadId: 'test-id',
        },
      });
      expect(true).toBe(true);
    });

    it('should REJECT UPDATE on auditoria', async () => {
      if (!hasDatabase) return;
      const audit = await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testUserId,
          accion: 'TEST',
          entidad: 'test',
          entidadId: 'test-id',
        },
      });

      await expect(
        prisma.auditoria.update({
          where: { id: audit.id },
          data: { accion: 'UPDATED' },
        }),
      ).rejects.toThrow(/append-only: UPDATE and DELETE are not allowed/);
    });

    it('should REJECT DELETE on auditoria', async () => {
      if (!hasDatabase) return;
      const audit = await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testUserId,
          accion: 'TEST',
          entidad: 'test',
          entidadId: 'test-id',
        },
      });

      await expect(
        prisma.auditoria.delete({ where: { id: audit.id } }),
      ).rejects.toThrow(/append-only: UPDATE and DELETE are not allowed/);
    });

    it('should allow INSERT on comprobante_evento', async () => {
      if (!hasDatabase) return;
      await prisma.comprobanteEvento.create({
        data: {
          comprobanteId: testComprobanteId,
          tipo: 'EMIT',
          estado: 'PENDIENTE',
        },
      });
      expect(true).toBe(true);
    });

    it('should REJECT UPDATE on comprobante_evento', async () => {
      if (!hasDatabase) return;
      const event = await prisma.comprobanteEvento.create({
        data: {
          comprobanteId: testComprobanteId,
          tipo: 'EMIT',
          estado: 'PENDIENTE',
        },
      });

      await expect(
        prisma.comprobanteEvento.update({
          where: { id: event.id },
          data: { estado: 'ACEPTADO' },
        }),
      ).rejects.toThrow(/append-only: UPDATE and DELETE are not allowed/);
    });

    it('should REJECT DELETE on comprobante_evento', async () => {
      if (!hasDatabase) return;
      const event = await prisma.comprobanteEvento.create({
        data: {
          comprobanteId: testComprobanteId,
          tipo: 'EMIT',
          estado: 'PENDIENTE',
        },
      });

      await expect(
        prisma.comprobanteEvento.delete({ where: { id: event.id } }),
      ).rejects.toThrow(/append-only: UPDATE and DELETE are not allowed/);
    });
  });

  describe('CHECK constraints', () => {
    beforeEach(async () => {
      if (!hasDatabase) return;
      await setupTestData();
    });

    it('should REJECT comprobante with negative total', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.comprobante.create({
          data: {
            id: 'test-negative-total',
            empresaId: testEmpresaId,
            serieId: testSerieId,
            clienteId: testClienteId,
            usuarioId: testUserId,
            tipo: 'FACTURA',
            serie: 'F001',
            numero: 2,
            fechaEmision: new Date(),
            subtotal: 100.0,
            igv: 18.0,
            total: -10.0,
            estado: 'PENDIENTE',
          },
        }),
      ).rejects.toThrow(/comprobante_total_nonneg/);
    });

    it('should REJECT comprobante with subtotal + igv != total', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.comprobante.create({
          data: {
            id: 'test-mismatch-total',
            empresaId: testEmpresaId,
            serieId: testSerieId,
            clienteId: testClienteId,
            usuarioId: testUserId,
            tipo: 'FACTURA',
            serie: 'F001',
            numero: 3,
            fechaEmision: new Date(),
            subtotal: 100.0,
            igv: 18.0,
            total: 200.0,
            estado: 'PENDIENTE',
          },
        }),
      ).rejects.toThrow(/comprobante_subtotal_igv_total/);
    });

    it('should REJECT comprobante with numero <= 0', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.comprobante.create({
          data: {
            id: 'test-zero-numero',
            empresaId: testEmpresaId,
            serieId: testSerieId,
            clienteId: testClienteId,
            usuarioId: testUserId,
            tipo: 'FACTURA',
            serie: 'F001',
            numero: 0,
            fechaEmision: new Date(),
            subtotal: 100.0,
            igv: 18.0,
            total: 118.0,
            estado: 'PENDIENTE',
          },
        }),
      ).rejects.toThrow(/comprobante_numero_pos/);
    });

    it('should REJECT venta_item with cantidad <= 0', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.ventaItem.create({
          data: {
            id: 'test-zero-cantidad',
            ventaId: testVentaId,
            productoId: '00000000-0000-0000-0000-000000000007',
            cantidad: 0,
            precioUnitario: 10.0,
            afectacionIgv: 'GRAVADO',
            subtotal: 0,
            igv: 0,
            total: 0,
          },
        }),
      ).rejects.toThrow(/venta_item_cantidad_pos/);
    });

    it('should REJECT venta with subtotal + igv != total', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.venta.create({
          data: {
            id: 'test-venta-mismatch',
            empresaId: testEmpresaId,
            clienteId: testClienteId,
            cajeroId: testUserId,
            subtotal: 100.0,
            igv: 18.0,
            total: 999.0,
            formaPago: 'EFECTIVO',
          },
        }),
      ).rejects.toThrow(/venta_subtotal_igv_total/);
    });
  });

  describe('Comprobante required fields', () => {
    beforeEach(async () => {
      if (!hasDatabase) return;
      await setupTestData();
    });

    it('should have intentos, proximo_reintento_at, ultimo_error, motivo_codigo, sustento, fecha_emision', async () => {
      if (!hasDatabase) return;
      const c = await prisma.comprobante.findUnique({
        where: { id: testComprobanteId },
      });
      expect(c).not.toBeNull();
      if (!c) return;
      expect(c.intentos).toBe(0);
      expect(c.proximoReintentoAt).toBeNull();
      expect(c.ultimoError).toBeNull();
      expect(c.motivoCodigo).toBeNull();
      expect(c.sustento).toBeNull();
      expect(c.fechaEmision).toBeInstanceOf(Date);
    });
  });
});
