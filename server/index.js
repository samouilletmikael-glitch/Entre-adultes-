import { createApp } from './app.js';
import { seedIfEmpty } from './seed.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

let seeded = 0;
try {
  seeded = seedIfEmpty().seeded;
} catch (error) {
  console.error('[seed] impossible de créer les profils de démonstration :', error);
}

const app = createApp();
const server = app.listen(port, host, () => {
  console.log(
    `Entre adultes — serveur prêt sur http://${host}:${port}${seeded ? ` (${seeded} profils de démonstration créés)` : ''}`,
  );
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
