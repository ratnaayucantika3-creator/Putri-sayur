import path from 'node:path';

function parseNum(raw: string | undefined, fallback: number, min = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return /^(1|true|yes|on)$/i.test(raw.trim());
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  serviceName: string;
  corsOrigins: string | string[];
  jsonBodyLimit: string;
  dataDir: string;
  uploadsDir: string;
  txDir: string;
  backupDir: string;
  supabase: {
    url: string;
    serviceKey: string;
    anonKey: string;
    bucket: string;
    isConfigured: boolean;
  };
  db: {
    cacheTtlMs: number;
  };
  tx: {
    archiveAfterDays: number;
    diskThresholdPercent: number;
    maxLogMb: number;
    backupCheckIntervalMinutes: number;
    uploadBackupToSupabase: boolean;
  };
  logging: {
    format: 'json' | 'pretty';
    level: 'debug' | 'info' | 'warn' | 'error';
    logDbPayload: boolean;
    maxBodyChars: number;
  };
  bootstrapAdmin: {
    username: string;
    password: string;
    fullName: string;
    role: string;
  } | null;
}

export function loadConfig(): AppConfig {
  const cwd = process.cwd();
  const dataDir = path.resolve(cwd, process.env.DATA_DIR?.trim() || 'data');
  const uploadsDir = path.resolve(dataDir, 'uploads');
  const txDir = path.resolve(cwd, process.env.TX_DIR?.trim() || path.join('data', 'transactions'));
  const backupDir = path.resolve(cwd, process.env.BACKUP_DIR?.trim() || path.join('data', 'backups'));

  const supabaseUrl = process.env.SUPABASE_URL?.trim() || '';
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    '';
  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || '';

  const corsRaw = process.env.CORS_ORIGINS?.trim() || '*';
  const corsOrigins =
    corsRaw === '*'
      ? '*'
      : corsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  const rawFormat = (process.env.LOG_FORMAT || 'json').trim().toLowerCase();
  const format: 'json' | 'pretty' = rawFormat === 'pretty' ? 'pretty' : 'json';

  const rawLevel = (process.env.LOG_LEVEL || 'info').trim().toLowerCase();
  const level: 'debug' | 'info' | 'warn' | 'error' =
    rawLevel === 'debug' || rawLevel === 'warn' || rawLevel === 'error' ? rawLevel : 'info';

  const bootUser = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim() || '';
  const bootPass = process.env.BOOTSTRAP_ADMIN_PASSWORD?.trim() || '';

  return {
    port: parseNum(process.env.PORT, 3001, 1),
    host: process.env.HOST?.trim() || '0.0.0.0',
    nodeEnv: process.env.NODE_ENV?.trim() || 'development',
    serviceName: process.env.SERVICE_NAME?.trim() || 'segar-erp-api',
    corsOrigins,
    jsonBodyLimit: process.env.JSON_BODY_LIMIT?.trim() || '15mb',
    dataDir,
    uploadsDir,
    txDir,
    backupDir,
    supabase: {
      url: supabaseUrl,
      serviceKey,
      anonKey,
      bucket,
      isConfigured: Boolean(
        supabaseUrl &&
          serviceKey &&
          !supabaseUrl.includes('YOUR_PROJECT_REF') &&
          !serviceKey.includes('YOUR_SUPABASE')
      ),
    },
    db: {
      cacheTtlMs: parseNum(process.env.DB_CACHE_TTL_MS, 3000, 0),
    },
    tx: {
      archiveAfterDays: parseNum(process.env.TX_ARCHIVE_AFTER_DAYS, 30, 1),
      diskThresholdPercent: parseNum(process.env.TX_DISK_THRESHOLD_PERCENT, 85, 50),
      maxLogMb: parseNum(process.env.TX_MAX_LOG_MB, 25, 1),
      backupCheckIntervalMinutes: parseNum(process.env.TX_BACKUP_CHECK_INTERVAL_MINUTES, 360, 1),
      uploadBackupToSupabase: parseBool(process.env.TX_BACKUP_UPLOAD_TO_SUPABASE, true),
    },
    logging: {
      format,
      level,
      logDbPayload: parseBool(process.env.LOG_DB_PAYLOAD, true),
      maxBodyChars: parseNum(process.env.LOG_MAX_BODY_CHARS, 4000, 256),
    },
    bootstrapAdmin:
      bootUser && bootPass
        ? {
            username: bootUser,
            password: bootPass,
            fullName: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || bootUser,
            role: process.env.BOOTSTRAP_ADMIN_ROLE?.trim() || 'Administrator',
          }
        : null,
  };
}

export const config = loadConfig();
