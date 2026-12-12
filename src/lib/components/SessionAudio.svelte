<script lang="ts">
  // The session's kept audio. Owns the blob URL: revoked when the session
  // changes, the player unmounts or hides, or the audio expires, so the WAV
  // lives only in webview memory and never outlives its retention deadline.
  import { getSessionSegments } from '../api';
  import { ChevronDown, IconButton } from '../ui';
  import type { Session } from '../types/Session';
  import type { TranscriptSegment } from '../types/TranscriptSegment';
  import { audioPending, currentLine, formatTime, openAudio, retentionLine, SPEEDS, timedSpeakers, type AudioView } from './session-audio';

  let { session, active = true }: { session: Session; active?: boolean } = $props();

  let now = $state(Date.now());
  // Wakes at the deadline; capped because setTimeout overflows past ~24.8 days.
  $effect(() => {
    const at = session.audioExpiresAt;
    if (at === null || at <= Date.now()) return;
    const t = setTimeout(() => (now = Date.now()), Math.min(at - Date.now(), 2 ** 31 - 1));
    return () => clearTimeout(t);
  });
  let expired = $derived(session.audioExpiresAt !== null && now >= session.audioExpiresAt);

  // Primitive, so a refreshed `session` object with the same id doesn't refetch.
  let id = $derived(session.hasAudio && active && !expired ? session.id : null);
  let view = $state<AudioView>({ kind: 'hidden' });
  let lines = $state<TranscriptSegment[]>([]);
  let linesFailed = $state(false);
  let audio = $state<HTMLAudioElement | undefined>();
  let playing = $state(false);
  let position = $state(0);
  let duration = $state(0);
  let speed = $state(1);
  let transcript = $state<HTMLOListElement>();
  let highlighted = $derived(currentLine(lines, position * 1000));
  let speakers = $derived(timedSpeakers(lines, session));

  $effect(() => {
    if (!id) return;
    let live = true;
    let url: string | null = null;
    view = { kind: 'hidden' };
    openAudio(id).then((v) => {
      if (v.kind === 'player') url = v.url;
      if (live) view = v;
      else if (url) URL.revokeObjectURL(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
      view = { kind: 'hidden' };
      lines = [];
      linesFailed = false;
      playing = false;
      position = 0;
    };
  });

  // Refetched on each status step so lines saved during finalization appear.
  let status = $derived(session.status);
  $effect(() => {
    if (!id) return;
    void status;
    let live = true;
    getSessionSegments(id).then((l) => { if (live) { lines = l; linesFailed = false; } }).catch(() => { if (live) linesFailed = true; });
    return () => { live = false; };
  });

  $effect(() => { if (audio) audio.playbackRate = speed; });
  $effect(() => {
    if (highlighted >= 0 && playing) {
      transcript?.children[highlighted]?.scrollIntoView({ block: 'nearest' });
    }
  });

  function seek(seconds: number) {
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(seconds, duration || seconds));
    position = audio.currentTime;
  }

  function toggle() {
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => {}); else audio.pause();
  }
</script>

