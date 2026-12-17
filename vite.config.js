import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Writes the list of built files into dist/sw.js so the service worker caches
// the whole app (scripts, styles, the roster chunk) on the first visit, not
// only after a second online visit.
function precacheBuildFiles() {
  let outDir = 'dist';
  let files = [];
  return {
    name: 'precache-build-files',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_options, bundle) {
      files = Object.keys(bundle)
        .filter((f) => f.startsWith('assets/'))
        .map((f) => `/${f}`)
        .sort();
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js');
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 10);
      const sw = readFileSync(swPath, 'utf8')
        .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
        .replace('const BUILD_FILES = [];', `const BUILD_FILES = ${JSON.stringify(files)};`);
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), precacheBuildFiles()],
  // The baked D-I roster file is one ~630 kB chunk (about 100 kB gzipped),
  // loaded on demand at game setup.
  build: { chunkSizeWarningLimit: 700 },
});
