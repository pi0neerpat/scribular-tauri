<script lang="ts">
  import { openPrivacySettings } from '../api';
  import type { Privacy } from '../types/Privacy';
  import { Button, Callout } from '../ui';

  let { pane }: { pane: Privacy } = $props();
</script>

<Callout role="alert" tone="warning">
  {pane === 'microphone' ? 'Microphone access is off.' : 'App audio permission is required or unconfirmed.'}
  <Button onclick={() => openPrivacySettings(pane)}>{pane === 'systemAudio' ? 'Reopen System Audio Settings' : 'Open Microphone Settings'}</Button>
</Callout>
