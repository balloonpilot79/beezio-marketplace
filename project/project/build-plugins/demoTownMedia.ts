import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import type { Plugin } from 'vite';

const directory = new URL('../demo-town/media/', import.meta.url);
const prefix = '/demo-town-media/inventory/';

export function demoTownMedia(): Plugin {
  let images: Map<string, Uint8Array> | undefined;
  function readImages() {
    if (images) return images;
    images = new Map();
    for (const archive of readdirSync(fileURLToPath(directory)).filter(name => name.endsWith('.zip'))) {
      for (const [name, image] of Object.entries(unzipSync(readFileSync(new URL(archive, directory))))) {
        if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)?\.webp$/.test(name)) continue;
        images.set(prefix + name, image);
      }
    }
    return images;
  }

  return {
    name: 'beezio-demo-town-media',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0];
        if (!path?.startsWith(prefix)) return next();
        const image = readImages().get(path);
        if (!image) return next();
        response.setHeader('Content-Type', 'image/webp');
        response.end(image);
      });
    },
    generateBundle() {
      for (const [path, image] of readImages()) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: image });
      }
    },
  };
}
