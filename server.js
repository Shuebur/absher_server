// Local / VPS entry point:  node server.js
const app = require('./app');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

db.ready()
  .then(() => {
    app.listen(PORT, HOST, () => {
      console.log(`DEMO API listening on http://${HOST}:${PORT}`);
      console.log('Demo logins -> DEMO1001 / password123, DEMO1002 / password123');
    });
  })
  .catch(async (err) => {
    console.error('Failed to connect to PostgreSQL:', err.message);
    await db.disconnectDB().catch(() => {}); // also stops embedded PostgreSQL if it started
    process.exit(1);
  });

async function shutdown() {
  await db.disconnectDB().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
