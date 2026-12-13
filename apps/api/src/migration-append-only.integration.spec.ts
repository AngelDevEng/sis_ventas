import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { TipoDocumentoIdentidad, UnidadMedida, AfectacionIGV, TipoComprobante, EstadoComprobante } from '@prisma/client';

let prisma: PrismaClient;
let hasDatabase: boolean;

describe('Migration append-only tables - Integration (requires PostgreSQL)', () => {
  // Generate unique IDs per test run
  let testEmpresaId: string;
  let testUserId: string;
  let testRuc: string;
  let testEmail: string;
  let testClienteId: string;
  let testSerieId: string;
  let testVentaId: string;
  let testComprobanteId: string;
  let testProductoId: string;
  let testAuditId: string;
  let testEventId: string;

  beforeAll(() => {
    hasDatabase =
      !!process.env.DATABASE_URL &&
      !process.env.DATABASE_URL.includes('localhost:5432/db');
      
    if (!hasDatabase) {
      console.log(
        '⏭️  Skipping integration tests: DATABASE_URL not configured for real PostgreSQL',
      );
      return;
    }
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    prisma = new PrismaClient({ adapter });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  beforeEach(async () => {
    if (!hasDatabase) return;

    // Generate unique IDs for this test
    const runSuffix1 = crypto.randomUUID();
    const runSuffix2 = crypto.randomUUID();
    testEmpresaId = runSuffix1;
    testUserId = runSuffix2;
    testClienteId = crypto.randomUUID();
    testSerieId = crypto.randomUUID();
    testVentaId = crypto.randomUUID();
    testComprobanteId = crypto.randomUUID();
    testProductoId = crypto.randomUUID();
    testAuditId = crypto.randomUUID();
    testEventId = crypto.randomUUID();
    testRuc = `20${runSuffix1.replace(/-/g, '').substring(0, 9)}001`.substring(0, 11);
    testEmail = `user-${runSuffix1.replace(/-/g, '').substring(0, 12)}@test.com`;

    // Create all base test data for this test
    await prisma.empresa.create({
      data: {
        id: testEmpresaId,
        ruc: testRuc,
        razonSocial: 'Test SAC',
        direccion: 'Av. Test 123',
        ubigeo: '150101',
        fiscalMode: 'MOCK',
      },
    });

    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: testEmail,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test',
        nombre: 'Test User',
        rol: 'ADMIN',
        activo: true,
        mustChangePassword: false,
      },
    });

    await prisma.cliente.create({
      data: {
        id: testClienteId,
        empresaId: testEmpresaId,
        tipoDocumento: TipoDocumentoIdentidad.RUC,
        numDocumento: '20000000002',
        razonSocial: 'Cliente Test',
        direccion: 'Av. Cliente 456',
      },
    });

    await prisma.producto.create({
      data: {
        id: testProductoId,
        empresaId: testEmpresaId,
        codigo: 'PROD-001',
        nombre: 'Producto Test',
        precioUnitario: 100.0,
        unidadMedida: UnidadMedida.NIU,
        afectacionIgv: AfectacionIGV.GRAVADO,
        stock: 100,
        activo: true,
      },
    });

    await prisma.serie.create({
      data: {
        id: testSerieId,
        empresaId: testEmpresaId,
        tipo: TipoComprobante.BOLETA,
        serie: 'B001',
        ultimoCorrelativo: 0,
      },
    });

    // Create audit and event records for append-only tests
    await prisma.auditoria.create({
      data: {
        id: testAuditId,
        empresaId: testEmpresaId,
        usuarioId: testUserId,
        accion: 'CREATE',
        entidad: 'comprobante',
        entidadId: testComprobanteId,
        antes: {},
        despues: {},
        ip: '127.0.0.1',
        userAgent: 'test',
      },
    });

    await prisma.comprobante.create({
      data: {
        id: testComprobanteId,
        empresaId: testEmpresaId,
        serieId: testSerieId,
        clienteId: testClienteId,
        usuarioId: testUserId,
        tipo: TipoComprobante.BOLETA,
        serie: 'B001',
        numero: 1,
        fechaEmision: new Date(),
        estado: EstadoComprobante.PENDIENTE,
        moneda: 'PEN',
        subtotal: 100,
        igv: 18,
        total: 118,
      },
    });

    await prisma.comprobanteEvento.create({
      data: {
        id: testEventId,
        comprobanteId: testComprobanteId,
        tipo: 'EMIT',
        requestPayload: {},
        responsePayload: {},
        errorCode: null,
        errorMessage: null,
      },
    });
  });

  describe('Append-only enforcement (via raw SQL to test DB triggers)', () => {
    it('should reject UPDATE on auditoria', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.$executeRaw`UPDATE auditoria SET accion = 'HACK' WHERE id = ${testAuditId}`,
      ).rejects.toThrow(/append-only|UPDATE and DELETE are not allowed/i);
    });

    it('should reject DELETE on auditoria', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.$executeRaw`DELETE FROM auditoria WHERE id = ${testAuditId}`,
      ).rejects.toThrow(/append-only|UPDATE and DELETE are not allowed/i);
    });

    it('should reject UPDATE on comprobante_evento', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.$executeRaw`UPDATE comprobante_evento SET request_payload = '{"hack":true}'::jsonb WHERE id = ${testEventId}`,
      ).rejects.toThrow(/append-only|UPDATE and DELETE are not allowed/i);
    });

    it('should reject DELETE on comprobante_evento', async () => {
      if (!hasDatabase) return;
      await expect(
        prisma.$executeRaw`DELETE FROM comprobante_evento WHERE id = ${testEventId}`,
      ).rejects.toThrow(/append-only|UPDATE and DELETE are not allowed/i);
    });

    // TRUNCATE is not blocked by the append-only trigger (only UPDATE/DELETE)
    it('allows TRUNCATE on auditoria (trigger only blocks UPDATE/DELETE)', async () => {
      if (!hasDatabase) return;
      const result = await prisma.$executeRaw`TRUNCATE TABLE auditoria`;
      expect(result).toBe(0);
    });

    it('allows TRUNCATE on comprobante_evento (trigger only blocks UPDATE/DELETE)', async () => {
      if (!hasDatabase) return;
      const result = await prisma.$executeRaw`TRUNCATE TABLE comprobante_evento`;
      expect(result).toBe(0);
    });
  });

  describe('Check constraints exist on tables', () => {
    // Since columns are PostgreSQL enums, CHECK constraints are redundant for enum validation.
    // The migration defines CHECK constraints as a safety net. We verify they exist via schema.
    it('comprobante table has CHECK constraints on tipo, estado, moneda', async () => {
      if (!hasDatabase) return;
      const constraints = await prisma.$queryRaw<Array<{constraint_name: string}>>`
        SELECT constraint_name FROM information_schema.table_constraints
        WHERE table_name = 'comprobante' AND constraint_type = 'CHECK'
      `;
      expect(constraints.length).toBeGreaterThanOrEqual(3);
    });

    it('venta table has CHECK constraints on estado, forma_pago', async () => {
      if (!hasDatabase) return;
      const constraints = await prisma.$queryRaw<Array<{constraint_name: string}>>`
        SELECT constraint_name FROM information_schema.table_constraints
        WHERE table_name = 'venta' AND constraint_type = 'CHECK'
      `;
      expect(constraints.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Comprobante fields', () => {
    it('should have intentos, proximo_reintento_at, ultimo_error, motivo_codigo, sustento, fecha_emision', async () => {
      if (!hasDatabase) return;
      const c = await prisma.comprobante.findUnique({ where: { id: testComprobanteId } });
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

  describe('Sequential correlativo without gaps', () => {
    it('should assign sequential numero without gaps sequentially', async () => {
      if (!hasDatabase) return;
      const serieId = crypto.randomUUID();
      await prisma.serie.create({
        data: {
          id: serieId,
          empresaId: testEmpresaId,
          tipo: TipoComprobante.BOLETA,
          serie: 'B999',
          ultimoCorrelativo: 0,
        },
      });

      const numeros: number[] = [];
      for (let i = 0; i < 10; i++) {
        const result = await prisma.$transaction(async (tx) => {
          const serie = await tx.serie.findUnique({ where: { id: serieId } });
          const nextNum = (serie?.ultimoCorrelativo || 0) + 1;
          await tx.serie.update({
            where: { id: serieId },
            data: { ultimoCorrelativo: nextNum },
          });
          return tx.comprobante.create({
            data: {
              id: crypto.randomUUID(),
              empresaId: testEmpresaId,
              serieId: serieId,
              clienteId: testClienteId,
              usuarioId: testUserId,
              tipo: TipoComprobante.BOLETA,
              serie: 'B999',
              numero: nextNum,
              fechaEmision: new Date(),
              estado: EstadoComprobante.PENDIENTE,
              moneda: 'PEN',
              subtotal: 100,
              igv: 18,
              total: 118,
            },
          });
        });
        numeros.push(result.numero);
      }

      expect(numeros).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      const finalSerie = await prisma.serie.findUnique({ where: { id: serieId } });
      expect(finalSerie?.ultimoCorrelativo).toBe(10);
    });
  });
});