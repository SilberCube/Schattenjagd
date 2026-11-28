// Nur für `npm run test:server` (braucht den laufenden lokalen Server: npm run server)
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { environment: 'node', include: ['scripts/server.e2e.ts'], testTimeout: 20000 } });
