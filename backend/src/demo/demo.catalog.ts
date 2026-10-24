/** Example school behind "Ver demo". Every person and number here is fictional. */
export const DEMO_DOMAIN = 'demo.dojirapp.cl';
export const DEMO_DOJO_SLUG = 'demo-kaizen';
export const DEMO_DOJO_NAME = 'Dojo Kaizen';
export const DEMO_STYLE = 'Kyokushin';

export const DEMO_ROLES = ['profesor', 'alumno', 'apoderado'] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];

export const DEMO_READ_ONLY_MESSAGE =
  'Esta es una escuela de ejemplo: las funciones están disponibles para consulta y los cambios no se guardan.';

export function isDemoEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(`@${DEMO_DOMAIN}`);
}

export const demoEmail = (handle: string) => `${handle}@${DEMO_DOMAIN}`;

export type DemoPerson = {
  handle: string;
  name: string;
  birthYear: number;
  /** Index in the style's grade ladder (0 = white belt). */
  grade: number;
  /** Months training at the school. */
  months: number;
  kids: boolean;
  /** How often they show up, 0–1. */
  attendance: number;
  plan: 'general' | 'dos-veces' | 'ninos';
  agreement?: 'hermanos' | 'convenio';
  instructor?: boolean;
};

export const DEMO_PROFESSOR = { handle: 'profesor', name: 'Andrea Muñoz' };
export const DEMO_GUARDIAN = { handle: 'apoderado', name: 'Paula Soto' };

/** The first one is the "alumno" login; the two Soto kids belong to the guardian login. */
export const DEMO_STUDENTS: DemoPerson[] = [
  {
    handle: 'alumno',
    name: 'Camila Rojas',
    birthYear: 1996,
    grade: 5,
    months: 26,
    kids: false,
    attendance: 0.85,
    plan: 'general',
  },
  {
    handle: 'martin.soto',
    name: 'Martín Soto',
    birthYear: 2014,
    grade: 3,
    months: 18,
    kids: true,
    attendance: 0.8,
    plan: 'ninos',
  },
  {
    handle: 'isidora.soto',
    name: 'Isidora Soto',
    birthYear: 2016,
    grade: 1,
    months: 7,
    kids: true,
    attendance: 0.7,
    plan: 'ninos',
    agreement: 'hermanos',
  },
  {
    handle: 'diego.fuentes',
    name: 'Diego Fuentes',
    birthYear: 1991,
    grade: 9,
    months: 60,
    kids: false,
    attendance: 0.95,
    plan: 'general',
    instructor: true,
  },
  {
    handle: 'benjamin.herrera',
    name: 'Benjamín Herrera',
    birthYear: 2001,
    grade: 4,
    months: 20,
    kids: false,
    attendance: 0.9,
    plan: 'general',
  },
  {
    handle: 'valentina.castro',
    name: 'Valentina Castro',
    birthYear: 1988,
    grade: 6,
    months: 34,
    kids: false,
    attendance: 0.75,
    plan: 'dos-veces',
    agreement: 'convenio',
  },
  {
    handle: 'matias.perez',
    name: 'Matías Pérez',
    birthYear: 1999,
    grade: 2,
    months: 9,
    kids: false,
    attendance: 0.6,
    plan: 'dos-veces',
  },
  {
    handle: 'florencia.diaz',
    name: 'Florencia Díaz',
    birthYear: 2004,
    grade: 0,
    months: 2,
    kids: false,
    attendance: 0.8,
    plan: 'general',
  },
  {
    handle: 'joaquin.morales',
    name: 'Joaquín Morales',
    birthYear: 2013,
    grade: 2,
    months: 12,
    kids: true,
    attendance: 0.85,
    plan: 'ninos',
  },
  {
    handle: 'antonia.vargas',
    name: 'Antonia Vargas',
    birthYear: 2015,
    grade: 0,
    months: 3,
    kids: true,
    attendance: 0.65,
    plan: 'ninos',
  },
  {
    handle: 'tomas.reyes',
    name: 'Tomás Reyes',
    birthYear: 1985,
    grade: 7,
    months: 44,
    kids: false,
    attendance: 0.5,
    plan: 'general',
  },
  {
    handle: 'catalina.navarro',
    name: 'Catalina Navarro',
    birthYear: 1994,
    grade: 1,
    months: 5,
    kids: false,
    attendance: 0.3,
    plan: 'dos-veces',
  },
];

export const DEMO_GUARDIAN_KIDS = ['martin.soto', 'isidora.soto'];

/** weekday: 1 = lunes … 7 = domingo. */
export const DEMO_SLOTS = [
  {
    key: 'adultos-lun',
    weekday: 1,
    startTime: '19:30',
    endTime: '21:00',
    name: 'Adultos',
    kids: false,
  },
  {
    key: 'ninos-mar',
    weekday: 2,
    startTime: '18:00',
    endTime: '19:00',
    name: 'Niños',
    kids: true,
  },
  {
    key: 'adultos-mie',
    weekday: 3,
    startTime: '19:30',
    endTime: '21:00',
    name: 'Adultos',
    kids: false,
  },
  {
    key: 'ninos-jue',
    weekday: 4,
    startTime: '18:00',
    endTime: '19:00',
    name: 'Niños',
    kids: true,
  },
  {
    key: 'todos-sab',
    weekday: 6,
    startTime: '10:30',
    endTime: '12:00',
    name: 'Todos',
    kids: null,
  },
];

export const DEMO_FEE_PLANS = [
  {
    key: 'general',
    name: 'Mensualidad general',
    description: 'Todas las clases de la semana',
    amountCents: 35_000,
    isDefault: true,
  },
  {
    key: 'dos-veces',
    name: 'Dos veces por semana',
    description: null,
    amountCents: 28_000,
    isDefault: false,
  },
  {
    key: 'ninos',
    name: 'Niños',
    description: 'Martes, jueves y sábado',
    amountCents: 25_000,
    isDefault: false,
  },
] as const;

export const DEMO_FEE_AGREEMENTS = [
  {
    key: 'hermanos',
    name: 'Hermanos',
    description: 'Desde el segundo hermano',
    mode: 'PERCENT_OFF',
    value: 15,
  },
  {
    key: 'convenio',
    name: 'Convenio empresa',
    description: null,
    mode: 'AMOUNT_OFF',
    value: 5_000,
  },
] as const;
