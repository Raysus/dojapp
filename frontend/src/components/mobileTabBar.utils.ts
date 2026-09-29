export type TabItem = {
  to: string;
  label: string;
  icon: 'home' | 'user' | 'dojo' | 'check' | 'settings';
  match?: (pathname: string, hash?: string) => boolean;
};

const hideTabBarPatterns = [
  /^\/dojos\/[^/]+\/contents\/[^/]+$/,
  /^\/dojos\/[^/]+\/students\/[^/]+$/,
  /^\/dojos\/[^/]+\/stats$/,
  /^\/dojos\/[^/]+\/exams$/,
  /^\/dojos\/[^/]+\/finance$/,
  /^\/dojos\/[^/]+\/consents$/,
];

export function shouldHideTabBar(pathname: string, search = ''): boolean {
  const query = search.startsWith('?') ? search.slice(1) : search;
  if (
    new URLSearchParams(query).get('tatami') === '1' &&
    /^\/dojos\/[^/]+\/attendance$/.test(pathname)
  ) {
    return true;
  }
  return hideTabBarPatterns.some(pattern => pattern.test(pathname));
}

export function getTabsForRole(role: string): TabItem[] {
  if (role === 'STUDENT') {
    return [
      {
        to: '/student',
        label: 'Inicio',
        icon: 'home',
        match: (pathname, hash) =>
          pathname === '/student' && hash !== '#material' && hash !== '#examen',
      },
      {
        to: '/student#material',
        label: 'Material',
        icon: 'dojo',
        match: (pathname, hash) => pathname === '/student' && hash === '#material',
      },
      {
        to: '/student#examen',
        label: 'Examen',
        icon: 'check',
        match: (pathname, hash) => pathname === '/student' && hash === '#examen',
      },
      {
        to: '/student/autorizaciones',
        label: 'Firmas',
        icon: 'settings',
        match: pathname => pathname.startsWith('/student/autorizaciones'),
      },
      { to: '/account', label: 'Cuenta', icon: 'user' },
    ];
  }

  if (role === 'GUARDIAN') {
    return [
      { to: '/familia', label: 'Familia', icon: 'home' },
      { to: '/account', label: 'Cuenta', icon: 'user' },
    ];
  }

  if (role === 'PROFESSOR') {
    return [
      {
        to: '/professor',
        label: 'Escuelas',
        icon: 'dojo',
        match: pathname =>
          pathname === '/professor' || pathname.startsWith('/professor/dojos/'),
      },
      {
        to: '/professor/attendance',
        label: 'Asistencia',
        icon: 'check',
        match: pathname =>
          pathname === '/professor/attendance' ||
          /^\/dojos\/[^/]+\/attendance$/.test(pathname),
      },
      { to: '/account', label: 'Cuenta', icon: 'user' },
    ];
  }

  if (role === 'ADMIN') {
    return [
      { to: '/admin', label: 'Admin', icon: 'settings' },
      { to: '/account', label: 'Cuenta', icon: 'user' },
    ];
  }

  return [];
}
