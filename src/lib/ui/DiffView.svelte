<script lang="ts">
  let { before, after, headings = [], changesOnly = false }: { before?: string; after: string; headings?: string[]; changesOnly?: boolean } = $props();

  type Part = { kind: 'same' | 'removed' | 'added'; text: string; heading?: string };
  type Row = { heading: string; parts: Part[] };

  function matches(oldItems: string[], newItems: string[]) {
    const lengths = Array.from({ length: oldItems.length + 1 }, () => new Uint32Array(newItems.length + 1));
    for (let i = oldItems.length - 1; i >= 0; i--) {
      for (let j = newItems.length - 1; j >= 0; j--) {
        lengths[i][j] = oldItems[i] === newItems[j]
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }

    const pairs: [number, number][] = [];
    let i = 0, j = 0;
    while (i < oldItems.length && j < newItems.length) {
      if (oldItems[i] === newItems[j]) pairs.push([i++, j++]);
      else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
      else j++;
    }
    pairs.push([oldItems.length, newItems.length]);
    return pairs;
  }

  function wordDiff(oldText: string, newText: string): Part[] {
    if (oldText === newText) return [{ kind: 'same', text: newText }];
    const oldWords = oldText.match(/\s*\S+|\s+$/g) ?? [];
    const newWords = newText.match(/\s*\S+|\s+$/g) ?? [];
    const parts: Part[] = [];
    const push = (kind: Part['kind'], text: string) => {
      if (!text) return;
      const last = parts.at(-1);
      if (kind === 'same' && last?.kind === 'same') last.text += text;
      else parts.push({ kind, text });
    };
    // Spacing stays outside the highlight, and a spacing-only run is shown as plain new text.
    const edit = (kind: 'removed' | 'added', run: string[]) => {
      const [, lead, core, trail] = run.join('').match(/^(\s*)([\s\S]*?)(\s*)$/)!;
      if (!core) { if (kind === 'added') push('same', lead); return; }
      // An insertion right after a deletion reuses the deletion's leading space.
      if (kind === 'removed' || parts.at(-1)?.kind !== 'removed') push('same', lead);
      push(kind, core);
      push('same', trail);
    };
    // Compare words without their spacing so a changed gap alone is not an edit.
    const key = (word: string) => word.trim();
    let oldIndex = 0, newIndex = 0;
    for (const [i, j] of matches(oldWords.map(key), newWords.map(key))) {
      if (oldIndex < i) edit('removed', oldWords.slice(oldIndex, i));
      if (newIndex < j) edit('added', newWords.slice(newIndex, j));
      if (j < newWords.length) {
        // A kept word that opens the new line still needs a gap after a deletion before it.
        if (parts.at(-1)?.kind === 'removed' && !/^\s/.test(newWords[j])) push('same', oldWords[i].match(/^\s*/)![0] || ' ');
        push('same', newWords[j]);
      }
      oldIndex = i + 1;
      newIndex = j + 1;
    }
    return parts;
  }

  const isBullet = (text: string) => /^\s*(?:[•*-]|\d+[.)])\s/.test(text);

  function noteLines(text: string) {
    let section = '';
    return text.split('\n').map((line) => {
      const name = headings.find((heading) => line === heading || line.startsWith(heading + ':'));
      const end = name ? name.length + Number(line[name.length] === ':') : 0;
      if (name) section = name;
      return { section, heading: line.slice(0, end), text: line.slice(end) };
    });
  }

  let rows = $derived.by((): Row[] => {
    const newLines = noteLines(after);
    if (before === undefined) return newLines.map(({ heading, text }) => ({
      heading, parts: [{ kind: 'same', text }],
    }));

    const oldLines = noteLines(before);
    const pairs = matches(
      oldLines.map(({ section, heading, text }) => JSON.stringify([section, heading, heading ? '' : text])),
      newLines.map(({ section, heading, text }) => JSON.stringify([section, heading, heading ? '' : text])),
    );
    const rows: Row[] = [];
    let oldIndex = 0, newIndex = 0;
    for (const [i, j] of pairs) {
      // Unchanged lines and headings anchor each run of edited lines.
      while (oldIndex < i || newIndex < j) {
        const oldLine = oldIndex < i ? oldLines[oldIndex] : undefined;
        const newLine = newIndex < j ? newLines[newIndex] : undefined;
        if (oldLine && newLine && !oldLine.heading && !newLine.heading && oldLine.section === newLine.section
          && (!changesOnly || isBullet(oldLine.text) === isBullet(newLine.text))) {
          rows.push({ heading: '', parts: wordDiff(oldLine.text, newLine.text) });
          oldIndex++;
          newIndex++;
        } else if (oldLine) {
          rows.push({ heading: '', parts: [{ kind: 'removed', heading: oldLine.heading, text: oldLine.text }] });
          oldIndex++;
        } else if (newLine) {
          rows.push({ heading: '', parts: [{ kind: 'added', heading: newLine.heading, text: newLine.text }] });
          newIndex++;
        }
      }
      if (j < newLines.length) {
        rows.push({ heading: newLines[j].heading, parts: wordDiff(oldLines[i].text, newLines[j].text) });
      }
      oldIndex = i + 1;
      newIndex = j + 1;
    }
    if (!changesOnly) return rows;
    return rows.filter((row, index) => {
      if (row.parts.some(({ kind }) => kind !== 'same')) return true;
      if (!row.heading) return false;
      // Retain the headings for edited sections.
      for (let next = index + 1; next < rows.length && !rows[next].heading; next++) {
        if (rows[next].parts.some(({ kind }) => kind !== 'same')) return true;
      }
      return false;
    });
  });
</script>

{#snippet notePart(heading: string | undefined, text: string)}
  {#if heading}<strong>{heading}</strong>{/if}{text}
{/snippet}

<div class="note" role={before === undefined ? undefined : 'group'} aria-label={before === undefined ? undefined : 'Note changes'}>
  {#each rows as { heading, parts }}
    {@const startsSection = heading || parts[0]?.heading}
    <div class:section={startsSection} class:blank={!startsSection && parts.every(({ text }) => !text.trim())}>
      {#if heading}<strong>{heading}</strong>{/if}{#each parts as { kind, heading: editedHeading, text }}
        {#if kind === 'same' || (!editedHeading && !text.trim())}{kind === 'removed' ? '' : text}
        {:else if kind === 'removed'}<del>{@render notePart(editedHeading, text)}</del>
        {:else}<ins>{@render notePart(editedHeading, text)}</ins>{/if}
      {/each}
    </div>
  {/each}
</div>

<style>
  .note { white-space: pre-wrap; overflow-wrap: anywhere; }
  .section:not(:first-child) { margin-block-start: 8px; }
  .blank { min-block-size: 8px; }
  .blank + .section { margin-block-start: 0; }
  del { color: var(--theme-secondary-text); text-decoration: line-through; }
  ins { background: color-mix(in srgb, var(--theme-switch-on) 21%, var(--theme-surface)); text-decoration: none; }
  del + ins { margin-inline-start: .2em; }
</style>
