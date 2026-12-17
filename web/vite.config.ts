import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

// The TV view runs on older smart-TV browsers (Silk on Fire TV, LG webOS),
// so we ship only the legacy (SystemJS + polyfills) bundle, which every browser can run,
// and lower the CSS for old Chromium.
export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: ['chrome >= 53', 'safari >= 11', 'firefox >= 60', 'defaults'],
      renderModernChunks: false,
    }),
  ],
  build: {
    cssTarget: 'chrome53',
  },
  test: {
    environment: 'node',
  },
} as any);
