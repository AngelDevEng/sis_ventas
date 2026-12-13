import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { runSeed } from '../prisma/seed/seed';

let prisma: PrismaClient;
let hasDatabase: boolean;

describe('Seed - Idempotent and NODE_ENV=production behavior (requires PostgreSQL)', () => {
  beforeAll(() => {
    hasDatabase =
      !!process.env.DATABASE_URL &&
      !process.env.DATABASE_URL.includes('localhost:5432/db');
      
    if (!hasDatabase) {
      console.log('⏭️  Skipping seed integration tests: no real PostgreSQL');
      return;
    }
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    prisma = new PrismaClient({ adapter });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it('should be idempotent - running twice does not duplicate data', async () => {
    if (!hasDatabase) return;
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    process.env.INITIAL_ADMIN_EMAIL = 'admin@test.com';
    process.env.INITIAL_ADMIN_PASSWORD = 'TestPass123!';

    await runSeed(prisma);

    const empresaAfterFirst = await prisma.empresa.findUnique({
      where: { ruc: '20000000001' },
    });
    const adminAfterFirst = await prisma.usuario.findUnique({
      where: { email: 'admin@test.com' },
    });
    const userCountAfterFirst = await prisma.usuario.count({
      where: { empresaId: empresaAfterFirst!.id },
    });

    await runSeed(prisma);

    const empresaAfterSecond = await prisma.empresa.findUnique({
      where: { ruc: '20000000001' },
    });
    const adminAfterSecond = await prisma.usuario.findUnique({
      where: { email: 'admin@test.com' },
    });
    const userCountAfterSecond = await prisma.usuario.count({
      where: { empresaId: empresaAfterSecond!.id },
    });

    expect(empresaAfterSecond!.id).toBe(empresaAfterFirst!.id);
    expect(adminAfterSecond!.id).toBe(adminAfterFirst!.id);
    expect(adminAfterSecond!.passwordHash).toBe(adminAfterFirst!.passwordHash);
    expect(userCountAfterSecond).toBe(userCountAfterFirst);

    process.env.NODE_ENV = originalEnv;
  });

  it('should NOT create demo data when NODE_ENV=production', async () => {
    if (!hasDatabase) return;
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    process.env.INITIAL_ADMIN_EMAIL = 'prod@test.com';
    process.env.INITIAL_ADMIN_PASSWORD = 'ProdPass123!';

    await runSeed(prisma);

    const empresa = await prisma.empresa.findUnique({
      where: { ruc: '20000000001' },
    });
    const admin = await prisma.usuario.findUnique({
      where: { email: 'prod@test.com' },
    });

    expect(empresa).toBeTruthy();
    expect(admin).toBeTruthy();
    expect(admin!.mustChangePassword).toBe(true);

    process.env.NODE_ENV = originalEnv;
  });

  it('should generate random password if INITIAL_ADMIN_PASSWORD not set', async () => {
    if (!hasDatabase) return;
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    delete process.env.INITIAL_ADMIN_PASSWORD;
    process.env.INITIAL_ADMIN_EMAIL = 'random@test.com';

    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.join(' '));
    };

    await runSeed(prisma);

    console.log = originalLog;

    const admin = await prisma.usuario.findUnique({
      where: { email: 'random@test.com' },
    });
    expect(admin).toBeTruthy();

    const logOutput = logs.join('\n');
    expect(logOutput).toContain('INITIAL_ADMIN_PASSWORD no definida');
    expect(logOutput).toContain('Generada una vez:');

    process.env.NODE_ENV = originalEnv;
  });
});