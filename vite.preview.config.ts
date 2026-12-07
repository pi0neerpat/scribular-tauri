import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const root = path.dirname(fileURLToPath(import.meta.url));
const realApi = path.resolve(root, 'src/lib/api.ts');
const mockApi = path.resolve(root, 'src/preview/mock-api.ts');
const mockTauri = path.resolve(root, 'src/preview/mock-tauri.ts');

// Redirects all relative imports of src/lib/api and @tauri-apps/* to preview mocks
// without touching vite.config.ts or production builds.
function previewMocksPlugin(): Plugin {
  return {
    name: 'scribular-preview-mocks',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source.startsWith('@tauri-apps/')) return mockTauri;
      if (!importer || importer === mockApi) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && path.resolve(resolved.id) === realApi) return mockApi;
      return null;
    },
  };
}

export default defineConfig({
  plugins: [previewMocksPlugin(), svelte()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**', '**/tools/visual-loop/out/**'] },
  },
});
