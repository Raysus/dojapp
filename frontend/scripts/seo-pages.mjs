import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://dojirapp.cl'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const guides = JSON.parse(fs.readFileSync(path.join(root, 'src/help/guides.json'), 'utf8'))

/** Public routes: each one gets dist/<file>.html with its own title, description and canonical. */
export const PAGES = [
  {
    route: '/',
    title: 'Dojirapp · Tu escuela en una app',
    description:
      'Dojirapp para profesores e instructores de artes marciales: registra asistencia, pagos y avances en una app. Menos planillas de Excel, más tiempo para enseñar.',
    priority: '1.0',
  },
  {
    route: '/planes',
    title: 'Planes y precios · Dojirapp',
    description:
      'Planes de Dojirapp según cuántos alumnos tiene tu escuela. Todo incluido, valores mensuales y un plan gratis para probar.',
    priority: '0.9',
  },
  {
    route: '/crear-escuela',
    title: 'Crea tu escuela · Dojirapp',
    description:
      'Crea la cuenta de tu escuela de artes marciales en Dojirapp en un minuto. Empieza gratis o elige un plan y págalo con Mercado Pago.',
    priority: '0.8',
  },
  {
    route: '/ayuda',
    title: 'Ayuda y guías · Dojirapp',
    description:
      'Guías paso a paso para poner en marcha tu escuela en Dojirapp: horario, mensualidades, alumnos, lista, exámenes y más.',
    priority: '0.7',
  },
  ...guides.map(guide => ({
    route: `/ayuda/${guide.slug}`,
    title: `${guide.title} · Ayuda Dojirapp`,
    description: guide.summary,
    priority: '0.5',
  })),
  {
    route: '/soporte',
    title: 'Soporte · Dojirapp',
    description:
      'Cómo pedir ayuda a Dojirapp, horario de atención, tiempos de respuesta por plan y meta de disponibilidad.',
    priority: '0.5',
  },
  {
    route: '/instalar',
    title: 'Instalar la app · Dojirapp',
    description: 'Cómo instalar Dojirapp en tu teléfono, Android o iPhone, paso a paso.',
    priority: '0.6',
  },
  {
    route: '/privacidad',
    title: 'Política de privacidad · Dojirapp',
    description:
      'Qué datos guarda Dojirapp, para qué, quién los ve y cómo pedir verlos, corregirlos o borrarlos (Ley 19.628 y Ley 21.719).',
    priority: '0.4',
  },
  {
    route: '/privacy',
    canonical: '/privacidad',
    title: 'Política de privacidad · Dojirapp',
    description:
      'Qué datos guarda Dojirapp, para qué, quién los ve y cómo pedir verlos, corregirlos o borrarlos (Ley 19.628 y Ley 21.719).',
    sitemap: false,
  },
  {
    route: '/terminos',
    title: 'Términos de uso · Dojirapp',
    description: 'Condiciones para usar Dojirapp como escuela, profesor, alumno o apoderado.',
    priority: '0.4',
  },
  {
    route: '/cookies',
    title: 'Cookies y almacenamiento local · Dojirapp',
    description: 'Qué guarda Dojirapp en tu dispositivo al usar la app y para qué.',
    priority: '0.3',
  },
  {
    route: '/autorizaciones',
    title: 'Autorizaciones y consentimientos · Dojirapp',
    description:
      'Autorizaciones de participación en el dojo, lesiones y riesgos de la práctica, y fotografía y uso de imagen. Requisitos y respuestas de alumnos y apoderados.',
    priority: '0.3',
  },
  {
    route: '/acuerdo-dojo',
    title: 'Acuerdo escuela y encargado · Dojirapp',
    description:
      'Roles entre cada escuela (responsable de los datos) y Dojirapp (encargado técnico), según la Ley 21.719.',
    priority: '0.3',
  },
  {
    route: '/marca',
    title: 'Marca · Dojirapp',
    description: 'Logo, colores y tipografías de Dojirapp.',
    priority: '0.2',
  },
]

const escape = value =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setMeta(html, attr, key, value) {
  const pattern = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`)
  if (!pattern.test(html)) throw new Error(`index.html no tiene <meta ${attr}="${key}">`)
  return html.replace(pattern, `<meta ${attr}="${key}" content="${escape(value)}" />`)
}

export function pageHtml(template, page) {
  const url = `${SITE}${page.canonical ?? page.route}`
  let html = template
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escape(page.title)}</title>`)
  html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />`)
  html = setMeta(html, 'name', 'description', page.description)
  html = setMeta(html, 'property', 'og:url', url)
  html = setMeta(html, 'property', 'og:title', page.title)
  html = setMeta(html, 'property', 'og:description', page.description)
  html = setMeta(html, 'name', 'twitter:title', page.title)
  html = setMeta(html, 'name', 'twitter:description', page.description)
  return html
}

const SHARE_TAGS = [
  /<title>[^<]*<\/title>/,
  /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
  ...[
    ['name', 'description'],
    ['property', 'og:url'],
    ['property', 'og:title'],
    ['property', 'og:description'],
    ['name', 'twitter:title'],
    ['name', 'twitter:description'],
  ].map(([attr, key]) => new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`)),
]

/**
 * Shell for /e/:slug. nginx (ssi on) swaps the include for the school's own tags from the API,
 * or prints the stub when the API is down.
 */
export function schoolHtml(template) {
  let html = template
  for (const pattern of SHARE_TAGS) {
    if (!pattern.test(html)) throw new Error(`index.html no tiene ${pattern}`)
    html = html.replace(pattern, '')
  }
  html = html.replace(/\n\s*\n/g, '\n')
  const stub = [
    '<title>Escuela · Dojirapp</title>',
    '<meta name="robots" content="noindex" />',
    '<meta property="og:title" content="Escuela · Dojirapp" />',
  ].join('')
  const ssi =
    `<!--# block name="meta" -->${stub}<!--# endblock -->\n` +
    '    <!--# include virtual="/__school-meta/$school_slug" stub="meta" -->'
  const charset = /<meta charset="UTF-8"\s*\/?>/
  if (!charset.test(html)) throw new Error('index.html no tiene <meta charset>')
  return html.replace(charset, match => `${match}\n    ${ssi}`)
}

export function sitemapXml(pages, lastmod) {
  const urls = pages
    .filter(page => page.sitemap !== false)
    .map(
      page =>
        `  <url>\n    <loc>${SITE}${page.route}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${page.priority}</priority>\n  </url>`,
    )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  for (const page of PAGES) {
    const file = page.route === '/' ? 'index.html' : `${page.route.slice(1)}.html`
    fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true })
    fs.writeFileSync(path.join(dist, file), pageHtml(template, page))
  }
  fs.writeFileSync(path.join(dist, 'e.html'), schoolHtml(template))
  const lastmod = new Date().toISOString().slice(0, 10)
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapXml(PAGES, lastmod))
  console.log(`seo-pages: ${PAGES.length} páginas y sitemap.xml`)
}
