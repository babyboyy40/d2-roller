// Copies the simulator's tables into the app as small JSON files the roller reads.
// Usage: node sim/export.mjs <app folder>   (default /mnt/project-files/d2-app)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const app = process.argv[2] || '/mnt/project-files/d2-app';
mkdirSync(join(app, 'data', 'sim'), { recursive: true });
for (const f of readdirSync(join(here, 'out')).filter((x) => x.startsWith('warlock-'))) {
  const d = JSON.parse(readFileSync(join(here, 'out', f), 'utf8'));
  const slim = { generated: d.generated, subclass: d.subclass, builds: d.builds, note: 'Offline sim tables. Many inputs are GUESSES; see sim/data/*.json in the repo.', tables: d.tables };
  writeFileSync(join(app, 'data', 'sim', f), JSON.stringify(slim));
  console.log(f, JSON.stringify(slim).length, 'bytes');
}
copyFileSync(join(here, 'simscore.js'), join(app, 'js', 'simscore.js'));
try { copyFileSync(join(here, 'out', 'encounter-weapons.json'), join(app, 'data', 'sim', 'encounter-weapons.json')); console.log('copied encounter-weapons.json'); } catch (e) { /* run sim/weapons.mjs first */ }
try { copyFileSync(join(here, 'out', 'solo-dungeons.json'), join(app, 'data', 'sim', 'solo-dungeons.json')); console.log('copied solo-dungeons.json'); } catch (e) { /* run sim/dungeons.mjs pick first */ }
console.log('copied simscore.js');
