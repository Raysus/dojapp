import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  engine: 'classic',
  migrations: { seed: 'tsx prisma/seed.ts' },
  datasource: {
    url: process.env.DATABASE_URL!,
  },
});
