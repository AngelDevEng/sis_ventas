import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import * as path from 'path';
import * as argon2 from 'argon2';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersModule } from './modules/users/users.module';
import { UsersController } from './modules/users/users.controller';
import { CreateUserDto, UpdateUserDto } from './modules/users/dto/user.dto';
import { Rol } from '@prisma/client';

const prisma = new PrismaClient();

const hasDatabase =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('localhost:5432/db');

describe('Users CRUD - Role-based access (requires PostgreSQL)', () => {
  const testEmpresaId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const testAdminId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const testCajeroId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const testContadorId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  let adminPasswordHash: string;
  let cajeroPasswordHash: string;
  let contadorPasswordHash: string;

  let app: TestingModule;
  let usersController: UsersController;

  beforeAll(async () => {
    adminPasswordHash = await argon2.hash('AdminPass123!');
    cajeroPasswordHash = await argon2.hash('CajeroPass123!');
    contadorPasswordHash = await argon2.hash('ContadorPass123!');

    if (!hasDatabase) {
      console.log(
        '⏭️  Skipping users CRUD integration tests: no real PostgreSQL',
      );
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

    app = await Test.createTestingModule({
      imports: [UsersModule],
    }).compile();

    usersController = app.get(UsersController);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  beforeEach(async () => {
    if (!hasDatabase) return;
    await prisma.usuario.deleteMany({ where: { empresaId: testEmpresaId } });
    await prisma.empresa.deleteMany({ where: { id: testEmpresaId } });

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
          nombre: 'Admin',
          rol: 'ADMIN',
          mustChangePassword: false,
        },
        {
          id: testCajeroId,
          empresaId: testEmpresaId,
          email: 'cajero@test.com',
          passwordHash: cajeroPasswordHash,
          nombre: 'Cajero',
          rol: 'CAJERO',
          mustChangePassword: false,
        },
        {
          id: testContadorId,
          empresaId: testEmpresaId,
          email: 'contador@test.com',
          passwordHash: contadorPasswordHash,
          nombre: 'Contador',
          rol: 'CONTADOR',
          mustChangePassword: false,
        },
      ],
    });
  });

  const mockRequest = (userId: string, rol: Rol) => ({
    user: { sub: userId, empresaId: testEmpresaId, rol },
  });

  describe('ADMIN access', () => {
    it('should allow create user', async () => {
      if (!hasDatabase) return;
      const dto: CreateUserDto = {
        email: 'nuevo@test.com',
        nombre: 'Nuevo',
        rol: 'CAJERO',
        activo: true,
      };
      const result = await usersController.create(
        dto,
        mockRequest(testAdminId, 'ADMIN'),
      );
      expect(result).toHaveProperty('user');
      expect(result).toHaveProperty('temporaryPassword');
      expect(result.user.rol).toBe('CAJERO');
      expect(result.user.mustChangePassword).toBe(true);
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('should allow list users with pagination', async () => {
      if (!hasDatabase) return;
      const result = await usersController.findAll(
        mockRequest(testAdminId, 'ADMIN'),
        1,
        10,
      );
      expect(result.data.length).toBeGreaterThanOrEqual(3);
      expect(result.data[0]).not.toHaveProperty('passwordHash');
      expect(result.data[0]).not.toHaveProperty('failedLoginAttempts');
      expect(result.data[0]).not.toHaveProperty('lockedUntil');
    });

    it('should allow find one user', async () => {
      if (!hasDatabase) return;
      const result = await usersController.findOne(
        mockRequest(testAdminId, 'ADMIN'),
        testCajeroId,
      );
      expect(result.id).toBe(testCajeroId);
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('should allow update user (nombre, rol, activo)', async () => {
      if (!hasDatabase) return;
      const dto: UpdateUserDto = {
        nombre: 'Actualizado',
        rol: 'CONTADOR',
        activo: true,
      };
      const result = await usersController.update(
        mockRequest(testAdminId, 'ADMIN'),
        testCajeroId,
        dto,
      );
      expect(result.nombre).toBe('Actualizado');
      expect(result.rol).toBe('CONTADOR');
    });

    it('should allow deactivate user', async () => {
      if (!hasDatabase) return;
      const newUserId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
      await prisma.usuario.create({
        data: {
          id: newUserId,
          empresaId: testEmpresaId,
          email: 'todelete@test.com',
          passwordHash: 'hash',
          nombre: 'To Delete',
          rol: 'CAJERO',
        },
      });
      const result = await usersController.deactivate(
        mockRequest(testAdminId, 'ADMIN'),
        newUserId,
      );
      expect(result.message).toBe('Usuario desactivado correctamente');
      const user = await prisma.usuario.findUnique({
        where: { id: newUserId },
      });
      expect(user!.activo).toBe(false);
    });

    it('should NOT allow admin to deactivate themselves', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.deactivate(
          mockRequest(testAdminId, 'ADMIN'),
          testAdminId,
        ),
      ).rejects.toThrow('No puede desactivar su propia cuenta');
    });

    it('should NOT allow removing last ADMIN role', async () => {
      if (!hasDatabase) return;
      const dto: UpdateUserDto = { rol: 'CAJERO' };
      await expect(
        usersController.update(
          mockRequest(testAdminId, 'ADMIN'),
          testAdminId,
          dto,
        ),
      ).rejects.toThrow(
        'No puede quitar el rol ADMIN al último administrador activo',
      );
    });
  });

  describe('CAJERO access', () => {
    it('should DENY create user (403)', async () => {
      if (!hasDatabase) return;
      const dto: CreateUserDto = {
        email: 'nuevo@test.com',
        nombre: 'Nuevo',
        rol: 'CAJERO',
      };
      await expect(
        usersController.create(dto, mockRequest(testCajeroId, 'CAJERO')),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY list users (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.findAll(mockRequest(testCajeroId, 'CAJERO'), 1, 10),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY find one user (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.findOne(
          mockRequest(testCajeroId, 'CAJERO'),
          testAdminId,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY update user (403)', async () => {
      if (!hasDatabase) return;
      const dto: UpdateUserDto = { nombre: 'Hack' };
      await expect(
        usersController.update(
          mockRequest(testCajeroId, 'CAJERO'),
          testAdminId,
          dto,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY deactivate user (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.deactivate(
          mockRequest(testCajeroId, 'CAJERO'),
          testAdminId,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });
  });

  describe('CONTADOR access', () => {
    it('should DENY create user (403)', async () => {
      if (!hasDatabase) return;
      const dto: CreateUserDto = {
        email: 'nuevo@test.com',
        nombre: 'Nuevo',
        rol: 'CAJERO',
      };
      await expect(
        usersController.create(dto, mockRequest(testContadorId, 'CONTADOR')),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY list users (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.findAll(mockRequest(testContadorId, 'CONTADOR'), 1, 10),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY find one user (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.findOne(
          mockRequest(testContadorId, 'CONTADOR'),
          testAdminId,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY update user (403)', async () => {
      if (!hasDatabase) return;
      const dto: UpdateUserDto = { nombre: 'Hack' };
      await expect(
        usersController.update(
          mockRequest(testContadorId, 'CONTADOR'),
          testAdminId,
          dto,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });

    it('should DENY deactivate user (403)', async () => {
      if (!hasDatabase) return;
      await expect(
        usersController.deactivate(
          mockRequest(testContadorId, 'CONTADOR'),
          testAdminId,
        ),
      ).rejects.toThrow('Se requiere uno de los siguientes roles: ADMIN');
    });
  });
});
