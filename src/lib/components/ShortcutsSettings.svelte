<script lang="ts">
  import { onMount } from 'svelte';
  import { getShortcutBindings, onShortcutRegistration, setShortcutCapture, setShortcutSettings, shortcutRegistrationState } from '../api';
  import type { ShortcutRegistrationState } from '../types/ShortcutRegistrationState';
  import { Badge, Button, Callout, Card, FormRow, KeyCap, RecorderField, Switch } from '../ui';
  import Warning from '../ui/icons/Warning.svelte';

  let shortcutState = $state<ShortcutRegistrationState | null>(null);
  let bindings = $state<[string, string][]>([]);
  let error = $state('');
  let retrySettings = $state<ShortcutRegistrationState['settings'] | null>(null);
  let capturing = $state(false);
  let held = $state('');
  let busy = $state(false);
  let switchChecked = $derived(shortcutState?.settings.globalShortcutsEnabled ?? false);
  let captureRequest: Promise<ShortcutRegistrationState> | null = null;
  let focused = false;
  let mounted = true;
  const defaultChord = 'Ctrl+Alt+Super+R';

  const labels: Record<string, [string, string]> = {
    'shell-new-recording': ['Recording', 'New Recording'], 'shell-record': ['Recording', 'Start or Stop Recording'],
    'shell-pause': ['Recording', 'Pause or Resume Recording'], 'shell-example-style': ['Recording', '+ New Note Style'],
    'shell-copy-note': ['Notes and sessions', 'Copy Note'], 'shell-delete-session': ['Notes and sessions', 'Delete Session'],
    'shell-undo': ['Notes and sessions', 'Undo'], 'shell-redo': ['Notes and sessions', 'Redo'],
    'shell-find': ['Find and view', 'Find'], 'shell-note': ['Find and view', 'Note'],
    'shell-transcript': ['Find and view', 'Transcript'], 'shell-audio': ['Find and view', 'Audio'],
    'shell-manage-styles': ['Find and view', 'Note Styles'], 'shell-previous': ['Find and view', 'Previous Session'],
    'shell-next': ['Find and view', 'Next Session'], 'shell-sidebar': ['Find and view', 'Show or Hide Sidebar'],
    'shell-zoom-in': ['Find and view', 'Zoom In'], 'shell-zoom-out': ['Find and view', 'Zoom Out'],
    'shell-zoom-reset': ['Find and view', 'Actual Size'],
    'native-fullscreen': ['Find and view', 'Enter Full Screen'],
    'native-cut': ['Notes and sessions', 'Cut'], 'native-copy': ['Notes and sessions', 'Copy'],
    'native-paste': ['Notes and sessions', 'Paste'], 'native-select-all': ['Notes and sessions', 'Select All'],
    'shell-settings': ['Scribular and windows', 'Settings…'], 'shell-help': ['Scribular and windows', 'Scribular Help'],
    'shell-quit': ['Scribular and windows', 'Quit Scribular'], 'shell-close': ['Scribular and windows', 'Close Window'],
    'native-hide': ['Scribular and windows', 'Hide Scribular'], 'native-hide-others': ['Scribular and windows', 'Hide Others'],
    'native-minimize': ['Scribular and windows', 'Minimize'],
  };
  const groups = ['Recording', 'Notes and sessions', 'Find and view', 'Scribular and windows'];
  const keyGlyphs: Record<string, string> = { backspace: '⌫', up: '↑', down: '↓', '=': '+', equal: '+', plus: '+', '-': '-', minus: '-' };

  function display(chord: string | null): string {
    if (!chord) return 'Not set';
    const parts = chord.toLowerCase().split('+');
    const key = parts.at(-1)?.replace(/^key/, '').replace(/^digit/, '') ?? '';
    if (chord === 'CmdOrCtrl+Shift+/') return '⌘?';
    return `${parts.includes('control') || parts.includes('ctrl') ? '⌃' : ''}${parts.includes('alt') ? '⌥' : ''}${parts.includes('shift') ? '⇧' : ''}${parts.includes('super') || parts.includes('cmdorctrl') ? '⌘' : ''}${keyGlyphs[key] ?? key.toUpperCase()}`;
  }

  onMount(() => {
    let eventSeen = false;
    let off: (() => void) | undefined;
    void (async () => {
      try {
        const unsubscribe = await onShortcutRegistration((current) => { eventSeen = true; if (mounted && !capturing && !busy) shortcutState = current; });
        if (!mounted) { unsubscribe(); return; }
        off = unsubscribe;
        const [current, fixed] = await Promise.all([shortcutRegistrationState(), getShortcutBindings()]);
        if (!mounted) return;
        if (!eventSeen) shortcutState = current;
        bindings = fixed;
      } catch (e) { if (mounted) error = String(e); }
    })();
    return () => { mounted = false; focused = false; off?.(); if (!captureRequest && capturing) void setShortcutCapture(false); };
  });

  async function change(enabled: boolean, chord = shortcutState?.settings.toggleRecording ?? null) {
    if (!shortcutState || busy) return;
    const settings = { globalShortcutsEnabled: enabled, toggleRecording: chord };
    busy = true;
    try {
      shortcutState = await setShortcutSettings(settings);
      retrySettings = null;
      error = '';
      capturing = false;
    } catch (e) {
      error = String(e);
      retrySettings = settings;
      if (capturing) await endCapture();
    } finally {
      switchChecked = shortcutState.settings.globalShortcutsEnabled;
      busy = false;
    }
  }

  async function beginCapture() {
    if (!shortcutState || busy || capturing || captureRequest) return;
    focused = true;
    try {
      captureRequest = setShortcutCapture(true);
      const current = await captureRequest;
      if (!focused || !mounted) { await setShortcutCapture(false); return; }
      shortcutState = current;
      capturing = true;
      if (!retrySettings) error = '';
    } catch (e) { if (mounted) error = String(e); }
    finally { captureRequest = null; }
  }

  async function endCapture() {
    focused = false;
    if (captureRequest) return;
    if (!capturing) return;
    capturing = false;
    held = '';
    try { shortcutState = await setShortcutCapture(false); }
    catch (e) { error = String(e); }
  }

  function keydown(event: KeyboardEvent) {
    if (!capturing || busy) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape' || (event.metaKey && event.code === 'Period')) { void endCapture(); return; }
    if (event.key === 'Backspace' || event.key === 'Delete') { void change(shortcutState!.settings.globalShortcutsEnabled, null); return; }
    held = `${event.ctrlKey ? '⌃' : ''}${event.altKey ? '⌥' : ''}${event.shiftKey ? '⇧' : ''}${event.metaKey ? '⌘' : ''}`;
    if (/^(Control|Alt|Shift|Meta)$/.test(event.key)) return;
    const code = event.code;
    if (!/^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$/.test(code)) { error = 'Choose a letter, digit, or F-key.'; void endCapture(); return; }
    const chord = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Super', code].filter(Boolean).join('+');
    void change(shortcutState!.settings.globalShortcutsEnabled, chord);
  }

  function keyup(event: KeyboardEvent) {
    if (capturing) held = `${event.ctrlKey ? '⌃' : ''}${event.altKey ? '⌥' : ''}${event.shiftKey ? '⇧' : ''}${event.metaKey ? '⌘' : ''}`;
  }
