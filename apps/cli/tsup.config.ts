import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  format: ['esm'],
  outDir: 'dist',
  clean: true,
  dts: false,
  sourcemap: true,
  target: 'node20',
  platform: 'node',
  shims: false,
  bundle: true,
  splitting: false,
  // Bundle this repository's workspace code into the CLI artifact so the
  // published command cannot resolve a different public package with the
  // same version number. Browser engines remain optional runtime deps.
  external: [
    // Browser engines are optional and are only needed for browser adapters.
    'playwright',
    'puppeteer',
    // Packages with runtime data files or dynamic CommonJS built-in loading
    // must stay external for Node to resolve them in their package context.
    'jsdom',
    'css-tree',
    'global-agent',
    'http-proxy-agent',
    'https-proxy-agent',
    'node-fetch-native',
    'postcss',
    '@babel/parser',
    '@babel/traverse',
    '@babel/types',
  ],
});
