import { SetMetadata } from '@nestjs/common';

export const CHANGE_PASSWORD_ONLY_KEY = 'changePasswordOnly';
export const ChangePasswordOnly = () =>
  SetMetadata(CHANGE_PASSWORD_ONLY_KEY, true);
