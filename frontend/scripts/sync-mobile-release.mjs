import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const versionPath = path.join(root, 'mobile-version.json')
const version = JSON.parse(fs.readFileSync(versionPath, 'utf8'))

if (typeof version.version !== 'string' || !Number.isInteger(version.versionCode)) {
  throw new Error('mobile-version.json necesita version (texto) y versionCode (entero)')
}

const release = {
  version: version.version,
  versionCode: version.versionCode,
  notes: typeof version.notes === 'string' ? version.notes : '',
  apkPath: '/descargas/dojirapp.apk',
  webBuild: version.version,
}

fs.writeFileSync(
  path.join(root, 'public', 'mobile-release.json'),
  `${JSON.stringify(release, null, 2)}\n`,
)

const sw = fs.readFileSync(path.join(root, 'scripts', 'service-worker.js'), 'utf8')
  .replaceAll('__VERSION_CODE__', String(release.versionCode))
  .replaceAll('__VERSION__', release.version)

fs.writeFileSync(path.join(root, 'public', 'sw.js'), sw)

const gradlePath = path.join(root, 'android', 'app', 'build.gradle')
if (fs.existsSync(gradlePath)) {
  const gradle = fs
    .readFileSync(gradlePath, 'utf8')
    .replace(/versionCode\s+\d+/, `versionCode ${release.versionCode}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${release.version}"`)
  fs.writeFileSync(gradlePath, gradle)
}

const pbxPath = path.join(root, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj')
if (fs.existsSync(pbxPath)) {
  const pbx = fs
    .readFileSync(pbxPath, 'utf8')
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${release.version};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${release.versionCode};`)
  fs.writeFileSync(pbxPath, pbx)
}
