import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Public } from '../../common/decorators/public.decorator';
import { AuditAction } from '../../common/decorators/audit-action.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ChangePasswordOnly } from '../../common/decorators/change-password-only.decorator';
import { Rol } from '@prisma/client';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @AuditAction('LOGIN:usuario:login')
  @ApiOperation({ summary: 'Iniciar sesión' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @AuditAction('LOGIN:refresh_token:refresh')
  @ApiOperation({ summary: 'Renovar access token' })
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Roles(Rol.ADMIN, Rol.CAJERO, Rol.CONTADOR)
  @ChangePasswordOnly()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @AuditAction('LOGOUT:usuario:logout')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cerrar sesión' })
  async logout(
    @Request() req: { user: { sub: string }; body: RefreshTokenDto },
  ) {
    await this.authService.logout(req.user.sub, req.body.refreshToken);
    return { message: 'Sesión cerrada correctamente' };
  }

  @UseGuards(JwtAuthGuard)
  @Roles(Rol.ADMIN, Rol.CAJERO, Rol.CONTADOR)
  @ChangePasswordOnly()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @AuditAction('LOGOUT:usuario:logout_all')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cerrar todas las sesiones' })
  async logoutAll(@Request() req: { user: { sub: string } }) {
    await this.authService.logoutAll(req.user.sub);
    return { message: 'Todas las sesiones cerradas correctamente' };
  }

  @UseGuards(JwtAuthGuard)
  @Roles(Rol.ADMIN, Rol.CAJERO, Rol.CONTADOR)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @AuditAction('PASSWORD_CHANGE:usuario:change_password')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cambiar contraseña' })
  async changePassword(
    @Request() req: { user: { sub: string } },
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(req.user.sub, dto);
    return {
      message: 'Contraseña cambiada correctamente. Inicie sesión nuevamente.',
    };
  }

  @UseGuards(JwtAuthGuard)
  @Roles(Rol.ADMIN, Rol.CAJERO, Rol.CONTADOR)
  @ChangePasswordOnly()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obtener usuario actual' })
  me(
    @Request()
    req: {
      user: {
        sub: string;
        email: string;
        empresaId: string;
        rol: string;
        mustChangePassword: boolean;
      };
    },
  ) {
    return {
      id: req.user.sub,
      email: req.user.email,
      empresaId: req.user.empresaId,
      rol: req.user.rol,
      mustChangePassword: req.user.mustChangePassword,
    };
  }
}
