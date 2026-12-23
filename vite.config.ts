import { defineConfig } from 'vite';
import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'openseadragon',
              test: /node_modules[\\/]openseadragon/,
              priority: 20
            },
            {
              name: 'ui-runtime',
              test: /node_modules[\\/](react(-dom)?|scheduler|@base-ui)[\\/]?/,
              priority: 20
            },
            {
              name: 'rich-text-editor',
              test: /node_modules[\\/](?:@tiptap[\\/][^\\/]+|prosemirror-[^\\/]+)[\\/]/,
              priority: 30
            },
            {
              name: 'pdiiif-export',
              test: /node_modules[\\/]@aboutgeo[\\/]pdiiif[\\/]/,
              priority: 30
            }
          ]
        }
      }
    }
  }
});