import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

if (existsSync('RELEASE')) process.env.VITE_APP_RELEASE = readFileSync('RELEASE', 'utf8').trim();

export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    outDir: 'dist',
  },
});
