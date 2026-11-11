import { qrLoginReturn } from './qrLoginReturn';

const enrollmentPath = /^\/dojos\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/inscripciones$/;

export function loginReturn(value: unknown): string | undefined {
  if (typeof value === 'string' && enrollmentPath.test(value)) return value;
  return qrLoginReturn(value);
}
