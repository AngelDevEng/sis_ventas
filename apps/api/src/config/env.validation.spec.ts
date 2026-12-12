import { validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const validEnvironment = {
    DATABASE_URL:
      'postgresql://ventas_app:local_password@127.0.0.1:5432/sis_ventas?schema=public',
    JWT_SECRET: 'test-secret-at-least-32-characters-long',
  };

  it('defaults fiscal mode to mock', () => {
    expect(validateEnvironment(validEnvironment)).toMatchObject({
      FISCAL_MODE: 'mock',
      PORT: 3001,
      WEB_ORIGIN: 'http://localhost:3000',
    });
  });

  it('rejects non-PostgreSQL connection URLs', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        DATABASE_URL: 'mysql://localhost/sis_ventas',
      }),
    ).toThrow('valid PostgreSQL connection URL');
  });

  it('rejects production fiscal mode outside production', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        FISCAL_MODE: 'production',
      }),
    ).toThrow('production fiscal mode is not allowed outside production');
  });
});
