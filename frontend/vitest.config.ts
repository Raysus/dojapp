import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    exclude: ['e2e/**', 'e2e-real/**', 'node_modules/**', 'dist/**'],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      thresholds: {
        statements: 30,
        branches: 27,
        functions: 25,
        lines: 30,
        'src/components/{StudentDocuments,ChildConsents}.tsx': {
          statements: 80,
          branches: 75,
          functions: 80,
          lines: 85,
        },
        'src/guards/*.tsx': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        'src/platform/attendanceDraft.ts': {
          statements: 90,
          branches: 85,
          functions: 94,
          lines: 94,
        },
        'src/services/{attendanceSync,classRequestsSync,offlineAttendance}.service.ts':
          { statements: 82, branches: 73, functions: 83, lines: 93 },
      },
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/test/**', 'src/**/*.d.ts'],
    },
    css: true,
    clearMocks: true,
  },
});
