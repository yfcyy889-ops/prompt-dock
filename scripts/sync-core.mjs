#!/usr/bin/env node
/**
 * Syncs single-source platform-agnostic core modules from prompt-dock/core/
 * into dsh-prompt-dock/lib/core/ so the DSH package stays 100% self-contained
 * under both `link:` and `file:` / tarball installs.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const srcCoreDir = join(rootDir, 'core');
const TARGET_PACKAGES = [
  'dsh-prompt-dock',
  'cchaha-prompt-dock',
  'agy-prompt-dock',
  'codex-prompt-dock',
];

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

const checkOnly = process.argv.includes('--check');
const files = readdirSync(srcCoreDir).filter((f) => f.endsWith('.mjs')).sort();
const activeTargets = TARGET_PACKAGES.filter((pkg) => existsSync(join(rootDir, pkg)));

let drifted = false;

for (const pkg of activeTargets) {
  const dstCoreDir = join(rootDir, pkg, 'lib', 'core');
  if (!checkOnly) mkdirSync(dstCoreDir, { recursive: true });
  for (const file of files) {
    const src = join(srcCoreDir, file);
    const dst = join(dstCoreDir, file);
    if (checkOnly) {
      let dstHash = '';
      try {
        dstHash = sha256(dst);
      } catch {
        dstHash = '<missing>';
      }
      const srcHash = sha256(src);
      if (srcHash !== dstHash) {
        console.error(`DRIFT: ${pkg}/lib/core/${file} (${srcHash.slice(0, 12)} != ${dstHash.slice(0, 12)})`);
        drifted = true;
      }
    } else {
      copyFileSync(src, dst);
      console.log(`synced core/${file} -> ${pkg}/lib/core/${file}`);
    }
  }
}

if (checkOnly) {
  if (drifted) {
    process.exit(1);
  }
  console.log(`OK: ${files.length} core files match SHA-256 across ${activeTargets.length} package(s): ${activeTargets.join(', ')}.`);
}
