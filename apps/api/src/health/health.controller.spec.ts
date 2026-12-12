import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let prisma: { checkDatabaseConnection: jest.Mock };
  let controller: HealthController;

  beforeEach(() => {
    prisma = { checkDatabaseConnection: jest.fn() };
    controller = new HealthController(prisma as unknown as PrismaService);
  });

  it('reports the database as healthy when the probe succeeds', async () => {
    prisma.checkDatabaseConnection.mockResolvedValueOnce(undefined);

    await expect(controller.check()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'ok' },
    });
  });

  it('returns service unavailable when the database probe fails', async () => {
    prisma.checkDatabaseConnection.mockRejectedValueOnce(
      new Error('database connection failed'),
    );

    await expect(controller.check()).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      response: {
        code: 'DATABASE_UNAVAILABLE',
        checks: { database: 'unavailable' },
      },
    });
  });
});
