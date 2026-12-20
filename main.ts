// Vespera Nightwing deterministic game builder (Node 22+, standard library only).
// Copies static offline files from game/ and real browser renders from screenshots/
// into MAKEFUN_OUTPUT_DIR (default /output) and writes makefun/dossier/v1 via buildDossier.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameRoot = join(outputRoot, 'game');
const screenshotsRoot = join(outputRoot, 'screenshots');
const dossierPath = join(outputRoot, 'dossier.json');

mkdirSync(outputRoot, { recursive: true });
cpSync(join(repoRoot, 'game'), gameRoot, { recursive: true });
mkdirSync(screenshotsRoot, { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), screenshotsRoot, { recursive: true });
}

const entryCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierBytes = buildDossier(outputRoot, entryCaps);
  writeFileSync(dossierPath, dossierBytes);
  console.log(`vespera-nightwing: wrote ${dossierPath} (${dossierBytes.byteLength} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatRefusalReport(outputRoot, 'game', entryCaps, err));
  process.exitCode = 1;
}

function collectDossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const refusals: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');
  const capField = (
    k: 'max_files' | 'max_bytes' | 'path_max_bytes',
  ): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const listEntries = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      refusals.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const treeDir = join(dir, root);
  const maxEntries = capField('max_files') ?? Infinity;
  const maxBytes = capField('max_bytes') ?? Infinity;
  const maxPathBytes = capField('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDir(treeDir)) {
    refusals.push(`dossier: ${root}/ is missing or not a directory`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const longPaths: string[] = [];
    const subtreeCount = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const ent of listEntries(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? ent.name : `${rel}/${ent.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} exceeds ${fmt(maxPathBytes)} bytes`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          stack.push(path);
        } else if (st.isFile()) {
          files.push({ path, bytes: st.size });
        } else {
          refusals.push(`dossier: ${root}/${path} must be a plain file or directory`);
        }
        if (rel !== '') subtreeCount.set(top, (subtreeCount.get(top) ?? 0) + 1);
      }
    }
    refusals.push(...longPaths.slice(0, 5));
    if (entries > maxEntries) {
      const topCounts = [...subtreeCount]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, n]) => `${root}/${name}/ (${fmt(n)})`);
      refusals.push(`dossier cap: ${root}/ has ${fmt(entries)} entries (max ${fmt(maxEntries)}): ${topCounts.join(', ')}`);
    }
    const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
    if (totalBytes > maxBytes) {
      refusals.push(`dossier cap: ${root}/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
    }
    const indexFile = files.find((f) => f.path === 'index.html');
    if (!indexFile) {
      refusals.push('dossier: game/index.html is missing');
    } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
      refusals.push(`dossier cap: game/index.html is ${fmt(indexFile.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    refusals.push('dossier: screenshots/ is missing');
  } else {
    const shots = listEntries(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) refusals.push('dossier: screenshots/ holds no images');
    if (shots.length > maxShots) refusals.push(`dossier cap: screenshots/ has ${shots.length} images (max ${maxShots})`);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const full = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) refusals.push(`dossier: invalid screenshot name ${name}`);
      const size = lstatSync(full).size;
      if (size > maxShotBytes) refusals.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(full, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        refusals.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
      }
    }
  }
  return refusals;
}

function formatRefusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  const found = collectDossierRefusals(dir, root, caps);
  if (found.length === 0) return `main.ts: failed to build dossier: ${err.message}`;
  return [
    `main.ts: buildDossier refused (${found.length} issue${found.length === 1 ? '' : 's'}):`,
    ...found.map((line) => `  ${line}`),
    `(first error: ${err.message})`,
  ].join('\n');
}
