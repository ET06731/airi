import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['./src/run.ts'],
  outDir: './dist',
  format: ['esm'],
  dts: true,
})
