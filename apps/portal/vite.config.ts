import { defineConfig } from 'vite';

// The portal is the site's home page: dist/ is copied to the root of the published site and each
// game's dist/ next to it (/<slug>/), so links to games are relative.
export default defineConfig({
  base: './',
  build: { assetsDir: '_portal', target: 'es2022' },
});
