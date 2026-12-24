import { defineConfig, loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
const fitLicense = readFileSync(
  new URL('./node_modules/fit-file-parser/LICENSE', import.meta.url),
  'utf8',
);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: env.VITE_BASE_PATH || './',
    // Android 12 may still use the stock WebView. Keep max-width media queries
    // in the generated CSS, including for the mobile toolbar and bottom tabs.
    build: { target: ['chrome91', 'safari16', 'firefox114'], cssTarget: ['chrome91', 'safari16', 'firefox114'] },
    worker: { rollupOptions: { output: { banner: '/*!\n' + fitLicense + '\n*/' } } },
    server: { host: '127.0.0.1', port: 5177, strictPort: true },
  };
});