{#if view.kind === 'player'}
  <section aria-label="Audio player">
    <audio bind:this={audio} src={view.url}
      onplay={() => (playing = true)} onpause={() => (playing = false)} onended={() => (playing = false)}
      ontimeupdate={(e) => (position = e.currentTarget.currentTime)}
      onloadedmetadata={(e) => (duration = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}></audio>
    <div class="player-bar">
      <IconButton aria-label="Back 15 seconds" onclick={() => seek(position - 15)}><span aria-hidden="true">↶ 15</span></IconButton>
      <IconButton aria-label={playing ? 'Pause' : 'Play'} onclick={toggle}>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
          {#if playing}<path d="M2 1h3v10H2zm5 0h3v10H7z" />{:else}<path d="M3 1v10l8-5z" />{/if}
        </svg>
      </IconButton>
      <IconButton aria-label="Forward 15 seconds" onclick={() => seek(position + 15)}><span aria-hidden="true">15 ↷</span></IconButton>
      <span class="play-time">{formatTime(position)}</span>
      <input type="range" aria-label="Playback position" min="0" max={duration || 0} step="0.1" value={position}
        style:--played={`${duration ? Math.min(100, 100 * position / duration) : 0}%`}
        oninput={(e) => seek(Number(e.currentTarget.value))} />
      <span class="play-time">{formatTime(duration)}</span>
      <!-- The native menu sits invisibly over the label so the chevron hugs the chosen speed, not the widest option. -->
      <label class="speed">
        <span class="speed-display" aria-hidden="true">{speed}×<ChevronDown size={10} /></span>
        <select aria-label="Speed" bind:value={speed}>
          {#each SPEEDS as s (s)}<option value={s}>{s}×</option>{/each}
        </select>
      </label>
    </div>
    {#if session.audioExpiresAt !== null}
      <p class="retention">{retentionLine(session.audioExpiresAt)}</p>
    {/if}
    {#if lines.length}
      <ol class="lines" aria-label="Timed transcript" bind:this={transcript}>
        {#each lines as line, i (i)}
          {@const speaker = speakers[i]}
          {@const timestamp = formatTime(line.startMs / 1000)}
          <li><button aria-current={i === highlighted ? 'true' : undefined}
            aria-label={`${timestamp} ${speaker ? speaker.name + ': ' : ''}${line.text}`} onclick={() => seek(line.startMs / 1000)}>
            <span class="line-label">
              {#if speaker}<strong class="speaker-{speaker.index % 5}">{speaker.name}</strong>{/if}
              <time>{timestamp}</time>
            </span>
            <span>{line.text}</span>
          </button></li>
        {/each}
      </ol>
    {:else if linesFailed}
      <p role="alert">The timed transcript couldn't load. Playback still works.</p>
    {/if}
  </section>
{:else if view.kind === 'message'}
  <p role="alert">{view.text}</p>
{:else if audioPending(session)}
  <p>Audio will be ready when the transcript is saved.</p>
{/if}

<style>
  .player-bar {
    display: flex; align-items: center; gap: 5px; padding: 8px; flex-wrap: wrap;
    padding-inline: var(--session-content-inset, 8px);
    border-radius: var(--radius-card); background: var(--theme-card);
  }
  .player-bar :global(.icon) { width: 32px; font-size: var(--font-size-caption); }
  .play-time, time, .retention { color: var(--theme-secondary-text); font-variant-numeric: tabular-nums; font-size: var(--font-size-caption); }
  input[type='range'] { flex: 1 1 4rem; min-width: 3rem; appearance: none; background: transparent; margin: 0 4px; height: var(--control-height); }
  input[type='range']::-webkit-slider-runnable-track {
    height: 4px; border-radius: 999px;
    background: linear-gradient(to right, var(--theme-accent) var(--played), var(--theme-separator) var(--played));
  }
  input[type='range']::-webkit-slider-thumb {
    appearance: none; width: 12px; height: 12px; border-radius: 50%; margin-top: -4px;
    background: var(--theme-accent); border: 1px solid var(--theme-surface);
  }
  .speed { display: inline-flex; align-items: center; position: relative; border-radius: var(--radius-control); }
  .speed-display { display: inline-flex; align-items: center; gap: 2px; padding: 3px 5px; color: var(--theme-text); white-space: nowrap; }
  .speed select { position: absolute; inset: 0; width: 100%; opacity: 0; appearance: none; margin: 0; border: 0; font: inherit; cursor: pointer; }
  .speed:has(select:focus-visible) { outline: 2px solid var(--focus-ink, var(--theme-accent)); outline-offset: 1px; }
  .lines { list-style: none; padding: 0; }
  .lines button {
    display: grid; gap: 2px; width: 100%; padding: 5px 8px; border: 0; border-radius: var(--radius-control);
    padding-inline: var(--session-content-inset, 8px);
    background: transparent; color: var(--theme-text); text-align: start; cursor: pointer;
  }
  .lines button:hover { background: var(--theme-card); }
  .lines button[aria-current='true'] { background: color-mix(in srgb, var(--theme-accent) 16%, var(--theme-surface)); }
  .line-label { display: flex; gap: 5px; align-items: baseline; font-size: var(--font-size-caption); }
  .line-label strong { color: color-mix(in srgb, var(--theme-text) 70%, var(--speaker-accent)); }
  .speaker-0 { --speaker-accent: var(--theme-accent); }
  .speaker-1 { --speaker-accent: var(--theme-danger); }
  .speaker-2 { --speaker-accent: var(--theme-switch-on); }
  .speaker-3 { --speaker-accent: var(--theme-warning); }
  .speaker-4 { --speaker-accent: var(--theme-info); }
</style>
