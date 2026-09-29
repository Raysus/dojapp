import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { APP_NAME, APP_TAGLINE } from '../brand';

const TITLES: Array<{ match: RegExp | string; title: string }> = [
  { match: '/privacy', title: 'Privacidad' },
  { match: '/privacidad', title: 'Privacidad' },
  { match: '/terminos', title: 'Términos' },
  { match: '/cookies', title: 'Cookies' },
  { match: '/autorizaciones', title: 'Autorizaciones' },
  { match: '/student/autorizaciones', title: 'Mis autorizaciones' },
  { match: '/acuerdo-dojo', title: 'Acuerdo con la escuela' },
  { match: '/planes', title: 'Planes' },
  { match: '/login', title: 'Iniciar sesión' },
  { match: '/instalar', title: 'Instalar en el teléfono' },
  { match: '/recuperar', title: 'Recuperar contraseña' },
  { match: '/restablecer', title: 'Nueva contraseña' },
  { match: '/admin', title: 'Administración' },
  { match: '/professor/attendance', title: 'Asistencia' },
  { match: /^\/professor\/dojos\//, title: 'Escuela' },
  { match: '/professor', title: 'Panel del profesor' },
  { match: '/student', title: 'Panel del alumno' },
  { match: '/account', title: 'Cuenta' },
  { match: '/unauthorized', title: 'Sin permiso' },
  { match: /^\/dojos\/[^/]+\/attendance$/, title: 'Asistencia de la escuela' },
  { match: /^\/dojos\/[^/]+\/stats$/, title: 'Estadísticas de la escuela' },
  { match: /^\/dojos\/[^/]+\/finance$/, title: 'Contabilidad' },
  { match: /^\/dojos\/[^/]+\/consents$/, title: 'Autorizaciones de la escuela' },
  { match: /^\/dojos\/[^/]+\/horario$/, title: 'Horario semanal' },
  { match: /^\/dojos\/[^/]+\/seguimiento$/, title: 'Seguimiento de alumnos' },
  { match: /^\/dojos\/[^/]+\/grados$/, title: 'Requisitos por grado' },
  { match: /^\/dojos\/[^/]+\/torneos$/, title: 'Torneos' },
  { match: /^\/dojos\/[^/]+\/torneos\//, title: 'Torneo' },
  { match: /^\/dojos\/[^/]+\/libreta$/, title: 'Libreta de budo' },
  { match: /^\/dojos\/[^/]+\/planes-de-clase$/, title: 'Planes de clase' },
  { match: '/familia', title: 'Mi familia' },
  { match: /^\/diploma\//, title: 'Diploma' },
  { match: /^\/dojos\/[^/]+\/students\//, title: 'Detalle de alumno' },
  { match: /^\/dojos\/[^/]+\/contents\//, title: 'Contenido' },
  { match: '/marcadores', title: 'Marcadores de torneo' },
  { match: '/marca', title: 'Marca' },
  { match: '/', title: APP_TAGLINE },
];

export function useDocumentTitle(appName = APP_NAME) {
  const { pathname } = useLocation();

  useEffect(() => {
    const found = TITLES.find(item =>
      typeof item.match === 'string' ? item.match === pathname : item.match.test(pathname),
    );
    document.title = found ? `${found.title} · ${appName}` : appName;
  }, [pathname, appName]);
}
