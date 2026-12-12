/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './common/guards/roles.guard';
import { ROLES_KEY } from './common/decorators/roles.decorator';
import { PUBLIC_KEY } from './common/decorators/public.decorator';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Rol } from '@prisma/client';
import 'reflect-metadata';

describe('Route Declaration Guard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  const createMockContext = (
    handler: (...args: unknown[]) => unknown,
    classConstructor?: new (...args: unknown[]) => unknown,
  ): ExecutionContext => {
    const mockContext = {
      getHandler: () => handler,
      getClass: () => classConstructor ?? Object,
      switchToHttp: () => ({
        getRequest: () => ({
          user: { rol: Rol.ADMIN },
        }),
      }),
    };
    return mockContext as unknown as ExecutionContext;
  };

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  const setRolesMetadata = (target: object, roles: Rol[]) => {
    Reflect.defineMetadata(ROLES_KEY, roles, target);
  };

  const setPublicMetadata = (target: object) => {
    Reflect.defineMetadata(PUBLIC_KEY, true, target);
  };

  const clearMetadata = (target: object) => {
    Reflect.deleteMetadata(ROLES_KEY, target);
    Reflect.deleteMetadata(PUBLIC_KEY, target);
    if ('prototype' in target) {
      const proto = Object.getPrototypeOf(target);
      Reflect.deleteMetadata(ROLES_KEY, proto);
      Reflect.deleteMetadata(PUBLIC_KEY, proto);
    }
  };

  it('should throw ForbiddenException when no @Roles or @Public decorator on handler or class', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    const context = createMockContext(handler, controllerClass);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context)).toThrow(
      'El endpoint debe declarar roles explícitamente con @Roles()',
    );
  });

  it('should allow when @Public decorator is present on handler', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setPublicMetadata(handler);
    const context = createMockContext(handler, controllerClass);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow when @Public decorator is present on class', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setPublicMetadata(controllerClass);
    const context = createMockContext(handler, controllerClass);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow when @Roles decorator with matching role on handler', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setRolesMetadata(handler, [Rol.ADMIN, Rol.CAJERO]);
    const context = createMockContext(handler, controllerClass);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow when @Roles on class level', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setRolesMetadata(controllerClass, [Rol.ADMIN]);
    const context = createMockContext(handler, controllerClass);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should throw when role does not match', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setRolesMetadata(handler, [Rol.CONTADOR]);
    const context = createMockContext(handler, controllerClass);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should throw when user not authenticated', () => {
    const handler = () => {};
    const controllerClass = class TestController {};
    clearMetadata(handler);
    clearMetadata(controllerClass);
    setRolesMetadata(handler, [Rol.ADMIN]);
    const context = {
      getHandler: () => handler,
      getClass: () => controllerClass,
      switchToHttp: () => ({
        getRequest: () => ({ user: undefined }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context)).toThrow('Usuario no autenticado');
  });
});
