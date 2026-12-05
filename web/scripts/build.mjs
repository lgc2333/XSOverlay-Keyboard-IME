// Builds one ES module for each page the plugin augments.
import { build } from 'esbuild'

const result = await build({
  entryPoints: {
    'keyboard-ime': 'src/keyboard-page-bridge.ts',
    'ime-settings': 'src/settings-page.ts',
  },
  bundle: true,
  format: 'esm',
  external: [
    '/apps/Shared/js/api.js',
    '/apps/UserInterface/Default/Shared/js/uiComponentsDropdowns.js',
  ],
  target: 'chrome120',
  // The bar keeps its rules in a stylesheet, and the injected page has no asset host,
  // so the stylesheet travels as text inside the bundle. See ADR 0028.
  loader: { '.css': 'text' },
  legalComments: 'none',
  outdir: 'dist',
  metafile: true,
})

for (const file of Object.keys(result.metafile.outputs)) console.log(`wrote ${file}`)
