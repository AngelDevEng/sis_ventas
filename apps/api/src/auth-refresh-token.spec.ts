/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Test, TestingModule } from '@nestjs/testing';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { AuthService } from './modules/auth/auth.service';
import { PrismaService } from './database/prisma.service';
import { Rol } from '@prisma/client';

// Mock PrismaService
const mockPrisma = {
  usuario: {
    findUnique: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
  },
  refreshToken: {
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
};

describe('AuthService - Refresh Token', () => {
  let service: AuthService;
  let prisma: typeof mockPrisma;

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma = mockPrisma;

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [
            () => ({
              JWT_SECRET: 'test-secret-at-least-32-characters-long',
              AUTH_MAX_FAILED_ATTEMPTS: 5,
              AUTH_LOCKOUT_DURATION_MINUTES: 15,
              AUTH_ACCESS_TOKEN_TTL_MINUTES: 15,
              AUTH_REFRESH_TOKEN_TTL_DAYS: 7,
              AUTH_THROTTLE_TTL_SECONDS: 60,
              AUTH_THROTTLE_LIMIT: 10,
            }),
          ],
        }),
        JwtModule.register({
          secret: 'test-secret-at-least-32-characters-long',
          signOptions: { algorithm: 'HS256' },
        }),
      ],
      providers: [AuthService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  const mockUser = {
    id: 'user-1',
    email: 'test@example.com',
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test',
    nombre: 'Test User',
    rol: Rol.CAJERO,
    activo: true,
    mustChangePassword: false,
    empresaId: 'empresa-1',
    failedLoginAttempts: 0,
    lockedUntil: null,
    ultimoAcceso: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: 'seed',
  };

  describe('refresh token rotation', () => {
    it('should rotate refresh token normally', async () => {
      const refreshToken = randomUUID();
      const hashedToken = await argon2.hash(refreshToken);
      const familyId = randomUUID();

      const storedToken = {
        id: 'token-1',
        usuarioId: mockUser.id,
        tokenHash: hashedToken,
        familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
        replacedById: null,
        createdAt: new Date(),
        usuario: mockUser,
      };

      prisma.refreshToken.findFirst.mockResolvedValue(storedToken);
      prisma.refreshToken.update.mockResolvedValue({});
      prisma.usuario.findUnique.mockResolvedValue(mockUser);
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await service.refresh({ refreshToken });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result).toHaveProperty('expiresIn');
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: storedToken.id },
        data: { revokedAt: expect.anything() },
      });
      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            familyId,
            replacedById: storedToken.id,
          }),
        }),
      );
    });

    it('should throw when refresh token is expired', async () => {
      const refreshToken = randomUUID();
      const hashedToken = await argon2.hash(refreshToken);
      const familyId = randomUUID();

      const storedToken = {
        id: 'token-1',
        usuarioId: mockUser.id,
        tokenHash: hashedToken,
        familyId,
        expiresAt: new Date(Date.now() - 1000),
        revokedAt: null,
        replacedById: null,
        createdAt: new Date(),
        usuario: mockUser,
      };

      prisma.refreshToken.findFirst.mockResolvedValue(storedToken);

      await expect(service.refresh({ refreshToken })).rejects.toMatchObject({
        response: {
          code: 'REFRESH_TOKEN_EXPIRED',
          message: 'Refresh token expirado',
        },
        status: 401,
      });
    });

    it('should throw when refresh token is revoked', async () => {
      const refreshToken = randomUUID();
      const hashedToken = await argon2.hash(refreshToken);
      const familyId = randomUUID();

      const storedToken = {
        id: 'token-1',
        usuarioId: mockUser.id,
        tokenHash: hashedToken,
        familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: new Date(),
        replacedById: null,
        createdAt: new Date(),
        usuario: mockUser,
      };

      prisma.refreshToken.findFirst.mockResolvedValue(storedToken);

      await expect(service.refresh({ refreshToken })).rejects.toMatchObject({
        response: {
          code: 'REFRESH_TOKEN_REUSED',
          message: 'Refresh token ya utilizado. Sesión revocada por seguridad.',
        },
        status: 401,
      });
    });

    it('should revoke entire family when reused token detected', async () => {
      const refreshToken = randomUUID();
      const hashedToken = await argon2.hash(refreshToken);
      const familyId = randomUUID();

      const storedToken1 = {
        id: 'token-1',
        usuarioId: mockUser.id,
        tokenHash: hashedToken,
        familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
        replacedById: null,
        createdAt: new Date(),
        usuario: mockUser,
      };

      const storedToken2 = {
        ...storedToken1,
        id: 'token-2',
        revokedAt: new Date(),
        replacedById: 'token-1',
      };

      prisma.refreshToken.findFirst
        .mockResolvedValueOnce(storedToken1)
        .mockResolvedValueOnce(storedToken2);

      prisma.refreshToken.update.mockResolvedValue({});
      prisma.usuario.findUnique.mockResolvedValue(mockUser);
      prisma.refreshToken.create.mockResolvedValue({});
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await service.refresh({ refreshToken });

      await expect(service.refresh({ refreshToken })).rejects.toMatchObject({
        response: {
          code: 'REFRESH_TOKEN_REUSED',
          message: 'Refresh token ya utilizado. Sesión revocada por seguridad.',
        },
        status: 401,
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId, revokedAt: null },
        data: { revokedAt: expect.anything() },
      });
    });
  });
});
