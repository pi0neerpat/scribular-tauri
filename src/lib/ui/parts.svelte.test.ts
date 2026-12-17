// @vitest-environment jsdom

import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, expect, it, vi } from 'vitest';
import {
  Alert, Badge, Button, Callout, Card, ChatBubble, ChatComposer, DiffView, ReplyBar, ReplyChips, FormRow, IconButton, KeyCap, LevelMeter, Menu, Popover,
  ProgressBar, RecorderField, Ring, SearchField, SectionHeader, SectionLabel, SegmentedControl,
  Sheet, SidebarRow, Spinner, Switch, Toolbar,
  Gear, Paintbrush, Mic, Keyboard, LicenseCard, RecordDot, Doc, Search, ChevronDown, Ellipsis,
  Plus, Trash, Sparkles,
} from './index';

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).reverse().forEach((fn) => fn());
  vi.restoreAllMocks();
});

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
const text = (label: string) => snippet(`<span>${label}</span>`);

function render<Props extends Record<string, unknown>>(component: Component<Props>, props: Props) {
  const target = document.body.appendChild(document.createElement('div'));
  const app = mount(component, { target, props });
  cleanups.push(() => { void unmount(app); target.remove(); });
  flushSync();
  return target;
}

it('Button preserves native disabled, title and accessible name for each variant', () => {
  for (const variant of ['pill', 'primary', 'destructive', 'link'] as const) {
    const button = render(Button, { variant, disabled: true, title: 'Wait', 'aria-label': 'Save' }).querySelector('button')!;
    expect(button.matches(`.${variant}:disabled[title="Wait"][aria-label="Save"]`)).toBe(true);
    expect(button.type).toBe('button');
  }
});

it('IconButton is a named, disabled button', () => {
  expect(render(IconButton, { 'aria-label': 'Add', disabled: true })
    .querySelector('button.icon[aria-label="Add"]:disabled')).not.toBeNull();
});

it('Switch toggles its native checkbox by label', () => {
  const onchange = vi.fn();
  const target = render(Switch, { id: 'setting', checked: true, onchange });
  const input = target.querySelector('input[type="checkbox"]') as HTMLInputElement;
  const label = target.appendChild(document.createElement('label'));
  label.htmlFor = 'setting';
  label.textContent = 'Enable updates';
  expect(input.labels?.[0]?.textContent).toBe('Enable updates');
  expect(input.checked).toBe(true);
  label.click();
  expect(input.checked).toBe(false);
  expect(onchange).toHaveBeenCalledOnce();
});

it('SegmentedControl exposes a named group and switches native selection', () => {
  const target = render(SegmentedControl, { label: 'Mode', value: 'a', options: [
    { label: 'Auto', value: 'a' }, { label: 'Light', value: 'l' },
  ] });
  const radios = target.querySelectorAll<HTMLInputElement>('[role="radiogroup"][aria-label="Mode"] input[type="radio"]');
  expect(radios[0].labels?.[0]?.textContent?.trim()).toBe('Auto');
  expect(radios[0].checked).toBe(true);
  radios[1].click();
  flushSync();
  expect(radios[1].checked).toBe(true);
  expect(radios[0].checked).toBe(false);
});

it('Card groups its content under a name when supplied', () => {
  const children = text('Option');
  expect(render(Card, { label: 'Settings', children }).querySelector('[role="group"][aria-label="Settings"]')?.textContent).toBe('Option');
  expect(render(Card, { children }).querySelector('[role="group"]')).toBeNull();
});

it('FormRow associates its title with the trailing control and renders the caption', () => {
  const target = render(FormRow, { title: 'Name', for: 'row-control', caption: 'Required', children: snippet('<input id="row-control" disabled />') });
  expect(target.querySelector('label')?.control).toBe(target.querySelector('input:disabled'));
  expect(target.querySelector('label')?.textContent).toBe('Name');
  expect(target.textContent).toContain('Required');
});

it('FormRow can avoid a duplicate accessible title without breaking label clicks', () => {
  const target = render(FormRow, { title: 'Updates', for: 'updates', controlNamesTitle: true,
    children: snippet('<input id="updates" type="checkbox" aria-label="Updates" />') });
  const label = target.querySelector<HTMLLabelElement>('label[aria-hidden="true"]')!;
  const checkbox = target.querySelector<HTMLInputElement>('input[aria-label="Updates"]')!;
  expect(checkbox.checked).toBe(false);
  label.click();
  expect(checkbox.checked).toBe(true);
});

