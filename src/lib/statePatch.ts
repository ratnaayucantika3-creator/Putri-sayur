import {
  normalizeProductName,
  type CustomerProductPrice,
  type DatabaseState,
  type SalesOrder,
  type StockPurchase,
  type StoreProfile,
} from '../../shared/types';
import type { CollectionKey } from '../api';

type AnyRecord = { id: string; [key: string]: unknown };

export function patchCreateInState(
  db: DatabaseState,
  col: CollectionKey,
  created: unknown
): DatabaseState {
  if (!created || typeof created !== 'object') return db;
  const item = created as AnyRecord;
  const prevList = ((db[col] as unknown as AnyRecord[] | undefined) || []).slice();

  if (col === 'customerPrices') {
    const cp = created as CustomerProductPrice;
    const custKey = cp.customerName.trim().toUpperCase();
    const prodKey = normalizeProductName(cp.productName);
    const idx = prevList.findIndex((existing) => {
      const e = existing as unknown as CustomerProductPrice;
      return (
        e.id === cp.id ||
        (e.customerName.trim().toUpperCase() === custKey &&
          normalizeProductName(e.productName) === prodKey)
      );
    });
    if (idx >= 0) prevList[idx] = item;
    else prevList.push(item);
  } else {
    const idx = prevList.findIndex((x) => x.id === item.id);
    if (idx >= 0) prevList[idx] = item;
    else prevList.push(item);
  }

  return {
    ...db,
    [col]: prevList,
  };
}

export function patchUpdateInState(
  db: DatabaseState,
  col: CollectionKey,
  id: string,
  updated: unknown
): DatabaseState {
  if (!updated || typeof updated !== 'object') return db;
  const item = updated as AnyRecord;
  const prevList = ((db[col] as unknown as AnyRecord[] | undefined) || []).slice();
  const idx = prevList.findIndex((x) => x.id === id || x.id === item.id);
  if (idx >= 0) prevList[idx] = item;
  else prevList.push(item);

  const next: DatabaseState = {
    ...db,
    [col]: prevList,
  };

  if (col === 'orders') {
    const ord = updated as SalesOrder;
    next.payments = (db.payments || []).map((p) =>
      p.orderId === id
        ? { ...p, noPr: ord.noPr, noPo: ord.noPo, customerName: ord.customerName }
        : p
    );
  } else if (col === 'purchases') {
    const pur = updated as StockPurchase;
    next.supplierPayments = (db.supplierPayments || []).map((sp) =>
      sp.purchaseId === id
        ? { ...sp, invoiceNumber: pur.invoiceNumber, supplierName: pur.supplierName }
        : sp
    );
  }

  return next;
}

export function patchDeleteInState(
  db: DatabaseState,
  col: CollectionKey,
  id: string
): DatabaseState {
  const prevList = (db[col] as unknown as AnyRecord[] | undefined) || [];
  const next: DatabaseState = {
    ...db,
    [col]: prevList.filter((x) => x.id !== id),
  };

  if (col === 'orders') {
    next.payments = (db.payments || []).filter((p) => p.orderId !== id);
  } else if (col === 'purchases') {
    next.supplierPayments = (db.supplierPayments || []).filter((sp) => sp.purchaseId !== id);
  }

  return next;
}

export function patchProfileInState(db: DatabaseState, profile: StoreProfile): DatabaseState {
  return {
    ...db,
    profile: { ...db.profile, ...profile },
  };
}
