import { PrismaClient, DojoRole, UserRole, ContentType } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import { BILLING_PLANS, DEFAULT_PLAN_SLUG } from '../src/billing/plans.catalog'

const prisma = new PrismaClient()

async function getOrCreateStyle() {
  return prisma.style.upsert({
    where: { name: 'Shotokan' },
    update: {},
    create: {
      name: 'Shotokan',
      description: 'Estilo tradicional de karate japonés',
    },
  })
}

async function getOrCreateGrade(styleId: string, order: number, name: string) {
  const existing = await prisma.grade.findFirst({
    where: { styleId, order },
  })
  if (existing) return existing

  return prisma.grade.create({
    data: { styleId, order, name },
  })
}

async function getOrCreateDojo(styleId: string) {
  const existing = await prisma.dojo.findFirst({
    where: { name: 'Dojo Central' },
  })
  if (existing) {
    if (!existing.slug) {
      return prisma.dojo.update({
        where: { id: existing.id },
        data: { slug: 'dojo-central' },
      })
    }
    return existing
  }

  return prisma.dojo.create({
    data: { name: 'Dojo Central', slug: 'dojo-central', styleId },
  })
}

async function upsertUser(email: string, name: string, role: UserRole, hashedPassword: string) {
  // Never reset passwords on update — production re-seeds must not revive known demo creds.
  return prisma.user.upsert({
    where: { email },
    update: {
      name,
      role,
    },
    create: {
      email,
      password: hashedPassword,
      name,
      role,
    },
  })
}

async function upsertMembership(userId: string, dojoId: string, role: DojoRole) {
  return prisma.dojoMembership.upsert({
    where: { userId_dojoId: { userId, dojoId } },
    update: { role },
    create: { userId, dojoId, role },
  })
}

async function upsertStudentGrade(userId: string, dojoId: string, gradeId: string) {
  return prisma.studentGrade.upsert({
    where: { userId_dojoId: { userId, dojoId } },
    update: { gradeId },
    create: { userId, dojoId, gradeId },
  })
}

async function ensureContent(params: {
  title: string
  type: ContentType
  styleId: string
  createdById: string
  gradeId?: string | null
  url?: string | null
  body?: string | null
}) {
  const gradeId = params.gradeId ?? null
  const existing = await prisma.content.findFirst({
    where: {
      title: params.title,
      styleId: params.styleId,
      gradeId,
    },
  })

  const data = {
    title: params.title,
    type: params.type,
    styleId: params.styleId,
    gradeId,
    createdById: params.createdById,
    url: params.url ?? null,
    body: params.body ?? null,
  }

  if (existing) {
    return prisma.content.update({
      where: { id: existing.id },
      data: {
        type: data.type,
        url: data.url,
        body: data.body,
        createdById: data.createdById,
      },
    })
  }

  return prisma.content.create({ data })
}

async function getOrCreateOrganization() {
  return prisma.organization.upsert({
    where: { slug: 'oikka' },
    update: {
      name: 'OIKKA Chile',
      fullName: 'Okinawa Isshin Ryu Karate Kobudo Association',
    },
    create: {
      slug: 'oikka',
      name: 'OIKKA Chile',
      fullName: 'Okinawa Isshin Ryu Karate Kobudo Association',
    },
  })
}

async function getOrCreateIsshinryu() {
  return prisma.style.upsert({
    where: { name: 'Isshinryu' },
    update: {},
    create: {
      name: 'Isshinryu',
      description: 'Karate-kobudo de Okinawa, OIKKA Chile',
    },
  })
}

async function getOrCreateNamedDojo(params: {
  slug: string
  name: string
  styleId: string
  organizationId: string
}) {
  const bySlug = await prisma.dojo.findUnique({ where: { slug: params.slug } })
  if (bySlug) {
    return prisma.dojo.update({
      where: { id: bySlug.id },
      data: {
        name: params.name,
        styleId: params.styleId,
        organizationId: params.organizationId,
      },
    })
  }

  const byName = await prisma.dojo.findFirst({ where: { name: params.name } })
  if (byName) {
    return prisma.dojo.update({
      where: { id: byName.id },
      data: {
        slug: params.slug,
        styleId: params.styleId,
        organizationId: params.organizationId,
      },
    })
  }

  return prisma.dojo.create({
    data: {
      slug: params.slug,
      name: params.name,
      styleId: params.styleId,
      organizationId: params.organizationId,
    },
  })
}

