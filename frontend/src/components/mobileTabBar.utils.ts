export type TabIconName =
  | 'home'
  | 'user'
  | 'dojo'
  | 'check'
  | 'settings'
  | 'book'
  | 'calendar'
  | 'medal'
  | 'users'
  | 'grid'
  | 'signature'
  | 'family'
  | 'chart'
  | 'wallet';

export type TabItem = {
  to: string;
  label: string;
  icon: TabIconName;
  match?: (pathname: string, hash?: string, search?: string) => boolean;
};

export type TabOptions = {
  /** Professor's current school; unlocks the per-school tabs. */
  dojoId?: string | null;
};

const hideTabBarPatterns = [
  /^\/dojos\/[^/]+\/contents\/[^/]+$/,
  /^\/dojos\/[^/]+\/students\/[^/]+$/,
  /^\/dojos\/[^/]+\/stats$/,
  /^\/dojos\/[^/]+\/exams$/,
  /^\/dojos\/[^/]+\/finance$/,
  /^\/dojos\/[^/]+\/mensualidades$/,
  /^\/dojos\/[^/]+\/pagina$/,
  /^\/dojos\/[^/]+\/plan$/,
  /^\/dojos\/[^/]+\/consents$/,
];

function queryParam(search: string | undefined, key: string) {
  const query = (search ?? '').startsWith('?') ? (search ?? '').slice(1) : search ?? '';
  return new URLSearchParams(query).get(key);
}

export function shouldHideTabBar(pathname: string, search = ''): boolean {
  if (queryParam(search, 'tatami') === '1' && /^\/dojos\/[^/]+\/attendance$/.test(pathname)) {
    return true;
  }
  return hideTabBarPatterns.some(pattern => pattern.test(pathname));
}

const ACCOUNT_TAB: TabItem = {
  to: '/account',
  label: 'Cuenta',
  icon: 'user',
  match: pathname => pathname === '/account',
};

const DOJO_TOOL_ROUTE =
  /^\/dojos\/[^/]+\/(horario|seguimiento|grados|torneos|libreta|planes-de-clase|exams|consents|finance|mensualidades|pagina|plan|stats|contents)(\/|$)/;

export const ADMIN_SECTIONS = ['catalog', 'users', 'content', 'billing', 'monitoring'] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function adminSectionFrom(search: string | undefined): AdminSection {
  const tab = queryParam(search, 'tab');
  return (ADMIN_SECTIONS as readonly string[]).includes(tab ?? '')
    ? (tab as AdminSection)
    : 'catalog';
}

