// Build from this folder, with the game cloned next to the site and `npm ci` run there:
//   ../../../detector-contest/node_modules/.bin/vite build
import { resolve } from 'node:path';
const here = import.meta.dirname, game = process.env.GAME ?? resolve(here, '../../../detector-contest');
export default {
  root: here, base: './', publicDir: false,
  resolve: { alias: { '@game': resolve(game, 'src'), '@babylonjs/core': resolve(game, 'node_modules/@babylonjs/core') } },
  server: { fs: { allow: ['/'] } }, worker: { format: 'es', rollupOptions: { output: { entryFileNames: 'sculptor.js' } } },
  build: {
    outDir: '../app', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 4000, modulePreload: false,
    rollupOptions: { preserveEntrySignatures: 'exports-only', input: { stage: resolve(here, 'stage.ts'), catalogue: resolve(here, 'catalogue.ts') }, output: { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' } },
  },
};
