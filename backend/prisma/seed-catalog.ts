import { PrismaClient } from '@prisma/client';
import { CATALOG_ORGANIZATIONS, CATALOG_STYLES, seedCatalog } from './catalog';

const prisma = new PrismaClient();

seedCatalog(prisma)
  .then((styles) => {
    for (const style of CATALOG_STYLES) {
      console.log(
        `${style.name}: ${styles[style.name].gradeIds.length} grados`,
      );
    }
    console.log(`Organizaciones: ${CATALOG_ORGANIZATIONS.length}`);
  })
  .catch((e) => {
    console.error('Error cargando el catálogo:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
