import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Static client-only build. Vercel serves dist/ and rewrites all routes to index.html.
export default defineConfig({
  plugins: [react()],
  // Lets a client spot that someone in the room runs a newer build (see net/client.ts).
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
