import { PrismaClient, Rol, FiscalMode } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

function generateSecurePassword(length = 16): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  const bytes = randomBytes(length);
  for (let i = 0; i < length; i++) {
    const byte = bytes[i];
    if (byte !== undefined) {
      password += charset[byte % charset.length];
    }
  }
  return password;
}

async function main() {
  console.log('🌱 Starting seed...');

  const isProduction = process.env.NODE_ENV === 'production';

  // 1. Empresa (solo una, idempotente)
  const empresa = await prisma.empresa.upsert({
    where: { ruc: '20000000001' },
    update: {},
    create: {
      ruc: '20000000001',
      razonSocial: 'Empresa Demo SAC',
      nombreComercial: 'Demo POS',
      direccion: 'Av. Principal 123, Lima',
      ubigeo: '150101',
      fiscalMode: FiscalMode.MOCK,
      umbralBoletaIdentificacion: 700,
    },
  });

  console.log('✅ Empresa creada/actualizada:', empresa.id);

  // 2. Admin inicial desde variables de entorno (idempotente)
  const adminEmail = process.env.INITIAL_ADMIN_EMAIL || 'admin@demo.com';
  let adminPassword = process.env.INITIAL_ADMIN_PASSWORD;

  const existingAdmin = await prisma.usuario.findUnique({ where: { email: adminEmail } });

  if (!existingAdmin) {
    if (!adminPassword) {
      adminPassword = generateSecurePassword();
      console.log('⚠️  INITIAL_ADMIN_PASSWORD no definida. Generada una vez:');
      console.log(`   Email: ${adminEmail}`);
      console.log(`   Password: ${adminPassword}`);
      console.log('   ⚠️  Guárdela ahora. No se volverá a mostrar.');
    } else {
      console.log('✅ Admin inicial creado desde variables de entorno:');
      console.log(`   Email: ${adminEmail}`);
    }

    const passwordHash = await argon2.hash(adminPassword);

    await prisma.usuario.create({
      data: {
        empresaId: empresa.id,
        email: adminEmail,
        passwordHash,
        nombre: 'Administrador',
        rol: Rol.ADMIN,
        mustChangePassword: true,
        createdBy: 'seed',
      },
    });
  } else {
    console.log('ℹ️  Admin ya existe, se omite creación (idempotente)');
  }

  // 3. Datos de demo SOLO en development/test (no en production)
  if (!isProduction) {
    console.log('🌱 Insertando datos de demo (solo NODE_ENV != production)...');
    // Aquí se pueden agregar productos, clientes, series de prueba si se desea
    // Por ahora solo la empresa y admin
  } else {
    console.log('ℹ️  NODE_ENV=production: se omite seed de datos de demo');
  }

  console.log('🌱 Seed completado');
}

main()
  .catch((e) => {
    console.error('❌ Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });