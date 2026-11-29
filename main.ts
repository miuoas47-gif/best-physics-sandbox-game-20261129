// Tumbleworks entrypoint (Node 22, standard library only).
// The game is this repository's game/ folder: plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and no
// network request). This program hands it in: it copies game/ and screenshots/
// beside this file to the output directory and writes dossier.json, the summary
// the judge reads, with the vendored make.fun library.
//
// Run it the way the grader does (outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// It exits 0 and writes the same bytes on every run.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (from the competition's rules): at most 4 screenshots
// of 256 KiB each; game/ at most 993 files and 48 MiB in all, every path under
// 1000 bytes; the dossier itself at most 160 KiB of text.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  fail('game/index.html is missing (the page a browser opens, at game/\'s root)');
}
if (!existsSync(join(here, 'screenshots'))) {
  fail('screenshots/ is missing (it holds the PNG or JPEG screenshots, the first by name the cover)');
}

mkdirSync(out, { recursive: true });
// A stale tree would make the output depend on what ran before: start clean.
rmSync(join(out, 'game'), { recursive: true, force: true });
rmSync(join(out, 'screenshots'), { recursive: true, force: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    fail(`no dossier.json written: ${err.message}`);
  }
  throw err;
}

console.log('main.ts: wrote game/, screenshots/ and dossier.json to ' + out);
