// @ts-expect-error Vitest runs in Node; the app's tsconfig only exposes browser types.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('RecordView.svelte colors', () => {
  it('uses theme tokens instead of hard-coded color literals', () => {
    const source = readFileSync('src/lib/components/RecordView.svelte', 'utf8');
    const literals = source.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/g) ?? [];
    expect(literals).toEqual([]);
  });
});
