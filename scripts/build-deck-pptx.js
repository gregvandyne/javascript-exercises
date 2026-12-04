// Build the browser's PowerPoint writer: services/deck-pptx.js (the layouts) and services/deck-theme.js (the themes),
// with pptxgenjs and the JSZip it writes with, as one ES module at public/js/deck-pptx.js. Download as PowerPoint on a
// course step (public/js/deck-download.js) imports it when a teacher asks for the file, so the server needs no
// Chromium and the file is laid out by the same code as scripts/deck-pptx.js. The licences of pptxgenjs (MIT) and
// JSZip (MIT, chosen from its MIT or GPL-3.0 dual licence) head the file.
//   node scripts/build-deck-pptx.js           write it
//   node scripts/build-deck-pptx.js --check   exit 1 when the file is not what the sources build (tests/unit/deck-browser.test.js)
// esbuild is a pinned, build-only devDependency: the built file is committed, so production needs neither.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'public/js/deck-pptx.js');

const version = name => JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
const BANNER = () => `// Oomba Academy: course decks as PowerPoint files, built by scripts/build-deck-pptx.js from server/services/deck-pptx.js
// and server/services/deck-theme.js. Do not edit: change the sources and build again.
// Includes PptxGenJS ${version('pptxgenjs')} (https://github.com/gitbrent/PptxGenJS), MIT License, Copyright (c) 2015-present Brent Ely,
// and JSZip ${version('jszip')} (https://stuk.github.io/jszip/), MIT License, Copyright (c) 2009-2016 Stuart Knightley, David Duponchel,
// Franz Buchinger, Antonio Afonso. Permission is hereby granted, free of charge, to any person obtaining a copy of this
// software and associated documentation files, to deal in the Software without restriction, subject to the conditions
// of the MIT License: THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.`;

/** -> the module's text. */
export async function build() {
  const esbuild = await import('esbuild');
  const r = await esbuild.build({
    stdin: { contents: "export { deckPptx, notesOf, bodySize, fitIn } from './server/services/deck-pptx.js';\nexport { themeFor, themeSvg, PRESETS, PRESET_IDS } from './server/services/deck-theme.js';\n", resolveDir: ROOT, sourcefile: 'deck-pptx-entry.js', loader: 'js' },
    bundle: true, format: 'esm', platform: 'browser', target: 'es2020', minify: true, legalComments: 'none',
    banner: { js: BANNER() }, write: false, logLevel: 'silent',
  });
  return r.outputFiles[0].text;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = await build();
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === code;
    if (!same) { console.error('public/js/deck-pptx.js is out of date: run node scripts/build-deck-pptx.js'); process.exit(1); }
    console.log('public/js/deck-pptx.js is up to date');
  } else {
    fs.writeFileSync(OUT, code);
    console.log(`${path.relative(ROOT, OUT)}: ${Math.round(code.length / 1024)} KB`);
  }
}
