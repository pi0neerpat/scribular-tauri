#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export const PREVIEW_SELECTORS = {
  sidebar: 'aside',
  sidebarSelectedRow: 'aside button[aria-current="page"]',
  toolbar: '[role="toolbar"], .actions',
  primaryButton: 'button.primary, .actions button.primary, .actions button',
  stylePill: '.style-pill summary, .style-pill .select-pill, .actions details > summary',
  pageTitle: 'section.styles-page h1, article.session-page h1, article header h3, section.record-plate h2',
  metadata: 'article.session-page .metadata, article header > p',
  tabs: '.session-tabs, [role="tablist"]',
  activeTab: '[role="tab"][aria-selected="true"]',
  noteBody: '.note-text, textarea[aria-label="Note"]',
  writingCard: '.writing-card, [role="tabpanel"] [role="status"]',
  undoBar: '.undo',
  speakersCard: 'section[aria-labelledby]',
  audioBar: '.player-bar, section[aria-label="Audio player"]',
  audioTooltip: '.audio-tooltip',
  callout: '[role="tabpanel"] .callout, [role="tabpanel"] [role="note"], .callout',
};

export const MOCKUP_SELECTORS = {
  sidebar: '.win .side',
  sidebarSelectedRow: '.win .srow.sel',
  toolbar: '.win .tb',
  primaryButton: '.win .glass.pri, .win .tb .glass',
  stylePill: '.win .tb .glass:last-child',
  pageTitle: '.win .nh, .win h1',
  metadata: '.win .nmeta',
  tabs: '.win .seg',
  activeTab: '.win .seg .on',
  noteBody: '.win .ns .v',
  writingCard: '.win .wcard',
  undoBar: '.win .ubar',
  speakersCard: '.win .spk',
  audioBar: '.win .audioctl',
  audioTooltip: '.win .audtip',
  callout: '.win .lban',
};

export const DIFF_PROPS = [
  'fontSize',
  'fontWeight',
  'lineHeight',
  'color',
  'backgroundColor',
  'borderColor',
  'padding',
  'borderRadius',
  'height',
];

