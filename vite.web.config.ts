import { defineConfig } from 'vite';
import path from 'node:path';
import { OFFICIAL_SITE_ORIGIN } from './src/siteConfig';

export default defineConfig({
  root: path.resolve(__dirname, 'website'),
  base: './',
  publicDir: path.resolve(__dirname, 'website/public'),
  plugins: [
    {
      name: 'sync-official-site-meta',
      transformIndexHtml(html) {
        return html
          .replace(
            /(<meta\s+property="og:url"\s+content=")[^"]+("\s*\/?>)/g,
            `$1${OFFICIAL_SITE_ORIGIN}/$2`,
          )
          .replace(
            /(<meta\s+property="og:image"\s+content=")[^"]*\/assets\/([^"]+("\s*\/?>))/g,
            `$1${OFFICIAL_SITE_ORIGIN}/assets/$2`,
          );
      },
    },
  ],
  build: {
    outDir: path.resolve(__dirname, 'dist-web'),
    emptyOutDir: true,
    assetsInlineLimit: 4096,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'website/index.html'),
        privacy: path.resolve(__dirname, 'website/privacy.html'),
        share: path.resolve(__dirname, 'website/share.html'),
      },
    },
  },
});
