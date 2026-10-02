import type { PrismaClient } from '@prisma/client';

export type CatalogStyle = {
  name: string;
  description: string;
  sources: string[];
  grades: string[];
};

export type CatalogOrganization = {
  slug: string;
  name: string;
  fullName: string | null;
  sources: string[];
};

const range = (from: number, to: number) => {
  const step = from <= to ? 1 : -1;
  const out: number[] = [];
  for (let n = from; n !== to + step; n += step) out.push(n);
  return out;
};

const kyu = (from: number, to = 1) => range(from, to).map((n) => `${n}º kyu`);
const dan = (from: number, to: number, color?: string) =>
  range(from, to).map((n) => (color ? `${n}º dan · ${color}` : `${n}º dan`));

const DUANWEI_ANIMALS = ['Panda', 'Mono', 'León', 'Águila', 'Tigre', 'Dragón'];
const DUANWEI_METALS = ['verde azulado', 'plata', 'oro'];
const duanwei = () =>
  range(1, 18).map((n) => {
    const animal = DUANWEI_ANIMALS[Math.floor((n - 1) / 3)];
    const metal = DUANWEI_METALS[(n - 1) % 3];
    const label = n <= 9 ? `${n}º nivel` : `${n - 9}º duan`;
    return `${label} · ${animal} ${metal}`;
  });

