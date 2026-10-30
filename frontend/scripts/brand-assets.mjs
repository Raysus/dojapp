/** Web, native and social artwork derive from the approved belt mark. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const social = process.argv.includes('--social')
const mark = await fs.readFile(path.join(root, 'src/assets/brand-mark.svg'))
const revision = createHash('sha256').update(mark).digest('hex').slice(0, 10)
const ink = '#070806'
const outputs = new Map()
const symbol = mark.toString().replace(/\s*<rect width="64" height="64"[^>]*\/>/, '')
outputs.set('public/brand/symbol.svg', Buffer.from(symbol))
const png = size => sharp(mark).resize(size, size).flatten({ background: ink }).png().toBuffer()
outputs.set('public/brand/mark.svg', mark)
outputs.set('public/brand/mark-on-gi.svg', Buffer.from(mark.toString().replace('#070806', '#f3efe6').replace('#e0b45a', '#070806')))
outputs.set('public/brand/icon.png', await png(1024))
outputs.set('resources/icon.png', await png(1024))
for (const size of [48, 72, 96, 128, 192, 256, 512]) {
  const data = await sharp(mark).resize(size, size).flatten({ background: ink }).webp({ lossless: true }).toBuffer()
  for (const dir of ['icons', 'public/icons', 'public/icons/icons']) outputs.set(`${dir}/icon-${size}.webp`, data)
}
for (const size of [192, 512]) outputs.set(`public/icons/icon-${size}.png`, await png(size))
outputs.set('public/icons/apple-touch-icon.png', await png(180))

async function splash(width, height) {
  const size = Math.round(Math.min(width, height) * .3)
  return sharp({ create: { width, height, channels: 3, background: ink } })
    .composite([{ input: await png(size), gravity: 'centre' }]).png().toBuffer()
}
outputs.set('resources/splash.png', await splash(2732, 2732))
async function walk(dir) {
  const entries = await fs.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])
  const files = []
  for (const entry of entries) {
    const name = `${dir}/${entry.name}`
    if (entry.isDirectory()) files.push(...await walk(name))
    else files.push(name)
  }
  return files
}
for (const file of [...await walk('android/app/src/main/res'), ...await walk('ios/App/App/Assets.xcassets/Splash.imageset')]) {
  if (!/\/splash[^/]*\.png$/.test(file)) continue
  const { width, height } = await sharp(path.join(root, file)).metadata()
  outputs.set(file, await splash(width, height))
}
const iosIcon = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
if (await fs.access(path.join(root, iosIcon)).then(() => true, () => false)) outputs.set(iosIcon, await png(1024))

// Both adaptive launchers and legacy launchers use the same approved paths.
const paths = [...symbol.matchAll(/<path d="([^"]+)"/g)].map(match => match[1])
if (paths.length !== 6) throw new Error('Revisar los seis pliegues del cinturón oficial.')
const vector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:translateX="21.688" android:translateY="19.84" android:scaleX="0.05152" android:scaleY="0.05152">
${paths.map(d => `    <path android:fillColor="#e0b45a" android:pathData="${d}"/>`).join('\n')}
  </group>
</vector>\n`
for (const dir of ['drawable', 'drawable-v24']) {
  const file = `android/app/src/main/res/${dir}/ic_launcher_foreground.xml`
  if (await fs.access(path.join(root, file)).then(() => true, () => false)) outputs.set(file, Buffer.from(vector))
}
for (const file of await walk('android/app/src/main/res')) {
  if (!/\/mipmap-[^/]+\/ic_launcher(?:_round|_foreground)?\.png$/.test(file)) continue
  const { width } = await sharp(path.join(root, file)).metadata()
  if (file.endsWith('_foreground.png')) {
    const foreground = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><g transform="translate(21.688 19.84) scale(.05152)" fill="#e0b45a">${paths.map(d => `<path d="${d}"/>`).join('')}</g></svg>`
    outputs.set(file, await sharp(Buffer.from(foreground)).resize(width, width).png().toBuffer())
  } else outputs.set(file, await png(width))
}

if (await fs.access(path.join(root, '../deploy/mantenedor')).then(() => true, () => false)) outputs.set('../deploy/mantenedor/mark.svg', mark)
for (const file of await walk('public/descargas/marcadores')) {
  if (!file.endsWith('.html')) continue
  const source = await fs.readFile(path.join(root, file), 'utf8')
  const body = mark.toString().replace(/<svg[^>]*>/, '').replace('</svg>', '')
  const updated = source.replace(/(<svg[^>]*viewBox="0 0 64 64"[^>]*>)[\s\S]*?<\/svg>/g, (_, open) => `${open}${body}</svg>`)
    .replace(/href="data:image\/svg\+xml,[^"]+"/g, `href="data:image/svg+xml,${encodeURIComponent(mark.toString())}"`)
  outputs.set(file, Buffer.from(updated))
}

// Typography is outlined: no system fonts or Fontconfig are required in Docker.
const embedded = `data:image/svg+xml;base64,${mark.toString('base64')}`
const share = await fs.readFile(path.join(root, 'src/assets/brand-share.svg'), 'utf8')
outputs.set('public/brand/og.png', await sharp(Buffer.from(share.replace('__BRAND_MARK__', embedded))).png().toBuffer())

// Downloadable social assets have outlined type and no font dependency.
if (social) {
const lockup = await fs.readFile(path.join(root, 'src/assets/brand-lockup.svg'), 'utf8')
const plain = await fs.readFile(path.join(root, 'src/assets/brand-lockup-plain.svg'), 'utf8')
function art(template, color, background, width, height) {
  const colored = symbol.replaceAll('#e0b45a', color)
  const src = template.replaceAll('#f3efe6', color).replace('__BRAND_MARK__', `data:image/svg+xml;base64,${Buffer.from(colored).toString('base64')}`)
  let pipeline = sharp(Buffer.from(src)).resize(width, height, { fit: 'contain', background: background || '#00000000' })
  if (background) pipeline = pipeline.flatten({ background })
  return pipeline.png().toBuffer()
}
for (const [name, color, bg, template] of [
  ['logo-oscuro', '#f3efe6', ink, lockup], ['logo-claro', ink, '#f3efe6', lockup],
  ['logo-oscuro-sin-lema', '#f3efe6', ink, plain],
  ['logo-transparente-para-fondo-claro', ink, null, lockup],
  ['logo-transparente-para-fondo-oscuro', '#f3efe6', null, lockup],
]) outputs.set(`public/brand/redes/${name}.png`, await art(template, color, bg, 1600, 480))
for (const [name, color] of [['dorado', '#e0b45a'], ['negro', ink], ['blanco', '#ffffff']]) {
  outputs.set(`public/brand/redes/simbolo-${name}.png`, await sharp(Buffer.from(symbol.replaceAll('#e0b45a', color))).resize(2048, 2048).png().toBuffer())
}
for (const [name, color, bg] of [['oscuro', '#e0b45a', ink], ['claro', ink, '#f3efe6']]) {
  const profile = symbol.replaceAll('#e0b45a', color).replace('fill="none">', `fill="none"><rect width="64" height="64" fill="${bg}"/>`)
  outputs.set(`public/brand/redes/perfil-${name}.png`, await sharp(Buffer.from(profile)).resize(1080, 1080).png().toBuffer())
}
for (const [name, width, height] of [['facebook', 1640, 624], ['linkedin', 1584, 396], ['x', 1500, 500], ['youtube', 2560, 1440]]) {
  // YouTube keeps the lockup within its central safe area on all devices.
  const data = await art(lockup, '#f3efe6', ink, name === 'youtube' ? 1400 : Math.round(width * .78), name === 'youtube' ? 390 : Math.round(height * .78))
  outputs.set(`public/brand/redes/portada-${name}.png`, await sharp({ create: { width, height, channels: 3, background: ink } }).composite([{ input: data, gravity: 'centre' }]).png().toBuffer())
}
}

const manifestPath = path.join(root, 'public/manifest.webmanifest')
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
for (const icon of manifest.icons) icon.src = icon.src.split('?')[0] + `?v=${revision}`
outputs.set('public/manifest.webmanifest', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'))
const html = await fs.readFile(path.join(root, 'index.html'), 'utf8')
outputs.set('index.html', Buffer.from(html.replace(/(\/brand\/(?:mark\.svg|og\.png)|\/icons\/apple-touch-icon\.png)(?:\?v=[a-zA-Z0-9-]+)?/g, `$1?v=${revision}`)))
let stale = 0
for (const [file, data] of outputs) {
  const target = path.join(root, file)
  if (check) {
    const current = await fs.readFile(target).catch(() => Buffer.alloc(0))
    if (!current.equals(data)) { console.error(`Recurso desactualizado: ${file}`); stale++ }
  } else {
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, data)
  }
}
if (stale) throw new Error('Ejecuta npm run brand:generate para sincronizar la marca.')
console.log(`Marca ${revision}: ${outputs.size} recursos ${check ? 'verificados' : 'generados'}.`)
