import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './common/guards/roles.guard';
import { ROLES_KEY } from './common/decorators/roles.decorator';
import { PUBLIC_KEY } from './common/decorators/public.decorator';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Rol } from '@prisma/client';
import 'reflect-metadata';
import { AppModule } from './app.module';
import { Request, Response } from 'express';

interface RouteLayer {
  route?: RouteInfo;
  name?: string;
  handle?: { stack?: RouteLayer[] };
}

interface RouteInfo {
  path: string;
  methods: Record<string, boolean>;
  stack: Array<{ handle: (...args: unknown[]) => unknown }>;
}

interface ExpressRouter {
  _router?: { stack?: RouteLayer[] };
}

describe('Route Declaration Scanner - All routes must declare @Public or @Roles', () => {
  let app: ExpressRouter;
  let reflector: Reflector;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const nestApp = module.createNestApplication();
    await nestApp.init();
    app = nestApp.getHttpAdapter().getInstance() as ExpressRouter;
    reflector = nestApp.get(Reflector);
  });

  afterAll(async () => {
    if (app && 'close' in app) {
      await (app as unknown as { close: () => Promise<void> }).close();
    }
  });

  it('should have @Public or @Roles on every route handler', () => {
    const instance = app;
    const routes: Array<{
      method: string;
      path: string;
      handler: (...args: unknown[]) => unknown;
    }> = [];

    instance._router?.stack?.forEach((layer: RouteLayer) => {
      const route = layer.route;
      if (route) {
        const methods = Object.keys(route.methods).filter(
          (m) => route.methods[m],
        );
        methods.forEach((method) => {
          const handler = route.stack[route.stack.length - 1]?.handle;
          if (handler) {
            routes.push({
              method: method.toUpperCase(),
              path: route.path,
              handler,
            });
          }
        });
      } else if (layer.name === 'router' && layer.handle?.stack) {
        layer.handle.stack.forEach((subLayer: RouteLayer) => {
          const subRoute = subLayer.route;
          if (subRoute) {
            const methods = Object.keys(subRoute.methods).filter(
              (m) => subRoute.methods[m],
            );
            methods.forEach((method) => {
              const handler = subRoute.stack[subRoute.stack.length - 1]?.handle;
              if (handler) {
                routes.push({
                  method: method.toUpperCase(),
                  path: subRoute.path,
                  handler,
                });
              }
            });
          }
        });
      }
    });

    const undecoratedRoutes: Array<{ method: string; path: string }> = [];

    for (const route of routes) {
      if (!route.handler) continue;

      if (route.path.includes('*') || route.path === '/') continue;

      const isPublic = reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
        route.handler,
        route.handler.constructor,
      ]);
      const roles = reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [
        route.handler,
        route.handler.constructor,
      ]);

      if (!isPublic && (!roles || roles.length === 0)) {
        undecoratedRoutes.push({ method: route.method, path: route.path });
      }
    }

    if (undecoratedRoutes.length > 0) {
      console.log('\n❌ RUTAS SIN @Public NI @Roles:');
      undecoratedRoutes.forEach((r) => console.log(`  ${r.method} ${r.path}`));
    }

    expect(undecoratedRoutes).toEqual([]);
  });

  it('should allow logout and change-password for ADMIN, CAJERO, CONTADOR', () => {
    const instance = app;
    const routes: Array<{
      method: string;
      path: string;
      handler: (...args: unknown[]) => unknown;
    }> = [];

    instance._router?.stack?.forEach((layer: RouteLayer) => {
      const route = layer.route;
      if (route) {
        const methods = Object.keys(route.methods).filter(
          (m) => route.methods[m],
        );
        methods.forEach((method) => {
          const handler = route.stack[route.stack.length - 1]?.handle;
          if (handler) {
            routes.push({
              method: method.toUpperCase(),
              path: route.path,
              handler,
            });
          }
        });
      } else if (layer.name === 'router' && layer.handle?.stack) {
        layer.handle.stack.forEach((subLayer: RouteLayer) => {
          const subRoute = subLayer.route;
          if (subRoute) {
            const methods = Object.keys(subRoute.methods).filter(
              (m) => subRoute.methods[m],
            );
            methods.forEach((method) => {
              const handler = subRoute.stack[subRoute.stack.length - 1]?.handle;
              if (handler) {
                routes.push({
                  method: method.toUpperCase(),
                  path: subRoute.path,
                  handler,
                });
              }
            });
          }
        });
      }
    });

    const targetPaths = [
      '/auth/logout',
      '/auth/logout-all',
      '/auth/change-password',
      '/auth/me',
    ];

    for (const targetPath of targetPaths) {
      const route = routes.find((r) => r.path === targetPath);
      expect(route).toBeTruthy();

      if (route) {
        const roles = reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [
          route.handler,
          route.handler.constructor,
        ]);
        const isPublic = reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
          route.handler,
          route.handler.constructor,
        ]);

        expect(isPublic).toBe(false);
        expect(roles).toContain(Rol.ADMIN);
        expect(roles).toContain(Rol.CAJERO);
        expect(roles).toContain(Rol.CONTADOR);
      }
    }
  });

  it('should reject route without @Public or @Roles with 403', () => {
    const guard = new RolesGuard(reflector);
    const handler = () => {};
    const context = {
      getHandler: () => handler,
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { rol: Rol.ADMIN } }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context)).toThrow(
      'El endpoint debe declarar roles explícitamente con @Roles()',
    );
  });
});
