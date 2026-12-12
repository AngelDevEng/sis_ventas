import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { AUDIT_ACTION_KEY } from '../decorators/audit-action.decorator';
import { Prisma } from '@prisma/client';

const SENSITIVE_FIELDS = new Set([
  'passwordHash',
  'password_hash',
  'password',
  'tokenHash',
  'token_hash',
  'refreshToken',
  'refresh_token',
  'credencialesCifradas',
  'credenciales_cifradas',
]);

type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

function sanitize(obj: unknown): JsonValue {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj as JsonValue;
  if (Array.isArray(obj)) return obj.map(sanitize);

  const sanitized: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_FIELDS.has(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object') {
      sanitized[key] = sanitize(value);
    } else {
      sanitized[key] = value as JsonValue;
    }
  }
  return sanitized;
}

function toJsonValue(val: JsonValue | undefined): JsonValue {
  return val ?? null;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const auditAction = this.reflector.get<string>(
      AUDIT_ACTION_KEY,
      context.getHandler(),
    );
    if (!auditAction) {
      return next.handle();
    }

    const ctx = context.switchToHttp();
    const request = ctx.getRequest<
      Request & {
        user?: { sub: string; empresaId: string; rol: string };
        correlationId?: string;
      }
    >();

    const [accion, entidad, entidadId] = auditAction.split(':') as [
      string,
      string,
      string,
    ];
    const antes = request.method !== 'GET' ? sanitize(request.body) : undefined;

    return next.handle().pipe(
      tap((data) => {
        void (async () => {
          try {
            const despues = data ? sanitize(data) : undefined;

            await this.prisma.auditoria.create({
              data: {
                empresaId: request.user?.empresaId || 'system',
                usuarioId: request.user?.sub,
                accion,
                entidad,
                entidadId,
                antes: toJsonValue(antes) as Prisma.InputJsonValue,
                despues: toJsonValue(despues) as Prisma.InputJsonValue,
                ip: request.ip,
                userAgent: request.headers['user-agent'] as string,
              },
            });
          } catch (error) {
            console.error('Audit log failed:', error);
          }
        })();
      }),
    );
  }
}