</script>

<section class="shortcuts" aria-label="Keyboard Shortcuts">
  {#if shortcutState}
    {@const enabled = shortcutState.settings.globalShortcutsEnabled}
    {@const rejection = error || shortcutState.error}
    {@const editable = enabled || capturing || !!rejection}
    {@const chord = display(shortcutState.settings.toggleRecording)}
    <Card>
      <div class:enabled={enabled && !capturing}>
        <FormRow for="background-shortcut" title="Use shortcuts when Scribular is in the background"
          caption="When enabled, this shortcut works in every app. Start recording only with client consent." controlNamesTitle>
          <Switch id="background-shortcut" aria-label="Enable background shortcut" bind:checked={switchChecked} disabled={busy} onchange={(e) => change(e.currentTarget.checked)} />
        </FormRow>
      </div>
    </Card>
    {#if enabled && !capturing}
      <Callout>
        {#if shortcutState.activeChord}
          <strong role="status">Active: {display(shortcutState.activeChord)}</strong>
          <span>Press the shortcut to start, then again to stop. The menu bar icon turns red and Scribular shows a notification when allowed.</span>
        {:else}
          <span role="status">Shortcut inactive</span>
        {/if}
      </Callout>
    {/if}
    <div class:inactive={!editable}>
      <h2>In any app {#if enabled}<Badge tone="blue">You can change this</Badge>{/if}</h2>
      <Card label="In any app">
        <FormRow title="Start or Stop Recording">
          <RecorderField id="toggle-recording-shortcut" recording={capturing} disabled={busy || !editable}
            aria-label={capturing ? (held || 'Press a shortcut…') : 'Start/stop recording'}
            aria-invalid={!capturing && rejection ? true : undefined}
            aria-describedby={capturing ? 'capture-instructions' : rejection ? 'shortcut-rejection' : undefined}
            onfocus={beginCapture} onclick={(event) => { event.currentTarget.focus(); void beginCapture(); }}
            onkeydown={keydown} onkeyup={keyup} onblur={endCapture}>
            {capturing ? (held || 'Press a shortcut…') : chord}
          </RecorderField>
        </FormRow>
        {#if capturing}
          <p id="capture-instructions" class="capture-instructions">Use ⌘ or ⌃ plus another modifier and a letter, digit, or F-key. Esc cancels. Delete clears.</p>
        {:else if rejection}
          <div class="feedback">
            <Callout tone="warning">
              <div id="shortcut-rejection" class="rejection" role="alert"><Warning size={16} /> {rejection}</div>
              {#if error && shortcutState.error && shortcutState.error !== error}
                <div role="alert">{shortcutState.error}</div>
              {/if}
              <div class="feedback-actions">
                <Button variant="primary" disabled={busy} onclick={() => { document.getElementById('toggle-recording-shortcut')?.focus(); void beginCapture(); }}>Choose Another</Button>
                {#if retrySettings || shortcutState.error}
                  <Button disabled={busy} onclick={() => retrySettings
                    ? change(retrySettings.globalShortcutsEnabled, retrySettings.toggleRecording)
                    : change(enabled)}>Retry</Button>
                {/if}
              </div>
            </Callout>
          </div>
        {/if}
      </Card>
    </div>
  {:else if error}
    <Callout tone="error" role="alert">{error}</Callout>
  {/if}
  {#each groups as group (group)}
    {@const rows = bindings.filter(([id]) => labels[id]?.[0] === group)}
    {#if rows.length}
      <div>
        <h2>{group} {#if group === 'Recording'}<Badge>Menu shortcuts</Badge>{/if}</h2>
        <Card label={group}>
          {#each rows as [id, key] (id)}
            <FormRow title={labels[id][1]}><KeyCap key={display(key)} /></FormRow>
          {/each}
        </Card>
      </div>
    {/if}
  {/each}
  {#if shortcutState}
    <footer>
      <Button disabled={busy || display(shortcutState.settings.toggleRecording) === display(defaultChord)}
        onclick={() => change(shortcutState!.settings.globalShortcutsEnabled, defaultChord)}>Restore Defaults</Button>
      <span>Menu shortcuts follow macOS. To change one, use System Settings ▸ Keyboard ▸ Keyboard Shortcuts ▸ App Shortcuts.</span>
    </footer>
  {/if}
</section>

<style>
  .shortcuts { display: grid; gap: 12px; }
  h2 { display: flex; align-items: center; gap: 6px; margin: 0 0 5px; color: var(--theme-secondary-text); font-size: var(--font-size-caption); font-weight: var(--font-weight-headline); }
  .enabled { border-radius: inherit; background: color-mix(in srgb, var(--theme-accent) 8%, var(--theme-card)); }
  .inactive { color: var(--theme-secondary-text); }
  .shortcuts :global(#toggle-recording-shortcut) { min-width: 112px; }
  .shortcuts :global(#toggle-recording-shortcut[aria-invalid='true']) { border-color: var(--theme-warning); }
  .shortcuts :global(kbd) { min-width: 56px; border: 0; color: var(--theme-secondary-text); }
  .capture-instructions { margin: 0; padding: 0 12px 9px; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .feedback { padding: 0 12px 9px; }
  .rejection, .feedback-actions { display: flex; align-items: center; gap: 6px; }
  .rejection :global(svg) { flex: none; color: var(--theme-warning); }
  .feedback-actions { margin-top: 6px; flex-wrap: wrap; }
  footer {
    position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px;
    padding: 8px 0; border-top: 1px solid var(--theme-separator);
    background: var(--theme-surface); color: var(--theme-secondary-text); font-size: var(--font-size-caption);
  }
  footer :global(button) { flex: none; font-size: var(--font-size-body); }
</style>
