import { qrLoginReturn } from './qrLoginReturn';

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const enrollmentPath = new RegExp(`^/dojos/${uuid}/inscripciones(?:[?]solicitud=${uuid})?$`);
const eventPath = new RegExp(`^/eventos/${uuid}/inscripcion$`);

export function loginReturn(value: unknown): string | undefined {
  if (typeof value === 'string' && (enrollmentPath.test(value) || eventPath.test(value))) return value;
  return qrLoginReturn(value);
}
