import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The baked D-I roster file is one ~630 kB chunk (about 100 kB gzipped),
  // loaded on demand at game setup.
  build: { chunkSizeWarningLimit: 700 },
});