async function upsertChannel(params: {
  slug: string
  name: string
  organizationId?: string | null
  dojoId?: string | null
  authWeb: boolean
  authNativeApp: boolean
  shopEnabled: boolean
  layoutHint: 'DESKTOP_FIRST' | 'MOBILE_FIRST'
  tagline: string
}) {
  return prisma.channel.upsert({
    where: { slug: params.slug },
    update: {
      name: params.name,
      organizationId: params.organizationId ?? null,
      dojoId: params.dojoId ?? null,
      authWeb: params.authWeb,
      authNativeApp: params.authNativeApp,
      shopEnabled: params.shopEnabled,
      layoutHint: params.layoutHint,
      tagline: params.tagline,
    },
    create: {
      slug: params.slug,
      name: params.name,
      organizationId: params.organizationId ?? null,
      dojoId: params.dojoId ?? null,
      authWeb: params.authWeb,
      authNativeApp: params.authNativeApp,
      shopEnabled: params.shopEnabled,
      shopCurrency: 'CLP',
      layoutHint: params.layoutHint,
      tagline: params.tagline,
    },
  })
}

async function upsertProduct(params: {
  slug: string
  name: string
  description: string
  organizationId?: string | null
  dojoId?: string | null
  featured: boolean
  priceCents: number
}) {
  return prisma.product.upsert({
    where: { slug: params.slug },
    update: {
      name: params.name,
      description: params.description,
      organizationId: params.organizationId ?? null,
      dojoId: params.dojoId ?? null,
      featured: params.featured,
      active: true,
      priceCents: params.priceCents,
      currency: 'CLP',
      visibility: 'PUBLIC',
    },
    create: {
      slug: params.slug,
      name: params.name,
      description: params.description,
      organizationId: params.organizationId ?? null,
      dojoId: params.dojoId ?? null,
      featured: params.featured,
      active: true,
      priceCents: params.priceCents,
      currency: 'CLP',
      visibility: 'PUBLIC',
    },
  })
}

async function seedBilling() {
  for (const plan of BILLING_PLANS) {
    await prisma.billingPlan.upsert({
      where: { id: plan.id },
      update: {
        slug: plan.slug,
        name: plan.name,
        description: plan.description,
        maxActiveStudents: plan.maxActiveStudents,
        priceCents: plan.priceCents,
        requiresQuote: plan.requiresQuote,
        highlighted: plan.highlighted,
        sortOrder: plan.sortOrder,
        features: [...plan.features],
        active: true,
        currency: 'CLP',
      },
      create: {
        id: plan.id,
        slug: plan.slug,
        name: plan.name,
        description: plan.description,
        maxActiveStudents: plan.maxActiveStudents,
        priceCents: plan.priceCents,
        requiresQuote: plan.requiresQuote,
        highlighted: plan.highlighted,
        sortOrder: plan.sortOrder,
        features: [...plan.features],
        active: true,
        currency: 'CLP',
      },
    })
  }

  const defaultPlan = await prisma.billingPlan.findUnique({
    where: { slug: DEFAULT_PLAN_SLUG },
    select: { id: true },
  })
  if (!defaultPlan) return

  const dojos = await prisma.dojo.findMany({ select: { id: true } })
  for (const dojo of dojos) {
    await prisma.dojoSubscription.upsert({
      where: { dojoId: dojo.id },
      update: {},
      create: {
        dojoId: dojo.id,
        planId: defaultPlan.id,
      },
    })
  }
}

