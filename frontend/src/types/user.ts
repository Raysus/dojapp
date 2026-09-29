export type Role = 'ADMIN' | 'PROFESSOR' | 'STUDENT' | 'GUARDIAN';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}
