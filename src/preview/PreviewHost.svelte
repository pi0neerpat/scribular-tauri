<script lang="ts">
  import { onMount, tick } from 'svelte';
  import App from '../App.svelte';
  import { getPreviewConfig } from './mock-api';

  type PreviewWindow = Window & { __PREVIEW_READY__?: boolean; __PREVIEW_ERROR__?: string };
  const previewWindow = window as PreviewWindow;

  async function waitFor<T>(label: string, predicate: () => T | null | undefined, timeoutMs = 4000): Promise<T> {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      const hit = predicate();
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Preview waitFor timed out: ${label}`);
  }

  // Offscreen WKWebView throttles requestAnimationFrame; settle via Svelte tick + short macrotask.
  async function settle(ms = 40): Promise<void> {
    await tick();
    await new Promise((r) => setTimeout(r, ms));
    await tick();
  }

  // In an unfocused offscreen WKWebView, macOS resolves CSS `AccentColorText` to black.
  // Override `--theme-on-accent` to white for preview captures (assumes white text on accent).
  function fixInactiveAccentText(): void {
    if (document.hasFocus()) return;
    const probe = document.createElement('span');
    probe.style.color = 'AccentColorText';
    probe.hidden = true;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    if (resolved === 'rgb(0, 0, 0)') {
      const win = document.querySelector<HTMLElement>('.theme-window');
      if (win && win.style.getPropertyValue('--theme-on-accent').trim() === 'AccentColorText') {
        win.style.setProperty('--theme-on-accent', '#ffffff');
      }
    }
  }

  onMount(() => {
    previewWindow.__PREVIEW_READY__ = false;
    const cfg = getPreviewConfig();

    void (async () => {
      try {
        await waitFor(
          `sidebar row ${cfg.targetSessionId}`,
          () => document.querySelector<HTMLButtonElement>(`button.session[data-session-id="${cfg.targetSessionId}"]`),
        );

        if (cfg.screen === 'onboard-01') {
          await waitFor('welcome sheet ready', () =>
            document.querySelector('dialog.welcome-sheet[open] .welcome-continue:not(:disabled)'));
          await waitFor('speech model downloading', () => document.querySelector('.record-plate .progress-ring'));
        } else if (cfg.screen === 'app-shell-01' || cfg.screen === 'rec-01') {
          await waitFor('ready record screen', () =>
            document.querySelector<HTMLButtonElement>('section.record-plate button.start-button:not(:disabled)'),
          );
        } else if (cfg.screen === 'nsc-01') {
          const stylesNav = await waitFor('Note Styles nav button', () =>
            [...document.querySelectorAll<HTMLButtonElement>('aside nav button')]
              .find((b) => b.textContent?.includes('Note Styles')),
          );
          stylesNav.click();
          await waitFor('Note Styles rows', () => document.querySelector('section.styles-page .style-row'));
        } else {
          const row = await waitFor(
            `sidebar row ${cfg.targetSessionId}`,
            () => document.querySelector<HTMLButtonElement>(`button.session[data-session-id="${cfg.targetSessionId}"]`),
          );
          row.click();
          await waitFor('session tabs', () => document.querySelector('article [role="tablist"]'));

          if (cfg.screen === 'rec-21') {
            const audioTab = await waitFor('Audio tab', () =>
              [...document.querySelectorAll<HTMLButtonElement>('button[role="tab"]')]
                .find((b) => b.textContent?.trim() === 'Audio'),
            );
            audioTab.click();
            const audioEl = await waitFor(
              'audio element',
              () => document.querySelector<HTMLAudioElement>('section[aria-label="Audio player"] audio'),
            );
            await waitFor('audio duration metadata', () =>
              Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? true : null,
            );
            const lineBtn = await waitFor(
              'second timed transcript line',
              () => document.querySelectorAll<HTMLButtonElement>('ol[aria-label="Timed transcript"] button')[1],
            );
            lineBtn.click();
            await waitFor(
              'highlighted timed transcript line',
              () => document.querySelector('ol[aria-label="Timed transcript"] button[aria-current="true"]'),
            );
          } else {
            await waitFor('note body', () => document.querySelector('article textarea[aria-label="Note"], article .note-text'));
            if (cfg.screen === 'onboard-05') {
              await waitFor('first-note tip', () => document.querySelector('.first-note-tip .coach-entry[aria-disabled="false"]'));
            }
          }
        }

        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await settle(50);
        fixInactiveAccentText();
        await settle(20);
        previewWindow.__PREVIEW_READY__ = true;
      } catch (err) {
        previewWindow.__PREVIEW_ERROR__ = String(err);
        previewWindow.__PREVIEW_READY__ = false;
      }
    })();
  });
</script>

<App />
