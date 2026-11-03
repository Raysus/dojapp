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
  /^\/dojos\/[^/]+\/configuracion$/,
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

const FAMILY_VIEWS = {
  inicio: ['resumen'],
  clases: ['clases', 'agenda', 'material'],
  progreso: ['progreso', 'evaluacion', 'informes'],
  gestiones: ['pagos', 'firmas', 'documentos', 'encuestas'],
} as const;

export function familyNavigationGroup(search = ''): keyof typeof FAMILY_VIEWS {
  const view = queryParam(search, 'ver') ?? 'resumen';
  return (Object.keys(FAMILY_VIEWS) as Array<keyof typeof FAMILY_VIEWS>).find(group =>
    (FAMILY_VIEWS[group] as readonly string[]).includes(view),
  ) ?? 'inicio';
}

/** Keep the selected child and school when changing family sections in either shell. */
export function tabDestination(tab: Pick<TabItem, 'to'>, pathname: string, search = ''): string {
  if (!pathname.startsWith('/familia') || !tab.to.startsWith('/familia')) return tab.to;
  const [path, query = ''] = tab.to.split('?');
  const target = new URLSearchParams(query);
  const current = new URLSearchParams(search);
  const familyContent = /^\/familia\/hijos\/([^/]+)\/dojos\/([^/]+)\//.exec(pathname);
  for (const key of ['hijo', 'dojo']) {
    const pathValue = familyContent?.[key === 'hijo' ? 1 : 2];
    let decodedPathValue = pathValue;
    try {
      if (pathValue) decodedPathValue = decodeURIComponent(pathValue);
    } catch {
      // A malformed deep link must not prevent the shell from rendering.
    }
    const value = current.get(key) ?? decodedPathValue;
    if (value) target.set(key, value);
  }
  return target.size ? `${path}?${target}` : path;
}

/** This selects links only; the authenticated role and permissions remain unchanged. */
export function navigationRoleFor(role: string, pathname: string): string {
  return pathname === '/familia' || pathname.startsWith('/familia/') ? 'GUARDIAN' : role;
}

