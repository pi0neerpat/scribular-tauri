import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function checkReleaseVersion(version, root = process.cwd()) {
  if (!version || version !== version.trim() || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('installer version must be an explicit release version (for example, 2.0.0)');
  }

  const read = (path) => readFile(resolve(root, path), 'utf8');
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const tauri = JSON.parse(await read('src-tauri/tauri.conf.json'));
  const cargo = await read('src-tauri/Cargo.toml');
  const cargoLock = await read('src-tauri/Cargo.lock');
  const [, cargoPackage] = cargo.split(/^\[package\]\s*$/m);
  const lockedApp = cargoLock.match(/^\[\[package\]\]\nname = "scribular"\nversion = "([^"]+)"/m);
  for (const [file, actual] of [
    ['package.json', pkg.version],
    ['package-lock.json', lock.version],
    ['package-lock.json root package', lock.packages?.['']?.version],
    ['src-tauri/tauri.conf.json', tauri.version],
    ['src-tauri/Cargo.toml', cargoPackage?.split(/^\[/m, 1)[0].match(/^version\s*=\s*"([^"]+)"/m)?.[1]],
    ['src-tauri/Cargo.lock app package', lockedApp?.[1]],
  ]) {
    if (actual !== version) throw new Error(`${file} has version ${actual}, expected ${version}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await checkReleaseVersion(process.argv[2]); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
