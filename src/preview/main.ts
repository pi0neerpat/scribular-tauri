import { mount } from 'svelte';
import { followAccessState } from '../lib/license';
import '../theme.css';
import { installPreviewClock } from './fixtures';
import PreviewHost from './PreviewHost.svelte';

installPreviewClock();
followAccessState();

const target = document.getElementById('app')!;
const app = mount(PreviewHost, { target });

export default app;
