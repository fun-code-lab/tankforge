import { defineConfig } from 'vite';
import { buildPolicy } from './scripts/csp.ts';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'built-page-csp',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler: () => [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: buildPolicy(),
            },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
  ],
});