export function getTabsForRole(role: string, options: TabOptions = {}): TabItem[] {
  if (role === 'STUDENT') {
    return [
      { to: '/student', label: 'Inicio', icon: 'home', match: pathname => pathname === '/student' },
      {
        to: '/student/material',
        label: 'Material',
        icon: 'book',
        match: pathname => pathname === '/student/material',
      },
      {
        to: '/student/clases',
        label: 'Clases',
        icon: 'calendar',
        match: pathname => pathname === '/student/clases',
      },
      {
        to: '/student/progreso',
        label: 'Progreso',
        icon: 'medal',
        match: pathname => pathname === '/student/progreso',
      },
      ACCOUNT_TAB,
    ];
  }

  if (role === 'GUARDIAN') {
    return [
      {
        to: '/familia',
        label: 'Familia',
        icon: 'family',
        match: (pathname, _hash, search) =>
          pathname === '/familia' && queryParam(search, 'ver') !== 'firmas',
      },
      {
        to: '/familia?ver=firmas',
        label: 'Firmas',
        icon: 'signature',
        match: (pathname, _hash, search) =>
          pathname === '/familia' && queryParam(search, 'ver') === 'firmas',
      },
      ACCOUNT_TAB,
    ];
  }

  if (role === 'PROFESSOR') {
    const dojoId = options.dojoId;
    if (!dojoId) {
      return [
        {
          to: '/professor',
          label: 'Escuelas',
          icon: 'dojo',
          match: pathname => pathname === '/professor' || pathname.startsWith('/professor/dojos/'),
        },
        {
          to: '/professor/attendance',
          label: 'Asistencia',
          icon: 'check',
          match: pathname =>
            pathname === '/professor/attendance' || /^\/dojos\/[^/]+\/attendance$/.test(pathname),
        },
        ACCOUNT_TAB,
      ];
    }

    const base = `/professor/dojos/${dojoId}`;
    return [
      { to: base, label: 'Inicio', icon: 'home', match: pathname => pathname === base },
      {
        to: `${base}/alumnos`,
        label: 'Alumnos',
        icon: 'users',
        match: pathname =>
          pathname === `${base}/alumnos` || /^\/dojos\/[^/]+\/students\//.test(pathname),
      },
      {
        to: `/dojos/${dojoId}/attendance`,
        label: 'Asistencia',
        icon: 'check',
        match: pathname =>
          pathname === '/professor/attendance' || /^\/dojos\/[^/]+\/attendance$/.test(pathname),
      },
      {
        to: `${base}/herramientas`,
        label: 'Escuela',
        icon: 'grid',
        match: pathname =>
          pathname === '/professor' ||
          pathname === `${base}/herramientas` ||
          pathname === `${base}/material` ||
          pathname === `${base}/eventos` ||
          DOJO_TOOL_ROUTE.test(pathname),
      },
      ACCOUNT_TAB,
    ];
  }

  if (role === 'ADMIN') {
    const section =
      (key: AdminSection | AdminSection[]) => (pathname: string, _hash?: string, search?: string) =>
        pathname === '/admin' &&
        ([] as AdminSection[]).concat(key).includes(adminSectionFrom(search));
    return [
      { to: '/admin', label: 'Catálogo', icon: 'dojo', match: section(['catalog', 'content']) },
      { to: '/admin?tab=users', label: 'Usuarios', icon: 'users', match: section('users') },
      { to: '/admin?tab=billing', label: 'Planes', icon: 'wallet', match: section('billing') },
      {
        to: '/admin?tab=monitoring',
        label: 'Monitoreo',
        icon: 'chart',
        match: section('monitoring'),
      },
      ACCOUNT_TAB,
    ];
  }

  return [];
}

export function isTabActive(tab: TabItem, pathname: string, hash = '', search = ''): boolean {
  return tab.match ? tab.match(pathname, hash, search) : pathname === tab.to;
}

/** Top-level screens show the brand instead of a back button. */
export function isRootPath(role: string, pathname: string, options: TabOptions = {}): boolean {
  if (pathname === '/account') return true;
  if (role === 'PROFESSOR' && pathname === '/professor') return true;
  return getTabsForRole(role, options).some(tab => tab.to.split(/[?#]/)[0] === pathname);
}

export function defaultRouteFor(role?: string): string {
  if (role === 'PROFESSOR') return '/professor';
  if (role === 'STUDENT') return '/student';
  if (role === 'GUARDIAN') return '/familia';
  if (role === 'ADMIN') return '/admin';
  return '/';
}

/** Where the back button goes when there is no in-app history (deep link or push notice). */
export function parentPathFor(role: string, pathname: string): string {
  const dojoTool = /^\/dojos\/([^/]+)\/torneos\/[^/]+$/.exec(pathname);
  if (dojoTool) return `/dojos/${dojoTool[1]}/torneos`;
  const dojoRoute = /^\/(?:professor\/)?dojos\/([^/]+)\/([^/]+)/.exec(pathname);
  if (dojoRoute && role === 'PROFESSOR') {
    const [, dojoId, section] = dojoRoute;
    const base = `/professor/dojos/${dojoId}`;
    if (section === 'students') return `${base}/alumnos`;
    if (section === 'contents') return `${base}/material`;
    if (section === 'attendance' || pathname.startsWith('/professor/')) return base;
    return `${base}/herramientas`;
  }
  if (dojoRoute && role === 'STUDENT' && dojoRoute[2] === 'contents') return '/student/material';
  if (pathname.startsWith('/student/')) return '/student';
  return defaultRouteFor(role);
}
