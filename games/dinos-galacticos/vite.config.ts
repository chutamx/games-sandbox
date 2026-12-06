import { defineConfig } from 'vite';

// base './' keeps the bundle relocatable (/play/:slug/v/:n/…). Game assets live in public/assets/
// so blueprint paths like "assets/raptor.glb" resolve next to index.html.
export default defineConfig({
  base: './',
  build: { assetsDir: '_bundle', target: 'es2022', chunkSizeWarningLimit: 6144 },
});