export function parseArgs(argv) {
  const args = {
    manifest: path.join(__dirname, 'screens.json'),
    outDir: path.join(__dirname, 'out/latest'),
    screens: null,
    theme: null,
    title: 'Scribular Preview',
    skipMockup: false,
    skipReview: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
    else if (a === '--screens' && argv[i + 1]) args.screens = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--theme' && argv[i + 1]) args.theme = argv[++i];
    else if (a === '--title' && argv[i + 1]) args.title = argv[++i];
    else if (a === '--skip-mockup') args.skipMockup = true;
    else if (a === '--skip-review') args.skipReview = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function ensureWkshot() {
  const src = path.join(__dirname, 'wkshot.swift');
  const bin = path.join(__dirname, '.cache/wkshot');
  const needsBuild = !fs.existsSync(bin) || fs.statSync(src).mtimeMs > fs.statSync(bin).mtimeMs;
  if (!needsBuild) return bin;
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  const t0 = performance.now();
  const res = spawnSync('swiftc', ['-O', src, '-o', bin], { stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`swiftc failed with exit code ${res.status}`);
  }
  console.log(`[visual-loop] compiled wkshot in ${Math.round(performance.now() - t0)} ms`);
  return bin;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, { timeoutMs = 15_000, proc = null, getStderr = null, getSpawnError = null } = {}) {
  const deadline = Date.now() + timeoutMs;
  const formatStderr = () => {
    const text = getStderr ? getStderr().trim() : '';
    return text ? `\n${text}` : '';
  };
  while (Date.now() < deadline) {
    const spawnErr = getSpawnError ? getSpawnError() : null;
    if (spawnErr) {
      throw new Error(`Vite preview server failed to spawn: ${spawnErr.message}${formatStderr()}`);
    }
    if (proc && (proc.exitCode !== null || proc.signalCode !== null)) {
      throw new Error(`Vite preview server exited early (code=${proc.exitCode}, signal=${proc.signalCode})${formatStderr()}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for Vite preview server at ${url}${formatStderr()}`);
}

export function buildPreviewQuery(baseQuery, themeOverride) {
  const params = new URLSearchParams(baseQuery || '');
  if (themeOverride) params.set('theme', themeOverride);
  return params.toString();
}

export function normalizeCssValue(prop, val) {
  if (val == null) return null;
  if (typeof val === 'number') return `${Math.round(val)}px`;
  if (prop === 'lineHeight' && val.endsWith('px')) {
    const n = Number.parseFloat(val);
    return Number.isFinite(n) ? `${Math.round(n * 10) / 10}px` : val;
  }
  return String(val);
}

export function buildStylesDiff(screens, stylesDir) {
  const out = { screens: {} };
  for (const screen of screens) {
    const previewPath = path.join(stylesDir, `${screen.id}.preview.json`);
    const mockupPath = path.join(stylesDir, `${screen.id}.mockup.json`);
    if (!fs.existsSync(previewPath) || !fs.existsSync(mockupPath)) continue;
    const preview = JSON.parse(fs.readFileSync(previewPath, 'utf8'));
    const mockup = JSON.parse(fs.readFileSync(mockupPath, 'utf8'));
    const diffs = [];
    for (const role of Object.keys(PREVIEW_SELECTORS)) {
      const a = preview[role];
      const d = mockup[role];
      if (!a && !d) continue;
      if (!a || !d) {
        diffs.push({
          screen: screen.id,
          element: role,
          property: 'element',
          design: d ? 'present' : 'missing',
          actual: a ? 'present' : 'missing',
        });
        continue;
      }
      for (const prop of DIFF_PROPS) {
        const av = normalizeCssValue(prop, a[prop]);
        const dv = normalizeCssValue(prop, d[prop]);
        if (av !== dv) {
          diffs.push({
            screen: screen.id,
            element: role,
            property: prop,
            design: dv,
            actual: av,
          });
        }
      }
    }
    out.screens[screen.id] = { diffCount: diffs.length, diffs };
  }
  return out;
}

export function resolveReviewPath(outDir, stdoutText = '') {
  const resultPath = path.join(outDir, 'manifest-result.json');
  if (fs.existsSync(resultPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
      if (typeof parsed.review_md === 'string' && parsed.review_md.trim()) {
        return parsed.review_md.trim();
      }
    } catch {
      // Fall back to stdout / default path below.
    }
  }
  const lines = String(stdoutText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length) return lines[lines.length - 1];
  return path.join(outDir, 'review.md');
}

function findCwfBinary() {
  const home = os.homedir();
  const candidates = [
    'cwf',
    path.join(home, '.local/bin/cwf'),
    path.join(home, 'Projects/clauffice/workflows/coding/bin/cwf'),
  ];
  for (const bin of candidates) {
    if (bin.includes('/') && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ['visual-review', 'build', '--help'], { stdio: 'pipe' });
    if (probe.status === 0) return bin;
  }
  return null;
}

async function main() {
  const totalStart = performance.now();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node tools/visual-loop/run.mjs [--screens app-shell-01,rec-12] [--theme light|dark|v1|sage|dawn] [--title "Scribular Preview"] [--out-dir <dir>] [--manifest <file>] [--skip-mockup] [--skip-review]');
    process.exit(0);
  }

  const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const manifestDir = path.dirname(args.manifest);
  const designRoot = path.resolve(manifestDir, manifest.designRoot || '.');
  const defaultVp = manifest.defaultViewport || { width: 780, height: 520 };

  const screens = args.screens
    ? manifest.screens.filter((s) => args.screens.includes(s.id))
    : manifest.screens;
  if (!screens.length) {
    throw new Error(`No screens matched selection (${args.screens?.join(', ') || 'all'})`);
  }

  const wkshotBin = ensureWkshot();
  const previewDir = path.join(args.outDir, 'preview');
  const mockupDir = path.join(args.outDir, 'mockup');
  const stylesDir = path.join(args.outDir, 'styles');
  fs.mkdirSync(previewDir, { recursive: true });
  fs.mkdirSync(stylesDir, { recursive: true });

  const port = await getFreePort();
  const viteBin = path.join(repoRoot, 'node_modules/.bin/vite');
  const vite = spawn(
    fs.existsSync(viteBin) ? viteBin : 'npx',
    [...(fs.existsSync(viteBin) ? [] : ['vite']), '--config', 'vite.preview.config.ts', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let viteStderr = '';
  let viteSpawnError = null;
  vite.stderr.on('data', (chunk) => { viteStderr += String(chunk); });
  vite.on('error', (err) => { viteSpawnError = err; });

  let wkReport = [];
  try {
    await waitForHttp(`http://127.0.0.1:${port}/preview.html`, {
      proc: vite,
      getStderr: () => viteStderr,
      getSpawnError: () => viteSpawnError,
    });

    const jobs = [];
    for (const screen of screens) {
      const vp = screen.viewport || defaultVp;
      const query = buildPreviewQuery(screen.previewQuery || `screen=${screen.id}&theme=light`, args.theme);
      jobs.push({
        id: `preview:${screen.id}`,
        url: `http://127.0.0.1:${port}/preview.html?${query}`,
        outPng: path.join(previewDir, `${screen.id}.png`),
        outStylesJson: path.join(stylesDir, `${screen.id}.preview.json`),
        width: vp.width,
        height: vp.height,
        waitReadyExpr: 'window.__PREVIEW_READY__ === true',
        styleSelectors: PREVIEW_SELECTORS,
      });
      if (!args.skipMockup && screen.mockupHtml) {
        const absMockup = path.resolve(designRoot, screen.mockupHtml);
        if (!fs.existsSync(absMockup)) {
          throw new Error(`Missing mockupHtml for screen "${screen.id}": ${absMockup} (designRoot: ${designRoot})`);
        }
        const fileUrl = `${pathToFileURL(absMockup).href}${screen.mockupHash || ''}`;
        jobs.push({
          id: `mockup:${screen.id}`,
          url: fileUrl,
          outPng: path.join(mockupDir, `${screen.id}.png`),
          outStylesJson: path.join(stylesDir, `${screen.id}.mockup.json`),
          width: vp.width,
          height: vp.height,
          cropSelector: '.win',
          styleSelectors: MOCKUP_SELECTORS,
        });
      }
    }

    const jobsPath = path.join(args.outDir, 'jobs.json');
    fs.writeFileSync(jobsPath, JSON.stringify({ jobs }, null, 2));

    const tCap = performance.now();
    const shot = spawnSync(wkshotBin, ['--jobs', jobsPath], { encoding: 'utf8' });
    const capMs = Math.round(performance.now() - tCap);
    if (shot.stderr) process.stderr.write(shot.stderr);
    if (shot.status !== 0) {
      throw new Error(`wkshot exited with code ${shot.status}:\n${shot.stdout || ''}\n${viteStderr}`);
    }
    wkReport = JSON.parse(shot.stdout);
    console.log(`[visual-loop] captured ${wkReport.length} views (${screens.length} screens) in ${capMs} ms`);
  } finally {
    if (vite.exitCode === null && vite.signalCode === null) {
      vite.kill('SIGTERM');
      setTimeout(() => {
        if (vite.exitCode === null && vite.signalCode === null) vite.kill('SIGKILL');
      }, 1500).unref();
    }
  }

  let stylesDiffPath = null;
  if (!args.skipMockup) {
    const stylesDiff = buildStylesDiff(screens, stylesDir);
    stylesDiffPath = path.join(args.outDir, 'styles-diff.json');
    fs.writeFileSync(stylesDiffPath, JSON.stringify(stylesDiff, null, 2));
  }

  let reviewPath = null;
  if (!args.skipReview) {
    const cwf = findCwfBinary();
    if (cwf) {
      const reviewArgs = [
        'visual-review',
        'build',
        '--manifest', args.manifest,
        '--actual-dir', previewDir,
        '--out-dir', args.outDir,
        '--title', args.title,
        '--source', args.theme ? `preview (${args.theme})` : 'preview',
      ];
      if (args.screens) reviewArgs.push('--screens', args.screens.join(','));
      if (!args.skipMockup) reviewArgs.push('--design-dir', mockupDir);
      if (stylesDiffPath) reviewArgs.push('--styles-diff', stylesDiffPath);
      const rev = spawnSync(cwf, reviewArgs, { encoding: 'utf8' });
      if (rev.status !== 0) {
        const detail = (rev.stderr || rev.stdout || rev.error?.message || '').trim();
        throw new Error(`cwf visual-review build exited with code ${rev.status}${detail ? `: ${detail}` : ''}`);
      }
      reviewPath = resolveReviewPath(args.outDir, rev.stdout);
    } else {
      console.log('[visual-loop] cwf visual-review not found on PATH; skipped review packet generation.');
    }
  }

  const totalMs = Math.round(performance.now() - totalStart);
  console.log(`[visual-loop] done in ${totalMs} ms (${(totalMs / 1000).toFixed(2)} s)`);
  console.log(`  preview PNGs : ${previewDir}`);
  if (!args.skipMockup) console.log(`  mockup PNGs  : ${mockupDir}`);
  if (stylesDiffPath) console.log(`  styles diff  : ${stylesDiffPath}`);
  if (reviewPath) console.log(`  review packet: ${reviewPath}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`[visual-loop] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
