/** All brand artwork derives from the mark shipped in the Android APK. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const mark = await fs.readFile(path.join(root, 'src/assets/brand-mark.svg'))
const revision = createHash('sha256').update(mark).digest('hex').slice(0, 10)
const ink = '#070806'
const outputs = new Map()
const png = size => sharp(mark).resize(size, size).flatten({ background: ink }).png().toBuffer()
for (const name of ['mark.svg', 'mark-on-gi.svg']) outputs.set(`public/brand/${name}`, mark)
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

// Typography is outlined: no system fonts or Fontconfig are required in Docker.
const embedded = `data:image/svg+xml;base64,${mark.toString('base64')}`
const share = await fs.readFile(path.join(root, 'src/assets/brand-share.svg'), 'utf8')
outputs.set('public/brand/og.png', await sharp(Buffer.from(share.replace('__BRAND_MARK__', embedded))).png().toBuffer())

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
