import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthModule } from './modules/auth/auth.module';
import { AuthService } from './modules/auth/auth.service';
import { UsersModule } from './modules/users/users.module';
import { DatabaseModule } from './database/database.module';
import { Rol } from '@prisma/client';

let prisma: PrismaClient;
let hasDatabase: boolean;

describe('mustChangePassword flag (requires PostgreSQL)', () => {
  const testEmpresaId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const testUserId = '11111111-1111-1111-1111-111111111111';
  let userPasswordHash: string;

  let app: TestingModule;
  let authService: AuthService;

  beforeAll(async () => {
    hasDatabase =
      !!process.env.DATABASE_URL &&
      !process.env.DATABASE_URL.includes('localhost:5432/db');
      
    if (!hasDatabase) {
      console.log('⏭️  Skipping mustChangePassword integration tests: no real PostgreSQL');
      return;
    }
    userPasswordHash = await argon2.hash('TempPass123!');
    
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    prisma = new PrismaClient({ adapter });

    app = await Test.createTestingModule({
      imports: [AuthModule, UsersModule, DatabaseModule],
    }).compile();

    authService = app.get(AuthService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    await app.close();
  });

  beforeEach(async () => {
    if (!hasDatabase) return;
    await prisma.usuario.deleteMany({ where: { empresaId: testEmpresaId } });
    await prisma.empresa.deleteMany({ where: { id: testEmpresaId } });

    await prisma.empresa.create({
      data: { id: testEmpresaId, ruc: '20000000001', razonSocial: 'Test SAC', fiscalMode: 'MOCK' },
    });
  });

  it('should allow login with mustChangePassword=true', async () => {
    if (!hasDatabase) return;
    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'user@test.com',
        passwordHash: userPasswordHash,
        nombre: 'Test User',
        rol: 'CAJERO',
        mustChangePassword: true,
      },
    });

    const tokens = await authService.login({ email: 'user@test.com', password: 'TempPass123!' });
    expect(tokens).toHaveProperty('accessToken');
    expect(tokens).toHaveProperty('refreshToken');
  });

  it('should BLOCK logout when mustChangePassword=true', async () => {
    if (!hasDatabase) return;
    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'user@test.com',
        passwordHash: userPasswordHash,
        nombre: 'Test User',
        rol: 'CAJERO',
        mustChangePassword: true,
      },
    });

    const tokens = await authService.login({ email: 'user@test.com', password: 'TempPass123!' });
    
    await expect(
      authService.logout(testUserId, tokens.refreshToken)
    ).rejects.toThrow('Debe cambiar su contraseña antes de continuar');
  });

  it('should BLOCK logout-all when mustChangePassword=true', async () => {
    if (!hasDatabase) return;
    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'user@test.com',
        passwordHash: userPasswordHash,
        nombre: 'Test User',
        rol: 'CAJERO',
        mustChangePassword: true,
      },
    });

    await authService.login({ email: 'user@test.com', password: 'TempPass123!' });
    
    await expect(
      authService.logoutAll(testUserId)
    ).rejects.toThrow('Debe cambiar su contraseña antes de continuar');
  });

  it('should ALLOW change-password when mustChangePassword=true', async () => {
    if (!hasDatabase) return;
    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'user@test.com',
        passwordHash: userPasswordHash,
        nombre: 'Test User',
        rol: 'CAJERO',
        mustChangePassword: true,
      },
    });

    await authService.changePassword(testUserId, {
      currentPassword: 'TempPass123!',
      newPassword: 'NewPass123!',
    });

    const user = await prisma.usuario.findUnique({ where: { id: testUserId } });
    expect(user!.mustChangePassword).toBe(false);
  });

  it('should ALLOW all endpoints after password change', async () => {
    if (!hasDatabase) return;
    await prisma.usuario.create({
      data: {
        id: testUserId,
        empresaId: testEmpresaId,
        email: 'user@test.com',
        passwordHash: userPasswordHash,
        nombre: 'Test User',
        rol: 'CAJERO',
        mustChangePassword: true,
      },
    });

    await authService.changePassword(testUserId, {
      currentPassword: 'TempPass123!',
      newPassword: 'NewPass123!',
    });

    const tokens = await authService.login({ email: 'user@test.com', password: 'NewPass123!' });
    expect(tokens).toHaveProperty('accessToken');
    
    await authService.logout(testUserId, tokens.refreshToken);
    expect(true).toBe(true);
  });

  it('should work for ADMIN, CAJERO, CONTADOR roles', async () => {
    if (!hasDatabase) return;
    for (const rol of [Rol.ADMIN, Rol.CAJERO, Rol.CONTADOR] as Rol[]) {
      const userId = `user-${rol}`;
      await prisma.usuario.create({
        data: {
          id: userId,
          empresaId: testEmpresaId,
          email: `${rol.toLowerCase()}@test.com`,
          passwordHash: userPasswordHash,
          nombre: `${rol} User`,
          rol,
          mustChangePassword: true,
        },
      });

      await authService.changePassword(userId, {
        currentPassword: 'TempPass123!',
        newPassword: 'NewPass123!',
      });

      const user = await prisma.usuario.findUnique({ where: { id: userId } });
      expect(user!.mustChangePassword).toBe(false);
    }
  });
});