async function seedPlatformCatalog() {
  const organization = await getOrCreateOrganization()
  const isshinryu = await getOrCreateIsshinryu()
  const temuco = await getOrCreateNamedDojo({
    slug: 'isshin-akira-temuco',
    name: 'Isshin Akira Kan',
    styleId: isshinryu.id,
    organizationId: organization.id,
  })
  const losAngeles = await getOrCreateNamedDojo({
    slug: 'bushin-kan-los-angeles',
    name: 'Dojo Bushin Kan',
    styleId: isshinryu.id,
    organizationId: organization.id,
  })

  await upsertChannel({
    slug: 'oikka-web',
    name: 'OIKKA Chile web',
    organizationId: organization.id,
    authWeb: true,
    authNativeApp: false,
    shopEnabled: true,
    layoutHint: 'DESKTOP_FIRST',
    tagline: 'Asociación Isshin Ryu en Chile',
  })
  await upsertChannel({
    slug: 'temuco-web',
    name: 'Isshin Akira web',
    dojoId: temuco.id,
    authWeb: true,
    authNativeApp: false,
    shopEnabled: true,
    layoutHint: 'DESKTOP_FIRST',
    tagline: 'Dojo Isshin Akira · Temuco',
  })
  await upsertChannel({
    slug: 'dojapp-android',
    name: 'Dojirapp Android',
    dojoId: temuco.id,
    authWeb: true,
    authNativeApp: true,
    shopEnabled: false,
    layoutHint: 'MOBILE_FIRST',
    tagline: 'Asistencia y grados',
  })

  await upsertProduct({
    slug: 'gi-isshin-akira',
    name: 'Gi Isshin Akira',
    description: 'Kimono del dojo Isshin Akira Temuco',
    organizationId: organization.id,
    dojoId: temuco.id,
    featured: false,
    priceCents: 45_000,
  })
  await upsertProduct({
    slug: 'seminario-oikka-2026',
    name: 'Seminario OIKKA 2026',
    description: 'Seminario nacional de la asociación. Visible en Temuco si está destacado.',
    organizationId: organization.id,
    dojoId: null,
    featured: true,
    priceCents: 25_000,
  })

  return { organization, temuco, losAngeles }
}

