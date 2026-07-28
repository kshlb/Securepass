import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        workspace: resolve(process.cwd(), 'index.html'),
        popup: resolve(process.cwd(), 'popup.html')
      }
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: { reporter: ['text', 'html'] }
  }
});
