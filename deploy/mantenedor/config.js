export const MANTENEDOR = {
  /** Public Dojirapp API origin (CORS allowlisted). Not same-origin — keeps Basic auth off the JWT API. */
  apiOrigin: 'http://dojirapp.192.141.169.43.sslip.io',
  sites: [
    {
      id: 'dojirapp',
      name: 'Dojirapp',
      kicker: 'Producto',
      blurb: 'Lista, asistencia, examen, material y caja.',
      site: 'http://dojirapp.192.141.169.43.sslip.io',
      panel: 'http://dojirapp.192.141.169.43.sslip.io/login',
      panelLabel: 'Entrar a la app',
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
      panel: 'https://oikkaisshinryuchile.com/admin',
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
      panel: 'https://isshinryutemuco.cl/admin',
      panelLabel: 'Panel de noticias',
      probes: [{ label: 'Sitio', url: '/probe/isshin/api/health' }],
      news: '/probe/isshin/api/news',
    },
  ],
}
