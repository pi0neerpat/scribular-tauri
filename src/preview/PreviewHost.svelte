<script lang="ts">
  import { onMount, tick } from 'svelte';
  import App from '../App.svelte';
  import { getPreviewConfig } from './mock-api';
  import type { PreviewScreenId } from './fixtures';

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

  async function showSessionCoach(screen: PreviewScreenId) {
    const button = (label: string, selector = '[aria-label="Session Coach"] button') =>
      waitFor(label, () => Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
        .find((el) => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === label && !el.disabled));
    const composer = await waitFor('Coach input', () =>
      document.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]'));
    const send = async (request: string) => {
      composer.value = request;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      (await button('Send')).click();
    };
    if (screen === 'sc-15' || screen === 'sc-21') {
      await waitFor('idle or recording composer', () =>
        (screen === 'sc-21'
          ? composer.disabled && composer.placeholder.startsWith('Recording in progress ·')
          : !composer.disabled && composer.placeholder === 'Ask about this session or change the note…') || null);
      return;
    }
    if (screen === 'sc-history') {
      (await button('Restore chat history')).click();
      await button('Close chat history');
      return;
    }
    if (screen === 'sc-14') {
      await send('What helped the client settle?');
      await waitFor('Coach reply', () =>
        document.querySelector('[role="log"]')?.textContent?.includes('The client used paced breathing to settle.') || null);
      return;
    }
    await send('Use bullet points in Assessment.');
    await button('Use This');
    if (screen === 'sc-16') return;

    await send('Also shorten Plan.');
    if (screen === 'sc-17' || screen === 'sc-22') {
      const stop = await button('Stop');
      if (screen === 'sc-17') {
        await waitFor('Coach checking the transcript', () =>
          document.querySelector('.live-status .active')?.textContent?.includes('Checking the transcript') || null);
        // Offscreen WKWebView can capture the unfurl animation before it paints.
        document.querySelector('.live-status')?.getAnimations().forEach((animation) => animation.finish());
        return;
      }
      stop.click();
      await button('Use This');
      await waitFor('stopped confirmation', () =>
        document.querySelector('[role="log"]')?.textContent?.includes('Stopped. Your note and earlier proposal are unchanged.') || null);
      return;
    }
    await waitFor('combined proposal', () =>
      [...document.querySelectorAll('[aria-label="Candidate note"] strong')].some((heading) => heading.textContent === 'Plan') || null);
    if (screen === 'sc-18') return;
    if (screen === 'sc-20') {
      (await button('Keep the Old One')).click();
      await waitFor('kept note reply', () =>
        document.querySelector('[role="log"]')?.textContent?.includes('Kept your note as it was.') || null);
      return;
    }
    (await button('Use This')).click();
    await waitFor('Current note', () => document.querySelector('.proposal.current'));
    await button('Also use this for my Brief DAP style');
    await waitFor('Coach Undo', () =>
      document.querySelector('.undo')?.textContent?.includes('Changed with the Coach ·') || null);
    if (screen === 'sc-10') {
      // Synthetic clicks in the offscreen WKWebView cannot write the host clipboard.
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
      (await button('Copy Note', 'article .copy-action button')).click();
      await button('Update Style', '.copy-offer button');
      document.querySelector('.session-scroll')?.scrollTo(0, 0);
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
          if (cfg.screen === 'rec-01') await waitFor('microphone name', () => document.querySelector('.record-plate .mic-name'));
        } else if (cfg.screen === 'rec-05') {
          await waitFor('Open Zoom button', () =>
            [...document.querySelectorAll<HTMLButtonElement>('.closed-app button')].find((b) => b.textContent?.trim() === 'Open Zoom'),
          );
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
            if (cfg.screen.startsWith('sc-')) await showSessionCoach(cfg.screen);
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
