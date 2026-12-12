import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateUserDto,
  UpdateUserDto,
  UserResponseDto,
  PaginatedUsersDto,
} from './dto/user.dto';
import { Rol, Usuario } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';

function generateSecurePassword(length = 16): string {
  const charset =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  const bytes = randomBytes(length);
  for (let i = 0; i < length; i++) {
    const byte = bytes[i];
    if (byte !== undefined) {
      password += charset[byte % charset.length];
    }
  }
  return password;
}

function toUserResponse(user: Usuario): UserResponseDto {
  return {
    id: user.id,
    email: user.email,
    nombre: user.nombre,
    rol: user.rol,
    activo: user.activo,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    empresaId: string,
    dto: CreateUserDto,
    createdBy: string,
  ): Promise<{ user: UserResponseDto; temporaryPassword: string }> {
    const existing = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'El email ya está registrado',
      });
    }

    const temporaryPassword = generateSecurePassword();
    const passwordHash = await argon2.hash(temporaryPassword);

    const user = await this.prisma.usuario.create({
      data: {
        empresaId,
        email: dto.email,
        passwordHash,
        nombre: dto.nombre,
        rol: dto.rol,
        activo: dto.activo ?? true,
        mustChangePassword: true,
        createdBy,
      },
    });

    return { user: toUserResponse(user), temporaryPassword };
  }

  async findAll(
    empresaId: string,
    page = 1,
    limit = 20,
    search?: string,
  ): Promise<PaginatedUsersDto> {
    const where: {
      empresaId: string;
      OR?: Array<{
        email?: { contains: string; mode: 'insensitive' };
        nombre?: { contains: string; mode: 'insensitive' };
      }>;
    } = {
      empresaId,
    };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { nombre: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.usuario.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.usuario.count({ where }),
    ]);

    return {
      data: data.map(toUserResponse),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(empresaId: string, id: string): Promise<UserResponseDto> {
    const user = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    return toUserResponse(user);
  }

  async update(
    empresaId: string,
    id: string,
    dto: UpdateUserDto,
    updatedBy: string,
    currentUserId: string,
  ): Promise<UserResponseDto> {
    const user = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    // Un ADMIN no puede desactivarse a sí mismo
    if (id === currentUserId && dto.activo === false) {
      throw new ForbiddenException({
        code: 'CANNOT_DEACTIVATE_SELF',
        message: 'No puede desactivar su propia cuenta',
      });
    }

    // Un ADMIN no puede quitarse el rol si es el último ADMIN activo
    if (id === currentUserId && dto.rol && dto.rol !== Rol.ADMIN) {
      const adminCount = await this.prisma.usuario.count({
        where: { empresaId, rol: Rol.ADMIN, activo: true },
      });
      if (adminCount <= 1) {
        throw new ForbiddenException({
          code: 'LAST_ADMIN',
          message:
            'No puede quitar el rol ADMIN al último administrador activo',
        });
      }
    }

    const updated = await this.prisma.usuario.update({
      where: { id },
      data: {
        ...dto,
        updatedBy,
      },
    });

    return toUserResponse(updated);
  }

  async deactivate(
    empresaId: string,
    id: string,
    updatedBy: string,
    currentUserId: string,
  ): Promise<void> {
    const user = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    if (id === currentUserId) {
      throw new ForbiddenException({
        code: 'CANNOT_DEACTIVATE_SELF',
        message: 'No puede desactivar su propia cuenta',
      });
    }

    // Si es ADMIN, verificar que no sea el último
    if (user.rol === Rol.ADMIN) {
      const adminCount = await this.prisma.usuario.count({
        where: { empresaId, rol: Rol.ADMIN, activo: true },
      });
      if (adminCount <= 1) {
        throw new ForbiddenException({
          code: 'LAST_ADMIN',
          message: 'No puede desactivar al último administrador activo',
        });
      }
    }

    await this.prisma.usuario.update({
      where: { id },
      data: { activo: false, updatedBy },
    });
  }
}
