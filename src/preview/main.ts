import { mount } from 'svelte';
import { followAccessState } from '../lib/license';
import '../theme.css';
import { installPreviewClock } from './fixtures';
import { getPreviewConfig } from './mock-api';
import PreviewHost from './PreviewHost.svelte';

installPreviewClock(getPreviewConfig().epoch);
followAccessState();

const target = document.getElementById('app')!;
const app = mount(PreviewHost, { target });

export default app;
