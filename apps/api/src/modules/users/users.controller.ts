import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { UsersService } from './users.service';
import {
  CreateUserDto,
  UpdateUserDto,
  PaginatedUsersDto,
  UserResponseDto,
} from './dto/user.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuditAction } from '../../common/decorators/audit-action.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ChangePasswordOnly } from '../../common/decorators/change-password-only.decorator';
import { Rol } from '@prisma/client';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@Roles(Rol.ADMIN)
@UseGuards(JwtAuthGuard)
@ChangePasswordOnly()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @AuditAction('CREATE:usuario:create')
  @ApiOperation({ summary: 'Crear usuario (solo ADMIN)' })
  async create(
    @Body() dto: CreateUserDto,
    @Request() req: { user: { sub: string; empresaId: string } },
  ) {
    return this.usersService.create(req.user.empresaId, dto, req.user.sub);
  }

  @Get()
  @AuditAction('LIST:usuario:list')
  @ApiOperation({ summary: 'Listar usuarios paginado (solo ADMIN)' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({ name: 'search', required: false, type: String })
  async findAll(
    @Request() req: { user: { empresaId: string } },
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('search') search?: string,
  ): Promise<PaginatedUsersDto> {
    return this.usersService.findAll(
      req.user.empresaId,
      Number(page),
      Number(limit),
      search,
    );
  }

  @Get(':id')
  @AuditAction('READ:usuario:read')
  @ApiOperation({ summary: 'Obtener usuario por ID (solo ADMIN)' })
  async findOne(
    @Request() req: { user: { empresaId: string } },
    @Param('id') id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.findOne(req.user.empresaId, id);
  }

  @Patch(':id')
  @AuditAction('UPDATE:usuario:update')
  @ApiOperation({ summary: 'Actualizar usuario (solo ADMIN)' })
  async update(
    @Request() req: { user: { sub: string; empresaId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.update(
      req.user.empresaId,
      id,
      dto,
      req.user.sub,
      req.user.sub,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @AuditAction('DEACTIVATE:usuario:deactivate')
  @ApiOperation({ summary: 'Desactivar usuario (soft delete, solo ADMIN)' })
  async deactivate(
    @Request() req: { user: { sub: string; empresaId: string } },
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    await this.usersService.deactivate(
      req.user.empresaId,
      id,
      req.user.sub,
      req.user.sub,
    );
    return { message: 'Usuario desactivado correctamente' };
  }
}
