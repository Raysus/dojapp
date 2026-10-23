export const APP_PROFILES = [
  {
    id: 'ADMIN',
    name: 'Admin',
    blurb: 'Opera el producto: usuarios, sedes, estilos, grados y planes.',
  },
  {
    id: 'PROFESSOR',
    name: 'Profesor',
    blurb: 'Corre la escuela: lista, asistencia, examen, material y caja.',
  },
  {
    id: 'STUDENT',
    name: 'Alumno',
    blurb: 'Ve su ficha, su asistencia y el material hasta su grado.',
  },
] as const;

export const DOJO_PROFILES = [
  {
    id: 'PROFESSOR',
    name: 'Profesor',
    blurb: 'Profesor a cargo de la sede. Ve el archivo completo del estilo.',
    occupiesStudentSeat: false,
  },
  {
    id: 'INSTRUCTOR',
    name: 'Instructor',
    blurb: 'Alumno que también enseña. No ocupa cupo de alumno.',
    occupiesStudentSeat: false,
  },
  {
    id: 'STUDENT',
    name: 'Alumno',
    blurb: 'En la lista de la sede. Ocupa un cupo del plan.',
    occupiesStudentSeat: true,
  },
] as const;

export const CONTENT_TYPES = [
  { id: 'TEXT', name: 'Texto' },
  { id: 'PDF', name: 'PDF' },
  { id: 'VIDEO', name: 'Video' },
  { id: 'LINK', name: 'Enlace' },
] as const;
