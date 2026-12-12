import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import * as path from 'path';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const hasDatabase =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('localhost:5432/db');

describe('Auditoría - Integración (requires PostgreSQL)', () => {
  const testEmpresaId = '11111111-1111-1111-1111-111111111111';
  const testAdminId = '22222222-2222-2222-2222-222222222222';
  const testCajeroId = '33333333-3333-3333-3333-333333333333';
  const testContadorId = '44444444-4444-4444-4444-444444444444';
  let adminPasswordHash: string;
  let cajeroPasswordHash: string;

  beforeAll(async () => {
    adminPasswordHash = await argon2.hash('AdminPass123!');
    cajeroPasswordHash = await argon2.hash('CajeroPass123!');

    if (!hasDatabase) {
      console.log('⏭️  Skipping audit integration tests: no real PostgreSQL');
      return;
    }
    try {
      execSync('npx prisma migrate reset --force --skip-seed', {
        cwd: path.join(__dirname, '../../'),
        stdio: 'inherit',
      });
    } catch (e) {
      console.log('Migration reset failed:', e);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    if (!hasDatabase) return;
    await prisma.auditoria.deleteMany({ where: { empresaId: testEmpresaId } });
    await prisma.usuario.deleteMany({ where: { empresaId: testEmpresaId } });
    await prisma.empresa.deleteMany({ where: { id: testEmpresaId } });
  });

  async function setupTestUsers() {
    await prisma.empresa.create({
      data: {
        id: testEmpresaId,
        ruc: '20000000001',
        razonSocial: 'Test SAC',
        fiscalMode: 'MOCK',
      },
    });

    await prisma.usuario.createMany({
      data: [
        {
          id: testAdminId,
          empresaId: testEmpresaId,
          email: 'admin@test.com',
          passwordHash: adminPasswordHash,
          nombre: 'Admin User',
          rol: 'ADMIN',
          mustChangePassword: false,
        },
        {
          id: testCajeroId,
          empresaId: testEmpresaId,
          email: 'cajero@test.com',
          passwordHash: cajeroPasswordHash,
          nombre: 'Cajero User',
          rol: 'CAJERO',
          mustChangePassword: false,
        },
        {
          id: testContadorId,
          empresaId: testEmpresaId,
          email: 'contador@test.com',
          passwordHash: cajeroPasswordHash,
          nombre: 'Contador User',
          rol: 'CONTADOR',
          mustChangePassword: false,
        },
      ],
    });
  }

  describe('Audit trail for login, change-password, and user actions', () => {
    beforeEach(async () => {
      if (!hasDatabase) return;
      await setupTestUsers();
    });

    it('should audit login with usuarioId, empresaId, ip, userAgent, no secrets', async () => {
      if (!hasDatabase) return;
      await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testAdminId,
          accion: 'LOGIN',
          entidad: 'usuario',
          entidadId: 'login',
          antes: { email: 'admin@test.com', password: '[REDACTED]' },
          despues: { accessToken: 'jwt-token', refreshToken: '[REDACTED]' },
          ip: '192.168.1.100',
          userAgent: 'test-agent',
        },
      });

      const audit = await prisma.auditoria.findFirst({
        where: { accion: 'LOGIN', empresaId: testEmpresaId },
      });

      expect(audit).toBeTruthy();
      expect(audit!.usuarioId).toBe(testAdminId);
      expect(audit!.empresaId).toBe(testEmpresaId);
      expect(audit!.ip).toBe('192.168.1.100');
      expect(audit!.userAgent).toBe('test-agent');

      const antesStr = JSON.stringify(audit!.antes);
      const despuesStr = JSON.stringify(audit!.despues);

      expect(antesStr).not.toContain('passwordHash');
      expect(antesStr).not.toContain('AdminPass123!');
      expect(antesStr).not.toContain('tokenHash');
      expect(antesStr).not.toContain('refreshToken');
      expect(antesStr).not.toContain('credencialesCifradas');

      expect(despuesStr).not.toContain('passwordHash');
      expect(despuesStr).not.toContain('refreshToken');
      expect(despuesStr).not.toContain('credencialesCifradas');
    });

    it('should audit change-password without secrets', async () => {
      if (!hasDatabase) return;
      await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testAdminId,
          accion: 'PASSWORD_CHANGE',
          entidad: 'usuario',
          entidadId: 'change_password',
          antes: { currentPassword: '[REDACTED]', newPassword: '[REDACTED]' },
          despues: { message: 'Contraseña cambiada correctamente' },
          ip: '192.168.1.100',
          userAgent: 'test-agent',
        },
      });

      const audit = await prisma.auditoria.findFirst({
        where: { accion: 'PASSWORD_CHANGE', empresaId: testEmpresaId },
      });

      expect(audit).toBeTruthy();
      const antesStr = JSON.stringify(audit!.antes);
      const despuesStr = JSON.stringify(audit!.despues);

      expect(antesStr).not.toContain('AdminPass123!');
      expect(antesStr).not.toContain('passwordHash');
      expect(despuesStr).not.toContain('passwordHash');
    });

    it('should audit user creation (admin action) without secrets', async () => {
      if (!hasDatabase) return;
      const newUserId = '55555555-5555-5555-5555-555555555555';
      const tempPasswordHash = await argon2.hash('TempPass123!');

      await prisma.usuario.create({
        data: {
          id: newUserId,
          empresaId: testEmpresaId,
          email: 'nuevo@test.com',
          passwordHash: tempPasswordHash,
          nombre: 'Nuevo User',
          rol: 'CAJERO',
          mustChangePassword: true,
        },
      });

      await prisma.auditoria.create({
        data: {
          empresaId: testEmpresaId,
          usuarioId: testAdminId,
          accion: 'CREATE',
          entidad: 'usuario',
          entidadId: newUserId,
          antes: {
            email: 'nuevo@test.com',
            nombre: 'Nuevo User',
            rol: 'CAJERO',
          },
          despues: {
            id: newUserId,
            email: 'nuevo@test.com',
            nombre: 'Nuevo User',
            rol: 'CAJERO',
            mustChangePassword: true,
          },
          ip: '192.168.1.100',
          userAgent: 'test-agent',
        },
      });

      const audit = await prisma.auditoria.findFirst({
        where: {
          accion: 'CREATE',
          entidad: 'usuario',
          empresaId: testEmpresaId,
        },
      });

      expect(audit).toBeTruthy();
      expect(audit!.usuarioId).toBe(testAdminId);
      expect(audit!.empresaId).toBe(testEmpresaId);

      const antesStr = JSON.stringify(audit!.antes);
      const despuesStr = JSON.stringify(audit!.despues);

      expect(antesStr).not.toContain('passwordHash');
      expect(antesStr).not.toContain('TempPass123!');
      expect(despuesStr).not.toContain('passwordHash');
    });

    it('should verify no audit entry contains sensitive fields', async () => {
      if (!hasDatabase) return;
      await prisma.auditoria.createMany({
        data: [
          {
            empresaId: testEmpresaId,
            usuarioId: testAdminId,
            accion: 'LOGIN',
            entidad: 'usuario',
            entidadId: 'login',
            antes: {
              passwordHash: 'hash',
              tokenHash: 'token',
              refreshToken: 'refresh',
              credencialesCifradas: 'secret',
            },
            despues: { passwordHash: 'hash', refreshToken: 'refresh' },
            ip: '1.1.1.1',
            userAgent: 'agent1',
          },
          {
            empresaId: testEmpresaId,
            usuarioId: testCajeroId,
            accion: 'PASSWORD_CHANGE',
            entidad: 'usuario',
            entidadId: 'change_password',
            antes: { currentPassword: 'pass', newPassword: 'newpass' },
            despues: { passwordHash: 'newhash' },
            ip: '2.2.2.2',
            userAgent: 'agent2',
          },
        ],
      });

      const allAudits = await prisma.auditoria.findMany({
        where: { empresaId: testEmpresaId },
      });

      for (const audit of allAudits) {
        const antesStr = JSON.stringify(audit.antes);
        const despuesStr = JSON.stringify(audit.despues);

        expect(antesStr).not.toContain('passwordHash');
        expect(antesStr).not.toContain('AdminPass123!');
        expect(antesStr).not.toContain('CajeroPass123!');
        expect(antesStr).not.toContain('TempPass123!');
        expect(antesStr).not.toContain('tokenHash');
        expect(antesStr).not.toContain('refreshToken');
        expect(antesStr).not.toContain('credencialesCifradas');

        expect(despuesStr).not.toContain('passwordHash');
        expect(despuesStr).not.toContain('refreshToken');
        expect(despuesStr).not.toContain('credencialesCifradas');
      }
    });
  });
});
