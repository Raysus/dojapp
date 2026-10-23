import type { PrismaService } from '../prisma/prisma.service';

export function slugify(value: string, fallback = 'escuela') {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48)
      .replace(/-$/, '') || fallback
  );
}

/** Short address for the school's public page (/e/<slug>), unique across dojos. */
export async function uniqueDojoSlug(prisma: PrismaService, name: string) {
  const base = slugify(name);
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const taken = await prisma.dojo.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}
