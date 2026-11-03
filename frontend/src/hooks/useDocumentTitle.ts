import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { APP_NAME, APP_TAGLINE } from '../brand';
import { adminSectionFrom, type AdminSection } from '../components/mobileTabBar.utils';

const TITLES: Array<{ match: RegExp | string; title: string }> = [
  { match: /^\/dojos\/[^/]+\/configuracion$/, title: 'Prepara tu escuela' },
  { match: '/gestion-delegada', title: 'Gestión delegada' },
  { match: '/academico', title: 'Espacio académico' },
  { match: /^\/dojos\/[^/]+\/espacios$/, title: 'Espacios y reemplazos' },
  { match: '/buscar', title: 'Buscar en Dojirapp' },
  { match: '/funciones', title: 'Mis funciones' },
  { match: '/encuestas', title: 'Encuestas de tu escuela' },
  { match: /^\/dojos\/[^/]+\/reportes$/, title: 'Reportes y continuidad' },
  { match: /^\/dojos\/[^/]+\/funciones$/, title: 'Asignación de funciones' },
  { match: /^\/dojos\/[^/]+\/historial\/importar$/, title: 'Importar historial' },
  { match: /^\/dojos\/[^/]+\/conciliacion-bancaria$/, title: 'Conciliación bancaria' },
  { match: /^\/funciones\/escuelas\/[^/]+\/revision$/, title: 'Revisión de caja y actividad' },
  { match: /^\/funciones\/escuelas\/[^/]+\/calendario$/, title: 'Calendario y equipo' },
  { match: /^\/funciones\/escuelas\/[^/]+\/torneos\//, title: 'Mesa de arbitraje' },
  { match: '/sincronizacion', title: 'Centro de sincronización' },
  { match: '/avisos', title: 'Avisos y recuperaciones' },
  { match: '/privacy', title: 'Privacidad' },
  { match: '/privacidad', title: 'Privacidad' },
  { match: '/terminos', title: 'Términos' },
  { match: '/cookies', title: 'Cookies' },
  { match: '/autorizaciones', title: 'Autorizaciones' },
  { match: '/student/autorizaciones', title: 'Mis autorizaciones' },
  { match: '/acuerdo-dojo', title: 'Acuerdo con la escuela' },
  { match: '/planes', title: 'Planes' },
  { match: '/crear-escuela', title: 'Crea tu escuela' },
  { match: '/soporte', title: 'Soporte' },
  { match: /^\/ayuda/, title: 'Ayuda' },
  { match: '/login', title: 'Iniciar sesión' },
  { match: '/instalar', title: 'Instalar en el teléfono' },
  { match: '/recuperar', title: 'Recuperar contraseña' },
  { match: '/restablecer', title: 'Nueva contraseña' },
  { match: '/admin', title: 'Administración' },
  { match: '/professor/attendance', title: 'Asistencia' },
  { match: /^\/professor\/dojos\/[^/]+\/clases$/, title: 'Clases' },
  { match: /^\/professor\/dojos\/[^/]+\/finanzas$/, title: 'Finanzas' },
  { match: /^\/professor\/dojos\/[^/]+\/alumnos$/, title: 'Alumnos' },
  { match: /^\/professor\/dojos\/[^/]+\/material$/, title: 'Material' },
  { match: /^\/professor\/dojos\/[^/]+\/eventos$/, title: 'Eventos' },
  { match: /^\/professor\/dojos\/[^/]+\/herramientas$/, title: 'Más herramientas' },
  { match: /^\/professor\/dojos\//, title: 'Inicio' },
  { match: '/professor', title: 'Mis escuelas' },
  { match: '/student', title: 'Inicio' },
  { match: '/student/material', title: 'Material' },
  { match: '/student/clases', title: 'Clases y eventos' },
  { match: '/student/progreso', title: 'Mi progreso' },
  { match: '/student/gestiones', title: 'Mis gestiones' },
  { match: '/student/encuestas', title: 'Encuestas' },
  { match: '/account', title: 'Cuenta' },
  { match: '/unauthorized', title: 'Sin permiso' },
  { match: /^\/dojos\/[^/]+\/attendance$/, title: 'Asistencia' },
  { match: /^\/dojos\/[^/]+\/stats$/, title: 'Estadísticas' },
  { match: /^\/dojos\/[^/]+\/finance$/, title: 'Caja' },
  { match: /^\/dojos\/[^/]+\/mensualidades$/, title: 'Mensualidades' },
  { match: /^\/dojos\/[^/]+\/pagina$/, title: 'Página pública' },
  { match: /^\/dojos\/[^/]+\/plan$/, title: 'Plan de la escuela' },
  { match: /^\/dojos\/[^/]+\/consents$/, title: 'Autorizaciones' },
  { match: /^\/dojos\/[^/]+\/horario$/, title: 'Horario' },
  { match: /^\/dojos\/[^/]+\/seguimiento$/, title: 'Seguimiento' },
  { match: /^\/dojos\/[^/]+\/grados$/, title: 'Grados' },
  { match: /^\/dojos\/[^/]+\/torneos$/, title: 'Torneos' },
  { match: /^\/dojos\/[^/]+\/torneos\//, title: 'Torneo' },
  { match: /^\/dojos\/[^/]+\/libreta$/, title: 'Libreta de budo' },
  { match: /^\/dojos\/[^/]+\/planes-de-clase$/, title: 'Planes de clase' },
  { match: /^\/dojos\/[^/]+\/equipo$/, title: 'Equipo' },
  { match: /^\/dojos\/[^/]+\/exams$/, title: 'Examen' },
  { match: /^\/dojos\/[^/]+\/gestion\/ciclos$/, title: 'Ciclos de entrenamiento' },
  { match: /^\/dojos\/[^/]+\/gestion\/grupos$/, title: 'Cambios de grupo' },
  { match: /^\/dojos\/[^/]+\/gestion\/presupuestos$/, title: 'Presupuestos' },
  { match: /^\/dojos\/[^/]+\/gestion\/sedes$/, title: 'Comparar escuelas' },
  { match: /^\/dojos\/[^/]+\/gestion\/inventario$/, title: 'Inventario y préstamos' },
  { match: /^\/dojos\/[^/]+\/gestion\/documentos$/, title: 'Documentos de alumnos' },
  { match: /^\/dojos\/[^/]+\/gestion\/mantenimiento$/, title: 'Mantenimiento del material' },
  { match: /^\/dojos\/[^/]+\/gestion\/encuestas$/, title: 'Encuestas a las familias' },
  { match: /^\/dojos\/[^/]+\/inscripciones$/, title: 'Inscripciones' },
  { match: /^\/dojos\/[^/]+\/importar-alumnos$/, title: 'Importar alumnos' },
  { match: /^\/dojos\/[^/]+\/actividad$/, title: 'Actividad' },
  { match: /^\/familia\/hijos\/[^/]+\/dojos\/[^/]+\/contents\//, title: 'Material' },
  { match: '/familia', title: 'Mi familia' },
  { match: '/pago-mensualidad', title: 'Pago de mensualidad' },
  { match: /^\/diploma\//, title: 'Diploma' },
  { match: /^\/dojos\/[^/]+\/students\//, title: 'Alumno' },
  { match: /^\/dojos\/[^/]+\/contents\//, title: 'Material' },
  { match: '/marca', title: 'Marca' },
  { match: '/', title: APP_TAGLINE },
];

const ADMIN_TITLES: Record<AdminSection, string> = {
  catalog: 'Catálogo',
  users: 'Usuarios',
  content: 'Contenido',
  billing: 'Planes',
  monitoring: 'Monitoreo',
};

const FAMILY_TITLES: Record<string, string> = {
  resumen: 'Mi familia',
  clases: 'Clases',
  agenda: 'Agenda',
  material: 'Material',
  progreso: 'Progreso',
  evaluacion: 'Evaluación teórica',
  informes: 'Informes',
  pagos: 'Pagos',
  firmas: 'Autorizaciones',
  documentos: 'Documentos',
  encuestas: 'Encuestas',
};

export function titleForPath(pathname: string, search = ''): string | null {
  if (pathname === '/admin') return ADMIN_TITLES[adminSectionFrom(search)];
  if (pathname === '/familia') {
    return FAMILY_TITLES[new URLSearchParams(search).get('ver') ?? 'resumen'] ?? 'Mi familia';
  }
  if (pathname === '/student/progreso') {
    const view = new URLSearchParams(search).get('ver');
    return view === 'evaluacion' || view === 'informes' ? FAMILY_TITLES[view] : 'Mi progreso';
  }
  if (pathname === '/student/gestiones') {
    const view = new URLSearchParams(search).get('ver');
    return view === 'documentos' || view === 'encuestas' ? FAMILY_TITLES[view] : 'Pagos';
  }
  const found = TITLES.find(item =>
    typeof item.match === 'string' ? item.match === pathname : item.match.test(pathname),
  );
  return found?.title ?? null;
}

export function useDocumentTitle(appName = APP_NAME) {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const title = titleForPath(pathname, search);
    document.title = title ? `${title} · ${appName}` : appName;
  }, [pathname, search, appName]);
}
