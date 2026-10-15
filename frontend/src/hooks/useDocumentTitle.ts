import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { APP_NAME, APP_TAGLINE } from '../brand';
import { adminSectionFrom, type AdminSection } from '../components/mobileTabBar.utils';

const TITLES: Array<{ match: RegExp | string; title: string }> = [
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
  { match: /^\/professor\/dojos\/[^/]+\/alumnos$/, title: 'Alumnos' },
  { match: /^\/professor\/dojos\/[^/]+\/material$/, title: 'Material' },
  { match: /^\/professor\/dojos\/[^/]+\/eventos$/, title: 'Eventos' },
  { match: /^\/professor\/dojos\/[^/]+\/herramientas$/, title: 'Escuela' },
  { match: /^\/professor\/dojos\//, title: 'Inicio' },
  { match: '/professor', title: 'Mis escuelas' },
  { match: '/student', title: 'Inicio' },
  { match: '/student/material', title: 'Material' },
  { match: '/student/clases', title: 'Clases y eventos' },
  { match: '/student/progreso', title: 'Mi progreso' },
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

export function titleForPath(pathname: string, search = ''): string | null {
  if (pathname === '/admin') return ADMIN_TITLES[adminSectionFrom(search)];
  if (pathname === '/familia' && new URLSearchParams(search).get('ver') === 'firmas') {
    return 'Firmas';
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
