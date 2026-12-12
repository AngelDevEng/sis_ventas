import {
  Injectable,
  UnauthorizedException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Rol } from '@prisma/client';
import { JwtPayload, TokenPair } from './auth.types';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  private readonly maxFailedAttempts: number;
  private readonly lockoutDurationMinutes: number;
  private readonly accessTokenTtlMinutes: number;
  private readonly refreshTokenTtlDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {
    this.maxFailedAttempts =
      this.config.get<number>('AUTH_MAX_FAILED_ATTEMPTS') || 5;
    this.lockoutDurationMinutes =
      this.config.get<number>('AUTH_LOCKOUT_DURATION_MINUTES') || 15;
    this.accessTokenTtlMinutes =
      this.config.get<number>('AUTH_ACCESS_TOKEN_TTL_MINUTES') || 15;
    this.refreshTokenTtlDays =
      this.config.get<number>('AUTH_REFRESH_TOKEN_TTL_DAYS') || 7;
  }

  async login(dto: LoginDto): Promise<TokenPair> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
      include: { empresa: true },
    });

    if (!usuario) {
      await this.recordFailedAttempt(null);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas',
      });
    }

    if (!usuario.activo) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE',
        message: 'Usuario inactivo',
      });
    }

    if (usuario.lockedUntil && usuario.lockedUntil > new Date()) {
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: `Cuenta bloqueada temporalmente. Intente nuevamente en ${Math.ceil((usuario.lockedUntil.getTime() - Date.now()) / 60000)} minutos.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const isValid = await argon2.verify(usuario.passwordHash, dto.password);

    if (!isValid) {
      await this.recordFailedAttempt(usuario.id);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas',
      });
    }

    await this.resetFailedAttempts(usuario.id);

    const tokens = await this.generateTokens(usuario);
    await this.storeRefreshToken(usuario.id, tokens.refreshToken);

    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: { ultimoAcceso: new Date() },
    });

    return tokens;
  }

  async refresh(dto: RefreshTokenDto): Promise<TokenPair> {
    const hashedToken = await argon2.hash(dto.refreshToken);

    const storedToken = await this.prisma.refreshToken.findFirst({
      where: { tokenHash: hashedToken },
      include: { usuario: true },
    });

    if (!storedToken) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token inválido',
      });
    }

    if (storedToken.revokedAt) {
      await this.revokeFamily(storedToken.familyId);
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Refresh token ya utilizado. Sesión revocada por seguridad.',
      });
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token expirado',
      });
    }

    if (!storedToken.usuario.activo) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE',
        message: 'Usuario inactivo',
      });
    }

    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.generateTokens(storedToken.usuario);
    await this.storeRefreshToken(
      storedToken.usuario.id,
      tokens.refreshToken,
      storedToken.familyId,
      storedToken.id,
    );

    return tokens;
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    const hashedToken = await argon2.hash(refreshToken);

    await this.prisma.refreshToken.updateMany({
      where: {
        usuarioId: userId,
        tokenHash: hashedToken,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        usuarioId: userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: userId },
    });

    if (!usuario) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    const isValid = await argon2.verify(
      usuario.passwordHash,
      dto.currentPassword,
    );

    if (!isValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Contraseña actual incorrecta',
      });
    }

    const newHash = await argon2.hash(dto.newPassword);

    await this.prisma.usuario.update({
      where: { id: userId },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });

    await this.logoutAll(userId);
  }

  async validateUser(userId: string): Promise<JwtPayload | null> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: userId },
      include: { empresa: true },
    });

    if (!usuario || !usuario.activo) {
      return null;
    }

    return {
      sub: usuario.id,
      email: usuario.email,
      empresaId: usuario.empresaId,
      rol: usuario.rol,
      mustChangePassword: usuario.mustChangePassword,
    };
  }

  private async generateTokens(usuario: {
    id: string;
    email: string;
    empresaId: string;
    rol: Rol;
    mustChangePassword: boolean;
  }): Promise<TokenPair> {
    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      empresaId: usuario.empresaId,
      rol: usuario.rol,
      mustChangePassword: usuario.mustChangePassword,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: `${this.accessTokenTtlMinutes}m`,
    });

    const refreshToken = randomUUID();

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessTokenTtlMinutes * 60,
    };
  }

  private async storeRefreshToken(
    usuarioId: string,
    refreshToken: string,
    familyId?: string,
    replacedById?: string,
  ): Promise<void> {
    const tokenHash = await argon2.hash(refreshToken);
    const expiresAt = new Date(
      Date.now() + this.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );

    await this.prisma.refreshToken.create({
      data: {
        usuarioId,
        tokenHash,
        familyId: familyId || randomUUID(),
        expiresAt,
        replacedById,
      },
    });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async recordFailedAttempt(usuarioId: string | null): Promise<void> {
    if (!usuarioId) return;

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario) return;

    const newAttempts = usuario.failedLoginAttempts + 1;
    const updateData: { failedLoginAttempts: number; lockedUntil?: Date } = {
      failedLoginAttempts: newAttempts,
    };

    if (newAttempts >= this.maxFailedAttempts) {
      updateData.lockedUntil = new Date(
        Date.now() + this.lockoutDurationMinutes * 60 * 1000,
      );
    }

    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: updateData,
    });
  }

  private async resetFailedAttempts(usuarioId: string): Promise<void> {
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  async createInitialAdmin(
    empresaId: string,
    email: string,
    password: string,
    nombre: string,
  ): Promise<void> {
    const existing = await this.prisma.usuario.findUnique({ where: { email } });
    if (existing) return;

    const passwordHash = await argon2.hash(password);

    await this.prisma.usuario.create({
      data: {
        empresaId,
        email,
        passwordHash,
        nombre,
        rol: 'ADMIN',
        mustChangePassword: true,
        createdBy: 'system',
      },
    });
  }
}
