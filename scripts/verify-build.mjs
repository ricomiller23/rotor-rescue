import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const requiredFiles = [
  'index.html',
  'src/main.ts',
  'src/game.ts',
  'src/player.ts',
  'src/hostages.ts',
  'src/enemies.ts',
  'src/effects.ts',
  'src/levels.ts',
  'src/audio.ts',
  'src/input.ts',
  'src/ui.ts',
  'src/toon.ts',
  'src/types.ts',
  'src/style.css',
];

const forbiddenTerms = ['choplifter'];
const bannedClaimWords = [
  /\bverified\b/i,
  /\bcertified\b/i,
  /\b100%/i,
  /\bexhaustive\b/i,
  /\baudited\b/i,
  /\bparity\b/i,
];

let failed = false;

for (const rel of requiredFiles) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    console.error(`Missing required module: ${rel}`);
    failed = true;
    continue;
  }
  const text = fs.readFileSync(full, 'utf8');
  for (const term of forbiddenTerms) {
    if (text.toLowerCase().includes(term)) {
      console.error(`Forbidden reference "${term}" found in ${rel}`);
      failed = true;
    }
  }
  for (const rx of bannedClaimWords) {
    if (rel.endsWith(".css") && rx.source.includes("100%")) continue;
    if (rx.test(text)) {
      console.error(`Banned claim pattern ${rx} found in ${rel}`);
      failed = true;
    }
  }
}

if (failed) {
  process.exit(1);
}
console.log(`Pre-build check passed across ${requiredFiles.length} source files.`);
