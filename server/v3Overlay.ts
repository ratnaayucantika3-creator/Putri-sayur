import fs from 'node:fs';
import path from 'node:path';
import type {
  CustomerProductPrice,
  OrderDeliveryStatus,
  OrderItemFulfillmentStatus,
} from '../shared/types';
import { config } from './config';

function ensureDataDir(): boolean {
  try {
    if (!fs.existsSync(config.dataDir)) {
      fs.mkdirSync(config.dataDir, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

function getCustomerPricesPath(): string {
  return path.join(config.dataDir, 'customer-prices.json');
}

export function loadOverlayCustomerPrices(): CustomerProductPrice[] {
  try {
    const p = getCustomerPricesPath();
    if (!fs.existsSync(p)) return [];
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return Array.isArray(raw) ? (raw as CustomerProductPrice[]) : [];
  } catch {
    return [];
  }
}

export function saveOverlayCustomerPrices(list: CustomerProductPrice[]): void {
  try {
    if (!ensureDataDir()) return;
    const p = getCustomerPricesPath();
    const tmp = `${p}.${process.pid || 0}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf-8');
    fs.renameSync(tmp, p);
  } catch {
  }
}

export interface OrderV3Overlay {
  deliveryStatus?: OrderDeliveryStatus;
  deliveryDate?: string;
  suratJalanNumber?: string;
  batchLabel?: string;
  parentOrderId?: string;
  itemsById?: Record<
    string,
    {
      buyerPic?: string;
      fulfillmentStatus?: OrderItemFulfillmentStatus;
      shortfallNote?: string;
    }
  >;
}

function getOrderOverlayPath(): string {
  return path.join(config.dataDir, 'order-v3-meta.json');
}

export function loadOrderOverlayMap(): Record<string, OrderV3Overlay> {
  try {
    const p = getOrderOverlayPath();
    if (!fs.existsSync(p)) return {};
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return raw && typeof raw === 'object' ? (raw as Record<string, OrderV3Overlay>) : {};
  } catch {
    return {};
  }
}

export function saveOrderOverlayEntry(orderId: string, entry: OrderV3Overlay): void {
  try {
    if (!ensureDataDir()) return;
    const map = loadOrderOverlayMap();
    map[orderId] = entry;
    const p = getOrderOverlayPath();
    const tmp = `${p}.${process.pid || 0}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf-8');
    fs.renameSync(tmp, p);
  } catch {
  }
}

export function deleteOrderOverlayEntry(orderId: string): void {
  try {
    const map = loadOrderOverlayMap();
    if (!(orderId in map)) return;
    delete map[orderId];
    if (!ensureDataDir()) return;
    const p = getOrderOverlayPath();
    const tmp = `${p}.${process.pid || 0}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf-8');
    fs.renameSync(tmp, p);
  } catch {
  }
}