it('SectionLabel renders a heading with optional trailing detail', () => {
  expect(render(SectionLabel, { label: 'Storage', detail: 'Local' }).querySelector('h2 span')?.textContent).toBe('Local');
  expect(render(SectionLabel, { label: 'Storage' }).querySelector('h2')?.textContent).toBe('Storage');
});

it('Badge exposes text and its blue state', () => {
  expect(render(Badge, { tone: 'blue' as const, children: text('Trial') }).querySelector('span.blue')?.textContent).toBe('Trial');
});

it.each(['info', 'warning', 'error'] as const)('Callout exposes %s content at the requested urgency', (tone) => {
  const role = tone === 'error' ? 'alert' : 'status';
  expect(render(Callout, { role, tone, children: text('Notice') }).querySelector(`.${tone}[role="${role}"]`)?.textContent).toBe('Notice');
});

// jsdom does not implement modal top-layer behavior. Assert the native calls and cancel routing.
function mockModal() {
  const prototype = HTMLDialogElement.prototype;
  const show = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  const close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
  Object.defineProperties(prototype, {
    showModal: { configurable: true, value: show }, close: { configurable: true, value: close },
  });
  cleanups.push(() => {
    Reflect.deleteProperty(prototype, 'showModal');
    Reflect.deleteProperty(prototype, 'close');
  });
  return show;
}

it('Sheet requests a modal when open and routes native Escape/cancel to its owner', () => {
  const show = mockModal();
  const onCancel = vi.fn();
  const children = text('Draft');
  expect(render(Sheet, { label: 'Note', open: false, children, onCancel }).querySelector('dialog[open]')).toBeNull();
  const dialog = render(Sheet, { label: 'Note', open: true, children, onCancel })
    .querySelector('dialog[open][data-system-dialog][role="dialog"][aria-label="Note"][aria-modal="true"]')!;
  expect(dialog.textContent).toBe('Draft');
  expect(show).toHaveBeenCalledOnce();
  expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
  expect(onCancel).toHaveBeenCalledOnce();
});

it('Alert makes Cancel the default action for a destructive confirmation', () => {
  mockModal();
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const dialog = render(Alert, { label: 'Delete note?', open: true, destructive: true, confirmLabel: 'Delete', onConfirm, onCancel })
    .querySelector('dialog[open][role="alertdialog"][aria-label="Delete note?"]')!;
  const cancel = dialog.querySelector<HTMLButtonElement>('button[autofocus]')!;
  expect(cancel.textContent).toBe('Cancel');
  cancel.click();
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
});

it('Popover renders named content only when open', () => {
  const children = text('Details');
  const props = { role: 'group' as const, 'aria-label': 'Options', children };
  expect(render(Popover, { ...props, open: false }).querySelector('[role="group"]')).toBeNull();
  expect(render(Popover, { ...props, open: true }).querySelector('[role="group"][aria-label="Options"]')?.textContent).toBe('Details');
});

