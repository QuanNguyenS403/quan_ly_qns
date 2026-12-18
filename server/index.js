import 'dotenv/config';
import { createDatabase } from './db.js';
import { createApp } from './app.js';
import { syncGoogleSheetSource, syncWebsiteSitemap } from './sync.js';

const PORT = Number(process.env.PORT || 3001);
const db = createDatabase();
const app = createApp(db);

async function runAllSyncs() {
  const sources = db.prepare('SELECT * FROM sheet_sources WHERE auto_sync_enabled = 1').all();
  for (const src of sources) {
    const res = await syncGoogleSheetSource(db, src);
    console.log(`[QNS Sync] Sheet ${src.spreadsheet_id}: ${res.status} - ${res.message}`);
  }
  const webRes = await syncWebsiteSitemap(db);
  console.log(`[QNS Sync] Website: ${webRes.ok ? webRes.details : webRes.message}`);
}

app.listen(PORT, async () => {
  console.log(`[QNS Dashboard] Server listening on http://localhost:${PORT}`);
  if (process.env.APP_URL) {
    console.log(`[QNS Dashboard] Public URL: ${process.env.APP_URL}`);
  }

  // Initial background sync on startup if DB has no orders yet
  const orderCount = db.prepare('SELECT COUNT(*) AS cnt FROM orders').get().cnt;
  if (orderCount === 0 && process.env.DISABLE_STARTUP_SYNC !== '1') {
    console.log('[QNS Sync] Running initial sync from Google Sheets & quannguyens.com...');
    await runAllSyncs();
  }

  // Periodic background sync (default: every 15 minutes)
  const intervalMinutes = Number(process.env.AUTO_SYNC_INTERVAL_MINUTES ?? 15);
  if (intervalMinutes > 0 && process.env.DISABLE_STARTUP_SYNC !== '1') {
    setInterval(() => {
      runAllSyncs().catch((err) => console.error('[QNS Sync] Periodic sync error:', err.message));
    }, intervalMinutes * 60 * 1000).unref();
  }
});
