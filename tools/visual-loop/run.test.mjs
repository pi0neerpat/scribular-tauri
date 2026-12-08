import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import {
  buildPreviewQuery,
  buildStylesDiff,
  DIFF_PROPS,
  parseArgs,
  resolveReviewPath,
} from './run.mjs';

let dir;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

test('parseArgs supports --title default and override', () => {
  assert.equal(parseArgs([]).title, 'Scribular Preview');
  const parsed = parseArgs(['--screens', 'app-shell-01,rec-12', '--theme', 'dark', '--title', 'Wave 4 Review', '--skip-mockup']);
  assert.deepEqual(parsed.screens, ['app-shell-01', 'rec-12']);
  assert.equal(parsed.theme, 'dark');
  assert.equal(parsed.title, 'Wave 4 Review');
  assert.equal(parsed.skipMockup, true);
});

test('buildPreviewQuery overrides theme cleanly', () => {
  assert.equal(buildPreviewQuery('screen=rec-12&theme=light', 'dark'), 'screen=rec-12&theme=dark');
  assert.equal(buildPreviewQuery('screen=rec-12&theme=light', null), 'screen=rec-12&theme=light');
});

test('buildStylesDiff captures color, backgroundColor, borderColor, and typography/size diffs', async () => {
  for (const prop of ['color', 'backgroundColor', 'borderColor', 'fontSize', 'padding', 'borderRadius', 'height']) {
    assert.ok(DIFF_PROPS.includes(prop), `DIFF_PROPS missing ${prop}`);
  }
  dir = await mkdtemp(path.join(tmpdir(), 'visual-loop-diff-'));
  await writeFile(path.join(dir, 'rec-12.preview.json'), JSON.stringify({
    sidebar: {
      fontSize: '14px',
      fontWeight: '400',
      lineHeight: '18.2px',
      color: 'rgb(29, 29, 31)',
      backgroundColor: 'rgb(245, 245, 247)',
      borderColor: 'rgb(220, 220, 224)',
      padding: '8px',
      borderRadius: '0px',
      height: 540,
    },
  }));
  await writeFile(path.join(dir, 'rec-12.mockup.json'), JSON.stringify({
    sidebar: {
      fontSize: '13px',
      fontWeight: '400',
      lineHeight: '18.2px',
      color: 'rgb(0, 0, 0)',
      backgroundColor: 'rgb(246, 246, 248)',
      borderColor: 'rgb(210, 210, 214)',
      padding: '8px',
      borderRadius: '0px',
      height: 520,
    },
  }));
  const diff = buildStylesDiff([{ id: 'rec-12' }], dir);
  const byProp = Object.fromEntries(diff.screens['rec-12'].diffs.map((d) => [d.property, d]));
  assert.deepEqual(Object.keys(byProp).sort(), ['backgroundColor', 'borderColor', 'color', 'fontSize', 'height']);
  assert.equal(byProp.fontSize.design, '13px');
  assert.equal(byProp.fontSize.actual, '14px');
  assert.equal(byProp.height.design, '520px');
  assert.equal(byProp.height.actual, '540px');
});

test('buildStylesDiff flags elements present on only one side', async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'visual-loop-missing-'));
  await writeFile(path.join(dir, 'rec-12.preview.json'), JSON.stringify({
    sidebar: { fontSize: '13px' },
    toolbar: null,
  }));
  await writeFile(path.join(dir, 'rec-12.mockup.json'), JSON.stringify({
    sidebar: null,
    toolbar: { fontSize: '13px' },
  }));
  const diff = buildStylesDiff([{ id: 'rec-12' }], dir);
  assert.deepEqual(diff.screens['rec-12'].diffs, [
    { screen: 'rec-12', element: 'sidebar', property: 'element', design: 'missing', actual: 'present' },
    { screen: 'rec-12', element: 'toolbar', property: 'element', design: 'present', actual: 'missing' },
  ]);
});

test('resolveReviewPath prefers manifest-result.json review_md over stdout and fallback', async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'visual-loop-rev-'));
  const customReview = path.join(dir, 'Review - Scribular Preview.md');
  await writeFile(path.join(dir, 'manifest-result.json'), JSON.stringify({ review_md: customReview }));
  assert.equal(resolveReviewPath(dir, '/ignored/stdout.md\n'), customReview);

  await rm(path.join(dir, 'manifest-result.json'));
  assert.equal(resolveReviewPath(dir, `${customReview}\n`), customReview);
  assert.equal(resolveReviewPath(dir, ''), path.join(dir, 'review.md'));
});