it('Menu navigates by keyboard, cannot activate a disabled item, and restores focus on Escape', () => {
  const opener = document.body.appendChild(document.createElement('button'));
  cleanups.push(() => opener.remove());
  opener.focus();
  const action = vi.fn();
  const onDismiss = vi.fn();
  const items = [{ label: 'Copy', action }, { label: 'Delete', action, disabled: true }];
  const target = render(Menu, { label: 'Actions', items, onDismiss });
  const [copy, remove] = target.querySelectorAll<HTMLButtonElement>('[role="menu"][aria-label="Actions"] button[role="menuitem"]');
  expect(copy.textContent).toBe('Copy');
  expect(document.activeElement).toBe(copy);
  const key = (element: HTMLElement, key: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  key(copy, 'ArrowDown');
  expect(document.activeElement).toBe(remove);
  expect(remove.getAttribute('aria-disabled')).toBe('true');
  remove.click();
  expect(action).not.toHaveBeenCalled();
  key(remove, 'Escape');
  expect(onDismiss).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(opener);
});

it('Menu keeps focus inside when an action replaces its items and restores the opener on Escape', async () => {
  const opener = document.body.appendChild(document.createElement('button'));
  cleanups.push(() => opener.remove());
  opener.focus();
  const onDismiss = vi.fn();
  const confirm = vi.fn();
  const items = writable<{ label: string; action: () => void; keepOpen?: boolean; destructive?: boolean; disabled?: boolean }[]>([
    { label: 'Delete', keepOpen: true, action: () => items.set([
      { label: 'Unavailable', disabled: true, action: vi.fn() },
      { label: 'Confirm Delete', destructive: true, action: confirm },
    ]) },
  ]);
  const currentItems = fromStore(items);
  const target = render(Menu, { label: 'Actions', get items() { return currentItems.current; }, onDismiss });
  const menu = target.querySelector<HTMLElement>('[role="menu"]')!;
  menu.querySelector('button')!.click();
  expect(menu.contains(document.activeElement)).toBe(true);
  await tick();
  const destructive = menu.querySelector('button.destructive');
  expect(destructive?.textContent).toBe('Confirm Delete');
  expect(document.activeElement).toBe(destructive);
  expect(onDismiss).not.toHaveBeenCalled();
  destructive!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(onDismiss).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(opener);
});

it('SidebarRow marks the selected native button as current', () => {
  const button = render(SidebarRow, { selected: true, children: text('Notes') }).querySelector('button[aria-current="page"]');
  expect(button?.textContent).toBe('Notes');
});

it('SectionHeader renders its heading and optional actions', () => {
  const target = render(SectionHeader, { label: 'Sessions', children: snippet('<button disabled>New</button>') });
  expect(target.querySelector('header h2')?.textContent).toBe('Sessions');
  expect(target.querySelector('button:disabled')?.textContent).toBe('New');
});

it('SearchField exposes the native search field, name and value', () => {
  const input = render(SearchField, { 'aria-label': 'Find notes', value: 'Meeting' }).querySelector<HTMLInputElement>('input[type="search"][aria-label="Find notes"]');
  expect(input?.value).toBe('Meeting');
  expect(input?.closest('label')?.control).toBe(input);
});

it('SearchField shows the design\'s ⌕ glyph without adding it to the field name', () => {
  const glyph = render(SearchField, { 'aria-label': 'Find notes' }).querySelector('label > .glyph');
  expect(glyph?.textContent).toBe('⌕');
  expect(glyph?.getAttribute('aria-hidden')).toBe('true');
});

it('Toolbar is a named drag region without making its controls draggable', () => {
  const toolbar = render(Toolbar, { label: 'Document', children: snippet('<button>Save</button>') }).querySelector('[role="toolbar"][aria-label="Document"][data-tauri-drag-region]');
  expect(toolbar?.querySelector('button:not([data-tauri-drag-region])')?.textContent).toBe('Save');
});

it('KeyCap displays the key and provides an optional readable label', () => {
  expect(render(KeyCap, { key: '⌘', label: 'Command' }).querySelector('kbd[role="img"][aria-label="Command"]')?.textContent).toBe('⌘');
  expect(render(KeyCap, { key: 'A' }).querySelector('kbd:not([role])')?.textContent).toBe('A');
});

it('RecorderField exposes its pressed state without owning recording', () => {
  expect(render(RecorderField, { 'aria-label': 'Record shortcut', recording: true })
    .querySelector('button[aria-label="Record shortcut"][aria-pressed="true"]')).not.toBeNull();
});

it('LevelMeter exposes a native meter with its name and level', () => {
  const meter = render(LevelMeter, { label: 'Input level', value: .5 }).querySelector('meter[aria-label="Input level"]') as HTMLMeterElement;
  expect(meter.value).toBe(.5);
});

it('ProgressBar preserves its native label and determinate value', () => {
  const progress = render(ProgressBar, { 'aria-label': 'Download', value: 3, max: 5 }).querySelector('progress[aria-label="Download"]') as HTMLProgressElement;
  expect(progress.position).toBe(.6);
});

it('Spinner announces its active state', () => {
  expect(render(Spinner, { label: 'Loading' }).querySelector('[role="status"][aria-label="Loading"]')?.textContent).toBe('Loading');
});

it.each([[120, 100], [-1, 0], [NaN, 0], [Infinity, 0]])('Ring bounds progress value %s to %s', (value, bounded) => {
  const ring = render(Ring, { label: 'Working', value }).querySelector('[role="progressbar"][aria-label="Working"]');
  expect(ring?.getAttribute('aria-valuenow')).toBe(String(bounded));
  expect(ring?.querySelector('circle[pathLength]')?.getAttribute('stroke-dasharray')).toBe(`${bounded} 100`);
});

it.each(Object.entries({ Gear, Paintbrush, Mic, Keyboard, LicenseCard, RecordDot, Doc, Search, ChevronDown, Ellipsis, Plus, Trash, Sparkles }))('%s is decorative by default and named when requested', (name, icon) => {
  expect(render(icon, {}).querySelector('svg[aria-hidden="true"][stroke="currentColor"]')).not.toBeNull();
  const svg = render(icon, { label: name, size: 24 }).querySelector('svg[role="img"][width="24"]');
  expect(svg?.getAttribute('aria-label')).toBe(name);
  expect(svg?.getAttribute('aria-hidden')).not.toBe('true');
});

it('shared parts have no hex or rgb color literals, including icons', () => {
  const sources = import.meta.glob<string>('./**/*.svelte', { eager: true, query: '?raw', import: 'default' });
  expect(Object.keys(sources)).toContain('./Button.svelte');
  expect(Object.keys(sources)).toContain('./icons/Gear.svelte');
  for (const [path, source] of Object.entries(sources)) {
    expect(source, path).not.toMatch(/#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b|\brgba?\s*\(/i);
  }
});


it('ChatBubble labels Coach messages while showing person replies on their own', () => {
  const children = text('Try a shorter note');
  expect(render(ChatBubble, { children }).textContent).toContain('Coach');
  expect(render(ChatBubble, { showLabel: false, children }).textContent?.trim()).toBe('Try a shorter note');
  const person = render(ChatBubble, { side: 'person', children });
  expect(person.textContent?.trim()).toBe('Try a shorter note');
  expect(person.querySelector('.person')).not.toBeNull();
});

it('ChatComposer sends a nonempty reply or exposes a separate stop action', () => {
  const onSend = vi.fn();
  const composer = render(ChatComposer, { label: 'Reply', onSend });
  const send = composer.querySelector<HTMLButtonElement>('button[aria-label="Send"]')!;
  expect(send.disabled).toBe(true);
  const input = composer.querySelector<HTMLInputElement>('input[aria-label="Reply"]')!;
  input.value = '  Shorter  ';
  input.dispatchEvent(new Event('input'));
  flushSync();
  expect(send.disabled).toBe(false);
  send.click();
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Shorter');

  const onStop = vi.fn();
  const working = render(ChatComposer, { label: 'Reply', onSend, onStop, value: 'Shorter', disabled: true });
  expect(working.querySelector('input:disabled')).not.toBeNull();
  working.querySelector<HTMLButtonElement>('button[aria-label="Stop"]')!.click();
  expect(onStop).toHaveBeenCalledOnce();
  expect(onSend).toHaveBeenCalledTimes(1);
});

it('ChatComposer displays the waveform immediately before the mic only while recording', () => {
  const props = { label: 'Reply', onSend: vi.fn(), onVoiceToggle: vi.fn(), voiceBars: [0.2, 0.7] };
  const recording = render(ChatComposer, { ...props, voiceState: 'recording' });
  const waveform = recording.querySelector('form .waveform');
  expect(waveform?.nextElementSibling).toBe(recording.querySelector('button[aria-label="Stop dictating"]'));
  expect(waveform?.querySelectorAll('.bar')).toHaveLength(2);
  for (const voiceState of ['idle', 'transcribing'] as const) {
    expect(render(ChatComposer, { ...props, voiceState }).querySelector('.waveform')).toBeNull();
  }
});

it('DiffView marks duplicate lines and keeps the diff in reading order', () => {
  const target = render(DiffView, {
    before: 'Data:\nKeep this.\nKeep this.\nPlan:',
    after: 'Data:\nKeep this.\nAdd this.\nPlan:', headings: ['Data', 'Plan'],
  });
  const diff = target.querySelector('[role="group"][aria-label="Note changes"]')!;
  expect([...diff.children].map((row) => row.textContent)).toEqual(['Data:', 'Keep this.', 'KeepAdd this.', 'Plan:']);
  expect(diff.querySelector('del')?.textContent).toBe('Keep');
  expect(diff.querySelector('ins')?.textContent).toBe('Add');
  expect(target.querySelector('strong')?.textContent).toBe('Data:');
});

it('DiffView marks inline edits while leaving section headings and shared text plain', () => {
  const target = render(DiffView, {
    before: 'Data: Client felt tired after lunch. They took a walk.\nAssessment: Mood was flat.',
    after: 'Data: Client felt better after lunch.\nAssessment: Mood was stable.\nPlan: Follow up.',
    headings: ['Data', 'Assessment', 'Plan'],
  });
  const rows = target.querySelector('[aria-label="Note changes"]')!.children;
  expect([...rows].slice(0, 2).map((row) => row.firstElementChild?.textContent)).toEqual(['Data:', 'Assessment:']);
  expect([...rows[0].querySelectorAll('del, ins')].map((edit) => [edit.tagName, edit.textContent])).toEqual([
    ['DEL', 'tired'], ['INS', 'better'], ['DEL', 'They took a walk.'],
  ]);
  expect([...rows[0].childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent === ' after lunch. ')).toBe(true);
  expect(rows[1].querySelector('del')?.textContent).toBe('flat.');
  expect(rows[2].matches('.section')).toBe(true);
  expect(rows[2].querySelector('ins strong')?.textContent).toBe('Plan:');
});

it('DiffView keeps spacing outside edits and never renders empty highlights', () => {
  const edited = render(DiffView, { before: 'Data: Client slept well.', after: 'Data: Client rested well and ate.', headings: ['Data'] });
  const edits = [...edited.querySelectorAll('del, ins')];
  expect(edits.map((edit) => [edit.tagName, edit.textContent])).toEqual([['DEL', 'slept well.'], ['INS', 'rested well and ate.']]);
  expect(edits.every((edit) => edit.textContent === edit.textContent?.trim())).toBe(true);

  const spacing = render(DiffView, {
    before: 'Data: Client slept well.\nPlan: Walk daily.',
    after: 'Data: Client slept  well.\n\nPlan: Walk daily.',
    headings: ['Data', 'Plan'],
  });
  expect(spacing.querySelectorAll('del, ins')).toHaveLength(0);
  expect(spacing.querySelector('[aria-label="Note changes"]')?.textContent).toContain('Client slept  well.');
});

it('DiffView keeps the gap between a deleted run and the kept text after it', () => {
  const target = render(DiffView, { before: 'A b. C d.', after: 'C d.' });
  const row = target.querySelector('[aria-label="Note changes"]')!;
  expect(row.querySelector('del')?.textContent).toBe('A b.');
  expect(row.querySelectorAll('ins')).toHaveLength(0);
  expect(row.textContent?.trim()).toBe('A b. C d.');
  expect(row.innerHTML.replace(/<!---->/g, '')).toMatch(/<del[^>]*>A b\.<\/del> C d\./);
});

it('ReplyChips gives terse chips a fuller accessible name', () => {
  const chips = render(ReplyChips, { options: ['Shorter', 'Add a section'], names: { Shorter: 'Make it shorter' }, onReply: vi.fn() });
  const [shorter, add] = chips.querySelectorAll('button');
  expect(shorter.textContent).toBe('Shorter');
  expect(shorter.getAttribute('aria-label')).toBe('Make it shorter');
  expect(add.hasAttribute('aria-label')).toBe(false);
});

it('ReplyChips dispatches a reply and skip separately and supports disabled actions', () => {
  const onReply = vi.fn();
  const onSkip = vi.fn();
  const props = { options: ['Shorter'], onReply, skipLabel: 'Skip', onSkip };
  const buttons = render(ReplyChips, props).querySelectorAll('button');
  buttons[0].click();
  buttons[1].click();
  expect(onReply).toHaveBeenCalledExactlyOnceWith('Shorter');
  expect(onSkip).toHaveBeenCalledOnce();
  expect(render(ReplyChips, { ...props, disabled: true }).querySelectorAll('button:disabled')).toHaveLength(2);
});

it('ReplyBar groups the supplied actions under its visible prompt', () => {
  const bar = render(ReplyBar, { label: 'Choose one:', children: snippet('<button>Use This</button>') });
  const group = bar.querySelector('[role="group"][aria-label="Choose one:"]');
  expect(group?.textContent).toContain('Choose one:');
  expect(group?.querySelector('button')?.textContent).toBe('Use This');
});
