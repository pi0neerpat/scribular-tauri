<script lang="ts">
  let { before, after, headings = [] }: { before?: string; after: string; headings?: string[] } = $props();

  // Match lines in order so repeated or moved lines remain visible as changes.
  let changes = $derived.by(() => {
    if (before === undefined) return [];
    const oldLines = before.split('\n');
    const newLines = after.split('\n');
    const lengths = Array.from({ length: oldLines.length + 1 }, () => new Uint32Array(newLines.length + 1));
    for (let i = oldLines.length - 1; i >= 0; i--) {
      for (let j = newLines.length - 1; j >= 0; j--) {
        lengths[i][j] = oldLines[i] === newLines[j]
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }

    const rows: { kind: 'same' | 'removed' | 'added'; line: string }[] = [];
    let i = 0, j = 0;
    while (i < oldLines.length || j < newLines.length) {
      if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
        rows.push({ kind: 'same', line: oldLines[i++] });
        j++;
      } else if (i < oldLines.length && (j === newLines.length || lengths[i + 1][j] >= lengths[i][j + 1])) {
        rows.push({ kind: 'removed', line: oldLines[i++] });
      } else {
        rows.push({ kind: 'added', line: newLines[j++] });
      }
    }
    return rows;
  });
</script>

{#snippet noteLine(line: string)}
  {@const heading = headings.find((name) => line === name || line.startsWith(name + ':'))}
  {@const end = heading ? heading.length + Number(line[heading.length] === ':') : 0}
  {#if end}<strong>{line.slice(0, end)}</strong>{line.slice(end)}{:else}{line}{/if}
{/snippet}

{#if before !== undefined}
  <div class="diff" role="group" aria-label="Note changes">
    {#each changes as { kind, line }}
      {#if kind === 'removed'}<del>{@render noteLine(line || ' ')}</del>
      {:else if kind === 'added'}<ins>{@render noteLine(line || ' ')}</ins>
      {:else}<span>{@render noteLine(line || ' ')}</span>{/if}
    {/each}
  </div>
{:else}
  <pre>{#each after.split('\n') as line, index}{index ? '\n' : ''}{@render noteLine(line)}{/each}</pre>
{/if}

<style>
  pre, .diff { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
  .diff > * { display: block; }
  del { color: var(--theme-secondary-text); text-decoration: line-through; }
  ins { background: color-mix(in srgb, var(--theme-switch-on) 21%, var(--theme-surface)); text-decoration: none; }
</style>