function professorNavigationGroup(pathname: string): 'clases' | 'alumnos' | 'finanzas' | 'herramientas' {
  const route = /^\/dojos\/[^/]+\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  if (route) {
    const [, section, tool] = route;
    if (['attendance', 'horario', 'planes-de-clase', 'contents', 'exams', 'grados'].includes(section)) return 'clases';
    if (['students', 'inscripciones', 'importar-alumnos', 'seguimiento', 'consents'].includes(section)) return 'alumnos';
    if (['finance', 'mensualidades'].includes(section)) return 'finanzas';
    if (section === 'gestion') {
      if (tool === 'presupuestos') return 'finanzas';
      if (['documentos', 'seguimiento'].includes(tool)) return 'alumnos';
      if (['grupos', 'ciclos'].includes(tool)) return 'clases';
    }
  }
  if (/^\/professor\/dojos\/[^/]+\/(clases|material|eventos)$/.test(pathname) || pathname === '/professor/attendance') return 'clases';
  if (/^\/professor\/dojos\/[^/]+\/alumnos$/.test(pathname)) return 'alumnos';
  if (/^\/professor\/dojos\/[^/]+\/finanzas$/.test(pathname)) return 'finanzas';
  return 'herramientas';
}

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
        to: '/student/clases',
        label: 'Clases',
        icon: 'calendar',
        match: pathname => pathname === '/student/clases' || pathname === '/student/material' || /^\/dojos\/[^/]+\/contents\//.test(pathname),
      },
      {
        to: '/student/progreso',
        label: 'Progreso',
        icon: 'medal',
        match: pathname => pathname === '/student/progreso',
      },
      {
        to: '/student/gestiones',
        label: 'Gestiones',
        icon: 'grid',
        match: pathname => ['/student/gestiones', '/student/encuestas', '/student/autorizaciones', '/pago-mensualidad'].includes(pathname),
      },
    ];
  }

  if (role === 'GUARDIAN') {
    return [
      {
        to: '/familia',
        label: 'Inicio',
        icon: 'home',
        match: (pathname, _hash, search) =>
          pathname === '/familia' && familyNavigationGroup(search) === 'inicio',
      },
      {
        to: '/familia?ver=clases',
        label: 'Clases',
        icon: 'calendar',
        match: (pathname, _hash, search) =>
          (pathname === '/familia' && familyNavigationGroup(search) === 'clases') || /^\/familia\/hijos\//.test(pathname),
      },
      {
        to: '/familia?ver=progreso',
        label: 'Progreso',
        icon: 'medal',
        match: (pathname, _hash, search) => pathname === '/familia' && familyNavigationGroup(search) === 'progreso',
      },
      {
        to: '/familia?ver=pagos',
        label: 'Gestiones',
        icon: 'grid',
        match: (pathname, _hash, search) => (pathname === '/familia' && familyNavigationGroup(search) === 'gestiones') || pathname === '/pago-mensualidad',
      },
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
        to: `${base}/clases`,
        label: 'Clases',
        icon: 'calendar',
        match: pathname => professorNavigationGroup(pathname) === 'clases',
      },
      {
        to: `${base}/alumnos`,
        label: 'Alumnos',
        icon: 'users',
        match: pathname => professorNavigationGroup(pathname) === 'alumnos',
      },
      {
        to: `${base}/finanzas`,
        label: 'Finanzas',
        icon: 'wallet',
        match: pathname => professorNavigationGroup(pathname) === 'finanzas',
      },
      {
        to: `${base}/herramientas`,
        label: 'Más',
        icon: 'grid',
        match: pathname =>
          pathname !== base &&
          (/^\/(?:professor\/)?dojos\//.test(pathname) || pathname === '/professor') &&
          professorNavigationGroup(pathname) === 'herramientas',
      },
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
  return getTabsForRole(navigationRoleFor(role, pathname), options).some(tab => tab.to.split(/[?#]/)[0] === pathname);
}

export function defaultRouteFor(role?: string): string {
  if (role === 'PROFESSOR') return '/professor';
  if (role === 'STUDENT') return '/student';
  if (role === 'GUARDIAN') return '/familia';
  if (role === 'ADMIN') return '/admin';
  return '/';
}

/** Where the back button goes when there is no in-app history (deep link or push notice). */
export function parentPathFor(role: string, pathname: string, search = ''): string {
  if (pathname === '/academico' || pathname === '/gestion-delegada') return '/funciones';
  const setupRoute = /^\/dojos\/([^/]+)\/configuracion$/.exec(pathname);
  if (setupRoute && role === 'PROFESSOR') return `/professor/dojos/${setupRoute[1]}`;
  if (navigationRoleFor(role, pathname) === 'GUARDIAN' && pathname.startsWith('/familia/')) {
    return tabDestination({ to: '/familia?ver=material' }, pathname, search);
  }
  const dojoTool = /^\/dojos\/([^/]+)\/torneos\/[^/]+$/.exec(pathname);
  if (dojoTool) return `/dojos/${dojoTool[1]}/torneos`;
  const dojoRoute = /^\/(?:professor\/)?dojos\/([^/]+)\/([^/]+)/.exec(pathname);
  if (dojoRoute && role === 'PROFESSOR') {
    const [, dojoId, section] = dojoRoute;
    const base = `/professor/dojos/${dojoId}`;
    if (section === 'students') return `${base}/alumnos`;
    if (pathname.startsWith('/professor/')) return base;
    return `${base}/${professorNavigationGroup(pathname)}`;
  }
  if (dojoRoute && role === 'STUDENT' && dojoRoute[2] === 'contents') return '/student/material';
  if (role === 'STUDENT' && pathname === '/student/autorizaciones') return '/student/gestiones';
  if (pathname.startsWith('/student/')) return '/student';
  return defaultRouteFor(role);
}
