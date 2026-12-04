// Fraction Lab (fraction-lab): one self-contained page (vite-plugin-singlefile inlines the script, the CSS, the fonts and
// the sounds), which build.mjs turns into seed-games/fraction-lab.html.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';

// The game's name from src/lib/name.ts (the one place it is written), into index.html's <title> (%NAME%).
const NAME = fs.readFileSync(new URL('./src/lib/name.ts', import.meta.url), 'utf8').match(/export const NAME = '([^']+)'/)[1];
const gameName = { name: 'game-name', transformIndexHtml: (html) => html.replace('%NAME%', NAME) };

export default defineConfig({
  plugins: [gameName, svelte(), viteSingleFile({ removeViteModuleLoader: true })],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 100000000, cssCodeSplit: false, modulePreload: false, target: 'es2020' },
});