export const CATALOG_STYLES: CatalogStyle[] = [
  {
    name: 'Shotokan',
    description:
      'Karate. Grados según la JKA: 10 kyu y 10 dan. La JKA no fija colores de cinturón para los kyu; cada escuela usa los suyos.',
    sources: ['https://www.jka.or.jp/en/about-jka/dan-ranking/'],
    grades: [...kyu(10), ...dan(1, 10)],
  },
  {
    name: 'Goju-ryu',
    description:
      'Karate de Okinawa. Grados según la IOGKF: 10 kyu y dan hasta 8º. La IOGKF deja que cada país fije los colores de los kyu.',
    sources: [
      'http://www.karatedo.is/wp-content/uploads/2015/04/IOGKF_Kyu_Grade_Syllabus.pdf',
      'https://australiakarate.com/belt-system',
      'https://www.iogkf.dk/dan-graduering/',
    ],
    grades: [...kyu(10), ...dan(1, 8)],
  },
  {
    name: 'Kyokushin',
    description:
      'Karate de contacto. Colores según el programa técnico de IKO Kyokushinkaikan: blanco sin kyu, luego naranja, azul, amarillo, verde y café. Desde 6º dan los otorga solo el Kancho.',
    sources: [
      'https://www.iko-france.fr/images/fichiers/IKO-technical-syllabus-2023.pdf',
    ],
    grades: [
      'Blanco · sin kyu',
      '10º kyu · Naranja',
      '9º kyu · Naranja',
      '8º kyu · Azul',
      '7º kyu · Azul',
      '6º kyu · Amarillo',
      '5º kyu · Amarillo',
      '4º kyu · Verde',
      '3º kyu · Verde',
      '2º kyu · Café',
      '1º kyu · Café',
      ...dan(1, 5, 'Negro'),
    ],
  },
  {
    name: 'Isshinryu',
    description:
      'Karate y kobudo de Okinawa (OIKKA). 10 kyu y 10 dan, según OIKKA Chile; los colores de los kyu los informó un dojo de Temuco.',
    sources: [
      'https://isshinryuworld.com/rules/',
      'https://oikka.com/',
      'Isshin Akira Kan, Temuco',
    ],
    grades: [
      '10º kyu · Blanco',
      '9º kyu · Celeste',
      '8º kyu · Amarillo',
      '7º kyu · Naranjo',
      '6º kyu · Verde',
      '5º kyu · Verde',
      '4º kyu · Azul',
      '3º kyu · Morado',
      '2º kyu · Café',
      '1º kyu · Café',
      ...dan(1, 10),
    ],
  },
  {
    name: 'Taekwondo WT',
    description:
      'Taekwondo olímpico (Kukkiwon). Colores gup según la Federación Chilena de Taekwondo WT; Kukkiwon no los fija. Los menores de 15 años reciben Poom (1º a 4º) en vez de Dan.',
    sources: [
      'https://taekwondowtf.cl/docs/gup.pdf',
      'https://kukkiwon.or.kr/eng/contents/view?contentsNo=83&menuLevel=2&menuNo=84',
    ],
    grades: [
      'Blanco',
      '9º gup · Blanco punta amarilla',
      '8º gup · Amarillo',
      '7º gup · Amarillo punta verde',
      '6º gup · Verde',
      '5º gup · Verde punta azul',
      '4º gup · Azul',
      '3º gup · Azul punta roja',
      '2º gup · Rojo',
      '1º gup · Rojo punta negra',
      ...dan(1, 9, 'Negro'),
    ],
  },
  {
    name: 'Taekwondo ITF',
    description:
      'Taekwondo ITF. Cinturones según la constitución de la ITF: 10 gup con franjas intermedias y 9 dan.',
    sources: [
      'https://itf-tkd.org/wp-content/uploads/2026/03/itf-constitution_english-oct.-2025.pdf',
    ],
    grades: [
      '10º gup · Blanco',
      '9º gup · Blanco con franja amarilla',
      '8º gup · Amarillo',
      '7º gup · Amarillo con franja verde',
      '6º gup · Verde',
      '5º gup · Verde con franja azul',
      '4º gup · Azul',
      '3º gup · Azul con franja roja',
      '2º gup · Rojo',
      '1º gup · Rojo con franja negra',
      ...dan(1, 9, 'Negro'),
    ],
  },
  {
    name: 'Judo',
    description:
      'Judo. Kyu según el reglamento de ascenso de la Federación de Judo de Chile y la guía de grados de la IJF; dan según el Kodokan y la IJF (negro, rojo y blanco, rojo).',
    sources: [
      'https://www.ijf.org/history/judo-culture/2250',
      'https://www.ijf.org/ijf/documents/16',
      'https://app.fejuchile.cl/form',
    ],
    grades: [
      '6º kyu · Blanco',
      '5º kyu · Amarillo',
      '4º kyu · Naranja',
      '3º kyu · Verde',
      '2º kyu · Azul',
      '1º kyu · Café',
      ...dan(1, 5, 'Negro'),
      ...dan(6, 8, 'Rojo y blanco'),
      ...dan(9, 10, 'Rojo'),
    ],
  },
  {
    name: 'Jiu-jitsu brasileño',
    description:
      'BJJ. Cinturones según el sistema de graduación de la IBJJF. Los infantiles (gris, amarillo, naranja y verde) son de 4 a 15 años; desde los 16 se pasa a azul. Hasta café se usan hasta 4 grados por cinturón; el negro tiene 6.',
    sources: ['https://ibjjf.com/graduation-system'],
    grades: [
      'Blanco',
      'Gris y blanco',
      'Gris',
      'Gris y negro',
      'Amarillo y blanco',
      'Amarillo',
      'Amarillo y negro',
      'Naranja y blanco',
      'Naranja',
      'Naranja y negro',
      'Verde y blanco',
      'Verde',
      'Verde y negro',
      'Azul',
      'Morado',
      'Café',
      'Negro',
      'Rojo y negro · 7º grado',
      'Rojo y blanco · 8º grado',
      'Rojo · 9º grado',
    ],
  },
  {
    name: 'Aikido',
    description:
      'Aikido. Grados según el Aikikai Hombu Dojo: 5 kyu y 8 dan. El Aikikai no fija colores de cinturón.',
    sources: [
      'https://aikikai.or.jp/eng/hombudojo/grading/',
      'https://aikikai.or.jp/images/image_from_db/138/International+Regulations.pdf',
    ],
    grades: [...kyu(5), ...dan(1, 8)],
  },
  {
    name: 'Kendo',
    description:
      'Kendo. Grados según la Federación de Kendo de Japón: 3 kyu y 8 dan. Las federaciones pueden agregar kyu inferiores.',
    sources: [
      'https://www.kendo.or.jp/wp/wp-content/uploads/2026/04/shogo-dani-shinsa_regulations.pdf',
      'https://kendo-fik.org/wp-content/uploads/2020/06/STANDARD-GUIDELINE-FOR-DANKYU-EXAMINATION_Kendo_Iaido_Jodo_English.pdf',
    ],
    grades: [...kyu(3), ...dan(1, 8)],
  },
  {
    name: 'Wushu (Duanwei)',
    description:
      'Kung fu y wushu según el Duanwei de la Asociación China de Wushu: 9 niveles infantiles y 9 duan, cada uno con su insignia. No fija colores de faja.',
    sources: [
      'https://wushu-api.wushu.com.cn/upload/20240418/171343619105232.pdf',
    ],
    grades: duanwei(),
  },
];

