import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CHANGE_PASSWORD_ONLY_KEY } from '../decorators/change-password-only.decorator';

@Injectable()
export class MustChangePasswordGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isChangePasswordOnly = this.reflector.getAllAndOverride<boolean>(
      CHANGE_PASSWORD_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!isChangePasswordOnly) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: { mustChangePassword: boolean };
    }>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Usuario no autenticado',
      });
    }

    if (user.mustChangePassword) {
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Debe cambiar su contraseña antes de continuar',
      });
    }

    return true;
  }
}
