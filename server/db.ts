import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseState } from '../shared/types';
import { todayISO } from '../shared/formatters';
import { config } from './config';

function getDbPath(): string {
  return path.join(config.dataDir, 'database.json');
}

export function createEmptyDatabaseState(): DatabaseState {
  const users = config.bootstrapAdmin
    ? [
        {
          id: crypto.randomUUID(),
          username: config.bootstrapAdmin.username,
          password: config.bootstrapAdmin.password,
          fullName: config.bootstrapAdmin.fullName,
          role: config.bootstrapAdmin.role,
        },
      ]
    : [];

  return {
    profile: {
      storeName: '',
      tagline: '',
      logoUrl: '',
      address: '',
      phone: '',
      email: '',
      bankInfo: '',
      signerName: '',
      signerTitle: '',
      initialCapital: 0,
      initialCapitalDate: todayISO(),
    },
    users,
    units: [],
    products: [],
    departments: [],
    customers: [],
    suppliers: [],
    pics: [],
    paymentMethods: [],
    orders: [],
    payments: [],
    purchases: [],
    supplierPayments: [],
    expenses: [],
    opnames: [],
  };
}

let cachedLocalDb: DatabaseState | null = null;
let cachedMtimeMs = 0;

export function invalidateLocalDbCache(): void {
  cachedLocalDb = null;
  cachedMtimeMs = 0;
}

export function loadDatabase(): DatabaseState {
  const dbPath = getDbPath();
  if (!fs.existsSync(config.dataDir)) {
    fs.mkdirSync(config.dataDir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    const initial = createEmptyDatabaseState();
    saveDatabase(initial);
    return structuredClone(initial);
  }
  try {
    const stat = fs.statSync(dbPath);
    if (cachedLocalDb && stat.mtimeMs === cachedMtimeMs) {
      return structuredClone(cachedLocalDb);
    }
    const raw = fs.readFileSync(dbPath, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseState;
    if (!parsed.supplierPayments) parsed.supplierPayments = [];
    if (!parsed.suppliers) parsed.suppliers = [];
    if (!parsed.users) parsed.users = [];
    cachedLocalDb = parsed;
    cachedMtimeMs = stat.mtimeMs;
    return structuredClone(parsed);
  } catch (err) {
    throw new Error(`Failed to read local database (${dbPath}): ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function saveDatabase(db: DatabaseState): void {
  const dbPath = getDbPath();
  if (!fs.existsSync(config.dataDir)) {
    fs.mkdirSync(config.dataDir, { recursive: true });
  }
  const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, dbPath);
  const stat = fs.statSync(dbPath);
  cachedLocalDb = structuredClone(db);
  cachedMtimeMs = stat.mtimeMs;
}

// Serialized ACID-like transaction wrapper for local JSON storage:
// Takes a deep snapshot before mutation, guarantees sequential execution via mutex,
// and atomically rolls back if any error is thrown mid-transaction.
let writeQueue: Promise<unknown> = Promise.resolve();

export async function runLocalTransaction<T>(
  mutator: (db: DatabaseState) => Promise<T> | T
): Promise<{ result: T; before: DatabaseState; after: DatabaseState }> {
  let resolveOuter!: (v: { result: T; before: DatabaseState; after: DatabaseState }) => void;
  let rejectOuter!: (err: unknown) => void;

  const taskPromise = new Promise<{ result: T; before: DatabaseState; after: DatabaseState }>(
    (resolve, reject) => {
      resolveOuter = resolve;
      rejectOuter = reject;
    }
  );

  writeQueue = writeQueue.then(async () => {
    const before = loadDatabase();
    const working = structuredClone(before);
    try {
      const result = await mutator(working);
      saveDatabase(working);
      resolveOuter({ result, before, after: working });
    } catch (err) {
      // Atomic rollback: restore cache/disk to exact pre-transaction snapshot
      cachedLocalDb = structuredClone(before);
      rejectOuter(err);
    }
  });

  return taskPromise;
}

export function resetDatabase(): DatabaseState {
  const empty = createEmptyDatabaseState();
  saveDatabase(empty);
  return empty;
}