export const CATALOG_ORGANIZATIONS: CatalogOrganization[] = [
  {
    slug: 'fdn-karate-chile',
    name: 'Federación de Karate de Chile',
    fullName: 'Federación Deportiva Nacional de Karate de Chile',
    sources: [
      'https://coch.cl/federaciones-coch/',
      'https://www.fedkaratechile.cl/',
    ],
  },
  {
    slug: 'jka-chile',
    name: 'JKA Chile',
    fullName: 'Federación Deportiva Nacional Karate JKA Chile',
    sources: [
      'https://www.jka.or.jp/en/branch-search-en/branch-south-america/',
      'https://jkachile.com/',
    ],
  },
  {
    slug: 'iogkf-chile',
    name: 'IOGKF Chile',
    fullName: null,
    sources: ['https://iogkf.com/south-america/'],
  },
  {
    slug: 'nintai-karate-iogkf',
    name: 'Nintai Karate IOGKF',
    fullName: null,
    sources: [
      'https://iogkf.com/south-america/',
      'https://www.nintaikarate.cl/',
    ],
  },
  {
    slug: 'iko-matsushima-chile',
    name: 'IKO Matsushima Chile',
    fullName: null,
    sources: [
      'https://kyokushinmatsushima.org/representatives',
      'https://www.ikomatsushima.cl/',
    ],
  },
  {
    slug: 'fechitkd',
    name: 'Federación Chilena de Taekwondo',
    fullName: 'Federación Deportiva Nacional de Taekwondo WT',
    sources: [
      'https://coch.cl/federaciones-coch/',
      'https://www.taekwondowtf.cl/',
    ],
  },
  {
    slug: 'fetachi',
    name: 'FETACHI',
    fullName: 'Organización Nacional Fetachi-Chile',
    sources: [
      'https://www.itf-administration.com/members/?cc=CL',
      'https://www.fetachi.cl/',
    ],
  },
  {
    slug: 'fejuchile',
    name: 'Federación de Judo de Chile',
    fullName: 'Federación Deportiva Nacional de Judo de Chile',
    sources: ['https://www.ijf.org/country/chi', 'https://www.fejuchile.cl/'],
  },
  {
    slug: 'fechiai',
    name: 'Federación Chilena de Aikido',
    fullName: null,
    sources: [
      'https://aikikai.or.jp/eng/about/overseasorganization/',
      'https://www.federacionchilenadeaikido.cl/',
    ],
  },
  {
    slug: 'federacion-chilena-kendo',
    name: 'Federación Chilena de Kendo',
    fullName: null,
    sources: [
      'https://www.kendo-fik.org/organization/affiliate',
      'https://coch.cl/federaciones-coch/',
    ],
  },
  {
    slug: 'chiwuf',
    name: 'Federación Chilena de Wushu',
    fullName: 'Federación Chilena de Wushu Kung Fu Tai Chi',
    sources: [
      'http://pawuf.org/member-federations/',
      'https://federacionchilenadewushu.cl/',
    ],
  },
];

/** Idempotent: grades are matched by order, so renames don't create duplicates or break references. */
export async function seedCatalog(prisma: PrismaClient) {
  const styles: Record<string, { id: string; gradeIds: string[] }> = {};

  for (const style of CATALOG_STYLES) {
    const row = await prisma.style.upsert({
      where: { name: style.name },
      update: { description: style.description },
      create: { name: style.name, description: style.description },
    });

    const gradeIds = await prisma.$transaction(async (tx) => {
      const existing = await tx.grade.findMany({ where: { styleId: row.id } });
      const byOrder = new Map(existing.map((g) => [g.order, g]));

      for (const g of existing) {
        const wanted = style.grades[g.order - 1];
        if (wanted !== undefined && wanted !== g.name) {
          await tx.grade.update({
            where: { id: g.id },
            data: { name: `__catalog_${g.id}` },
          });
        }
      }

      const ids: string[] = [];
      for (const [index, name] of style.grades.entries()) {
        const order = index + 1;
        const current = byOrder.get(order);
        const grade = current
          ? await tx.grade.update({ where: { id: current.id }, data: { name } })
          : await tx.grade.create({ data: { styleId: row.id, order, name } });
        ids.push(grade.id);
      }
      return ids;
    });

    styles[style.name] = { id: row.id, gradeIds };
  }

  for (const org of CATALOG_ORGANIZATIONS) {
    await prisma.organization.upsert({
      where: { slug: org.slug },
      update: { name: org.name, fullName: org.fullName },
      create: { slug: org.slug, name: org.name, fullName: org.fullName },
    });
  }

  return styles;
}
