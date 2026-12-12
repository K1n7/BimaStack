import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' lets the built app run from any folder or static host.
export default defineConfig({
  base: './',
  plugins: [react()],
  // Test fixtures: Excel workbooks imported as data URLs (?inline).
  assetsInclude: ['**/*.xlsx'],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
