import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Relative base so the site works at https://<user>.github.io/<repo>/ and on a custom domain.
export default defineConfig({
  base: './',
  build: {
    // Built site goes in docs/ so GitHub Pages can serve it straight from the main branch.
    outDir: 'docs',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        demo: resolve(__dirname, 'demo/index.html'),
      },
    },
  },
});
