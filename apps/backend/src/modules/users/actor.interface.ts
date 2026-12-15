import type { UserRole } from '@prisma/client';

export interface Actor {
  id: string;
  login: string;
  role: UserRole;
}
