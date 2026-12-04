import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { demoTownMedia } from './build-plugins/demoTownMedia';

export default defineConfig({
  plugins: [react(), demoTownMedia()],
  build: {
    manifest: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        localDirectory: fileURLToPath(new URL('./local-directory/index.html', import.meta.url)),
        demoTown: fileURLToPath(new URL('./demo-town/index.html', import.meta.url)),
      },
    },
    // Preserve the Vite 5 browser support range when updating the build tool.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  server: {
    port: 3000,
    host: true,
    strictPort: false,
  },
  preview: {
    port: 3000,
    host: true,
    strictPort: false,
  },
});
