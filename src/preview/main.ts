import { mount } from 'svelte';
import { followAccessState } from '../lib/license';
import '../theme.css';
import PreviewHost from './PreviewHost.svelte';

followAccessState();

const target = document.getElementById('app')!;
const app = mount(PreviewHost, { target });

export default app;
