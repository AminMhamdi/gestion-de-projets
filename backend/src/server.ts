import { config } from './config.js';
import { createApp } from './app.js';
import { pool } from './db/pool.js';

const app = createApp();
const server = app.listen(config.PORT, () => {
  console.log(`API démarrée sur http://localhost:${config.PORT} (${config.NODE_ENV})`);
});

const shutdown = () => {
  server.close(() => void pool.end().then(() => process.exit(0)));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
