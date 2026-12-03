import { Role, Permission } from '../config/constants';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
        role: Role;
        permissions: Permission[];
      };
    }
  }
}
export {};
