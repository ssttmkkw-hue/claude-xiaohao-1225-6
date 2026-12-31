import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The whole game (code, physics WASM, styles) is bundled into one HTML file so
// it can be hosted anywhere or simply opened from disk.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
  server: { host: true },
});
