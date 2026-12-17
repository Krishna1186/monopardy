import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Static client-only build. Vercel serves dist/ and rewrites all routes to index.html.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
