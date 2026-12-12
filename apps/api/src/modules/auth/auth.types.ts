import { Rol } from '@prisma/client';

export interface JwtPayload {
  sub: string;
  email: string;
  empresaId: string;
  rol: Rol;
  mustChangePassword: boolean;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
