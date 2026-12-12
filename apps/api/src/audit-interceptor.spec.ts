/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';
import { PrismaService } from './database/prisma.service';
import { Reflector } from '@nestjs/core';

describe('AuditInterceptor', () => {
  let interceptor: AuditInterceptor;
  let mockPrisma: { auditoria: { create: jest.Mock } };
  let mockReflector: { get: jest.Mock; getAllAndOverride: jest.Mock };
  let mockContext: ExecutionContext;
  let mockCallHandler: CallHandler;
  let getRequestMock: jest.Mock;

  beforeEach(() => {
    mockPrisma = {
      auditoria: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    mockReflector = {
      get: jest.fn(),
      getAllAndOverride: jest.fn(),
    };

    getRequestMock = jest.fn().mockReturnValue({
      method: 'POST',
      body: { email: 'test@example.com', password: 'secret123' },
      user: { sub: 'user-1', empresaId: 'empresa-1', rol: 'ADMIN' },
      ip: '127.0.0.1',
      headers: { 'user-agent': 'test-agent' },
    });

    mockContext = {
      switchToHttp: () => ({
        getRequest: getRequestMock,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;

    mockCallHandler = {
      handle: jest.fn().mockReturnValue(of({ test: 'response' })),
    } as CallHandler;

    interceptor = new AuditInterceptor(
      mockPrisma as unknown as PrismaService,
      mockReflector as unknown as Reflector,
    );
  });

  it('should not create audit if no @AuditAction decorator', async () => {
    mockReflector.get.mockReturnValue(undefined);

    await interceptor.intercept(mockContext, mockCallHandler).toPromise();

    expect(mockPrisma.auditoria.create).not.toHaveBeenCalled();
  });

  it('should create audit entry with sanitized data', async () => {
    mockReflector.get.mockReturnValue('LOGIN:usuario:login');

    await interceptor.intercept(mockContext, mockCallHandler).toPromise();

    expect(mockPrisma.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accion: 'LOGIN',
          entidad: 'usuario',
          entidadId: 'login',
          empresaId: 'empresa-1',
          usuarioId: 'user-1',
          ip: '127.0.0.1',
          userAgent: 'test-agent',
          antes: expect.objectContaining({
            email: 'test@example.com',
            password: '[REDACTED]',
          }),
          despues: expect.objectContaining({
            test: 'response',
          }),
        }),
      }),
    );
  });

  it('should redact sensitive fields in request body', async () => {
    mockReflector.get.mockReturnValue('LOGIN:usuario:login');
    getRequestMock.mockReturnValue({
      method: 'POST',
      body: {
        email: 'test@example.com',
        passwordHash: 'hashed',
        tokenHash: 'token',
        refreshToken: 'refresh',
        credencialesCifradas: 'secret',
        normalField: 'value',
      },
      user: { sub: 'user-1', empresaId: 'empresa-1', rol: 'ADMIN' },
      ip: '127.0.0.1',
      headers: { 'user-agent': 'test-agent' },
    });

    await interceptor.intercept(mockContext, mockCallHandler).toPromise();

    expect(mockPrisma.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          antes: expect.objectContaining({
            email: 'test@example.com',
            passwordHash: '[REDACTED]',
            tokenHash: '[REDACTED]',
            refreshToken: '[REDACTED]',
            credencialesCifradas: '[REDACTED]',
            normalField: 'value',
          }),
        }),
      }),
    );
  });

  it('should redact sensitive fields in response', async () => {
    mockReflector.get.mockReturnValue('CREATE:usuario:create');
    (mockCallHandler.handle as jest.Mock).mockReturnValue(
      of({
        user: {
          id: 'user-2',
          email: 'new@example.com',
          passwordHash: 'hashed',
          tokenHash: 'token',
          refreshToken: 'refresh',
          credencialesCifradas: 'secret',
          nombre: 'New User',
        },
      }),
    );

    await interceptor.intercept(mockContext, mockCallHandler).toPromise();

    expect(mockPrisma.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          despues: expect.objectContaining({
            user: expect.objectContaining({
              id: 'user-2',
              email: 'new@example.com',
              passwordHash: '[REDACTED]',
              tokenHash: '[REDACTED]',
              refreshToken: '[REDACTED]',
              credencialesCifradas: '[REDACTED]',
              nombre: 'New User',
            }),
          }),
        }),
      }),
    );
  });

  it('should use "system" as empresaId when user not authenticated', async () => {
    mockReflector.get.mockReturnValue('LOGIN:usuario:login');
    getRequestMock.mockReturnValue({
      method: 'POST',
      body: { email: 'test@example.com' },
      user: undefined,
      ip: '127.0.0.1',
      headers: { 'user-agent': 'test-agent' },
    });

    await interceptor.intercept(mockContext, mockCallHandler).toPromise();

    expect(mockPrisma.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          empresaId: 'system',
          usuarioId: undefined,
        }),
      }),
    );
  });
});
