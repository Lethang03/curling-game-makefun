// Pebble & Polish — entry program (Node 22, standard library only).
//
// The game itself is the static site under game/ (game/index.html plus
// its ES modules; no build step, no network). This program hands it in:
// it copies game/ and screenshots/ from beside this file into the output
// directory and writes dossier.json there with the vendored make.fun
// library, exactly as the scorer will rebuild it.
//
// The entry root is resolved from this file's own URL, never from the
// process working directory, so the program runs identically from any
// cwd (including /). Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: a 160 KiB dossier text budget, at most four
// screenshots of at most 256 KiB each, and the game tree limits that
// leave room for screenshots/ and dossier.json under the output cap.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(entryRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(entryRoot, 'screenshots'))) {
  cpSync(join(entryRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  console.log(`Pebble & Polish: game/, screenshots/ and dossier.json written to ${outputDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`Pebble & Polish: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