async function main() {
  const DEFAULT_PASSWORD_HASH = await bcrypt.hash('123456', 10)

  // STYLE
  const shotokan = await getOrCreateStyle()

  // GRADES (sin @@unique, se maneja con findFirst)
  const white = await getOrCreateGrade(shotokan.id, 1, 'Cinturón Blanco')
  const yellow = await getOrCreateGrade(shotokan.id, 2, 'Cinturón Amarillo')

  // DOJO
  const dojo = await getOrCreateDojo(shotokan.id)

  // USERS
  const admin = await upsertUser('admin@dojo.cl', 'Administrador', UserRole.ADMIN, DEFAULT_PASSWORD_HASH)
  const sensei = await upsertUser('sensei@dojo.cl', 'Sensei Juan', UserRole.PROFESSOR, DEFAULT_PASSWORD_HASH)
  const alumno = await upsertUser('alumno@dojo.cl', 'Pedro', UserRole.STUDENT, DEFAULT_PASSWORD_HASH)

  // MEMBERSHIPS
  await upsertMembership(sensei.id, dojo.id, DojoRole.PROFESSOR)
  await upsertMembership(alumno.id, dojo.id, DojoRole.STUDENT)

  // STUDENT GRADE (ojo: userId, no studentId)
  await upsertStudentGrade(alumno.id, dojo.id, white.id)

  // OPTIONAL: UserStyle (si tu app lo usa)
  // Mantengo coherencia: alumno asociado al estilo + grade actual
  await prisma.userStyle.upsert({
    where: { userId_styleId: { userId: alumno.id, styleId: shotokan.id } },
    update: { gradeId: white.id },
    create: { userId: alumno.id, styleId: shotokan.id, gradeId: white.id },
  })

  // CONTENT demo — PDF, video, texto y enlace (visibles para cinturón blanco)
  await ensureContent({
    title: 'Historia del Shotokan',
    type: ContentType.PDF,
    styleId: shotokan.id,
    gradeId: white.id,
    createdById: sensei.id,
    url: '/demo/historia-shotokan.pdf',
  })

  await ensureContent({
    title: 'Reglamento del Dojo (PDF)',
    type: ContentType.PDF,
    styleId: shotokan.id,
    gradeId: null,
    createdById: sensei.id,
    url: '/demo/reglamento-dojo.pdf',
  })

  await ensureContent({
    title: 'Kihon Básico',
    type: ContentType.VIDEO,
    styleId: shotokan.id,
    gradeId: white.id,
    createdById: sensei.id,
    url: 'https://www.youtube.com/watch?v=q1Rg8rUpjjw',
  })

  await ensureContent({
    title: 'Kata Heian Shodan',
    type: ContentType.VIDEO,
    styleId: shotokan.id,
    gradeId: white.id,
    createdById: sensei.id,
    url: 'https://www.youtube.com/watch?v=she8aP-54aA',
  })

  await ensureContent({
    title: 'Guía de Kihon (documento)',
    type: ContentType.TEXT,
    styleId: shotokan.id,
    gradeId: white.id,
    createdById: sensei.id,
    body: [
      'Documento de estudio — Cinturón Blanco',
      '',
      '1. Postura (Dachi)',
      '   - Zenkutsu-dachi: pierna adelantada flexionada, espalda recta.',
      '   - Kiba-dachi: pies paralelos, peso centrado.',
      '',
      '2. Golpes básicos (Uchi / Tsuki)',
      '   - Oi-zuki: puñetazo con la pierna adelantada.',
      '   - Gyaku-zuki: puñetazo con la pierna atrasada.',
      '',
      '3. Bloqueos (Uke)',
      '   - Age-uke, Soto-uke, Uchi-uke, Gedan-barai.',
      '',
      'Practica cada técnica 10 repeticiones por lado, con kiai al final.',
    ].join('\n'),
  })

  await ensureContent({
    title: 'Etiqueta del Dojo',
    type: ContentType.TEXT,
    styleId: shotokan.id,
    gradeId: white.id,
    createdById: sensei.id,
    body: [
      'Normas básicas del dojo:',
      '',
      '• Saluda al entrar y al salir del dojo (rei).',
      '• Llega puntual y con el gi limpio.',
      '• Escucha en silencio cuando el sensei explica.',
      '• No uses joyas ni calzado en el tatami.',
      '• Ayuda a ordenar el espacio al terminar la clase.',
      '',
      'El respeto es parte del entrenamiento.',
    ].join('\n'),
  })

  await ensureContent({
    title: 'Recursos oficiales Shotokan',
    type: ContentType.LINK,
    styleId: shotokan.id,
    gradeId: null,
    createdById: sensei.id,
    url: 'https://www.jka.or.jp/en/',
  })

  // Contenido de cinturón amarillo (visible al subir de grado)
  await ensureContent({
    title: 'Kata Heian Nidan (apuntes)',
    type: ContentType.TEXT,
    styleId: shotokan.id,
    gradeId: yellow.id,
    createdById: sensei.id,
    body: [
      'Apuntes para Cinturón Amarillo — Heian Nidan',
      '',
      'Secuencia resumida:',
      '1. Apertura en yoi.',
      '2. Giros laterales con uchi-uke.',
      '3. Combinaciones mae-geri + gyaku-zuki.',
      '4. Cierre con kiai.',
      '',
      'Revisa el video de Heian Shodan antes de practicar Nidan.',
    ].join('\n'),
  })

  await ensureContent({
    title: 'Kumite básico (video)',
    type: ContentType.VIDEO,
    styleId: shotokan.id,
    gradeId: yellow.id,
    createdById: sensei.id,
    url: 'https://www.youtube.com/watch?v=9D2yOzDsW8k',
  })

  // Limpia títulos demo antiguos / mal escritos
  await prisma.content.deleteMany({
    where: {
      styleId: shotokan.id,
      title: { in: ['Etiquette del Dojo'] },
    },
  })

  const platform = await seedPlatformCatalog()
  await seedBilling()

  console.log('✅ Seed ejecutado correctamente')
  console.log('🔐 Password solo para cuentas NUEVAS @dojo.cl: 123456 (no se resetea si ya existen)')
  console.log('👤 admin@dojo.cl | sensei@dojo.cl | alumno@dojo.cl')
  console.log('🏫 Dojo:', dojo.name)
  console.log('📚 Contenidos demo: PDF, VIDEO, TEXT y LINK')
  console.log('🥋 OIKKA:', platform.organization.slug)
  console.log('🏫 Isshin Akira:', platform.temuco.slug)
  console.log('🛒 Canales: temuco-web (tienda), oikka-web (tienda), dojapp-android (sin tienda)')
}

main()
  .catch((e) => {
    console.error('❌ Error en seed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })