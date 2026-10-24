export const MANTENEDOR = {
  sites: [
    {
      id: 'dojirapp',
      name: 'Dojirapp',
      kicker: 'Producto',
      blurb: 'Lista, asistencia, examen, material y caja.',
      site: 'https://dojirapp.cl',
      panel: '/app?tab=usuarios',
      panelLabel: 'Administrar Dojirapp',
      probes: [
        { label: 'App', url: '/probe/dojirapp/health' },
        { label: 'Base', url: '/probe/dojirapp/health/db' },
      ],
    },
    {
      id: 'oikka',
      name: 'OIKKA Chile',
      kicker: 'Asociación',
      blurb: 'Sitio de la organización. Noticias desde el panel.',
      site: 'https://oikkaisshinryuchile.com',
      panel: '/sso/oikka',
      panelLabel: 'Panel de noticias',
      probes: [{ label: 'Sitio', url: '/probe/oikka/api/health' }],
      news: '/probe/oikka/api/news',
    },
    {
      id: 'isshin',
      name: 'Isshin Akira',
      kicker: 'Dojo · Temuco',
      blurb: 'Sitio de la escuela. Noticias desde el panel.',
      site: 'https://isshinryutemuco.cl',
      panel: '/sso/isshin',
      panelLabel: 'Panel de noticias',
      probes: [{ label: 'Sitio', url: '/probe/isshin/api/health' }],
      news: '/probe/isshin/api/news',
    },
  ],
}
