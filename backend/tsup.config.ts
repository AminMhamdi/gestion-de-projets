import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/scripts/migrate.ts', 'src/scripts/create-admin.ts', 'src/scripts/seed-demo.ts'],
  format: ['esm'],
  target: 'node20',
  outDir: 'dist',
  clean: true,
  // Le package partagé est en TypeScript : il est intégré au bundle.
  noExternal: ['@gp/shared'],
});
