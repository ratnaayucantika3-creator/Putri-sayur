import 'dotenv/config';
import { loadDatabase } from './db';
import { logger } from './logger';
import { checkSupabaseHealth, getSupabaseAdmin } from './supabase';
import { syncDatabaseStateToSupabase } from './supabaseDb';

async function main() {
  const health = await checkSupabaseHealth();
  if (!health.configured) {
    logger.error('sync.not_configured', new Error('Supabase belum dikonfigurasi di .env'));
    process.exit(1);
  }
  if (!health.dbReady) {
    logger.error(
      'sync.db_not_ready',
      new Error(health.dbError || 'Database Supabase belum bisa diakses. Jalankan supabase/transactions_and_audit.sql terlebih dahulu.')
    );
    process.exit(1);
  }

  const sb = getSupabaseAdmin()!;
  const localState = loadDatabase();
  const wipeFirst = process.argv.includes('--wipe');

  logger.info('sync.started', { mode: wipeFirst ? 'wipe_and_sync' : 'upsert' });
  const summary = await syncDatabaseStateToSupabase(sb, localState, { wipeFirst });
  logger.info('sync.completed', { summary });
}

main().catch((err) => {
  logger.error('sync.failed', err);
  process.exit(1);
});
