import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  normalizeProductName,
  type Customer,
  type CustomerProductPrice,
  type DatabaseState,
  type Department,
  type OrderDeliveryStatus,
  type OrderItemFulfillmentStatus,
  type OrderLineItem,
  type PaymentMethod,
  type PaymentRecord,
  type PicPerson,
  type Product,
  type PurchaseLineItem,
  type SalesOrder,
  type StockOpname,
  type StockOpnameItem,
  type StockPurchase,
  type StoreExpense,
  type StoreProfile,
  type Supplier,
  type SupplierPaymentRecord,
  type UnitItem,
  type UserAccount,
} from '../shared/types';
import { generateInvoiceNumber, generateSuratJalanNumber, todayISO } from '../shared/formatters';
import { config } from './config';
import {
  hashPassword,
  isPasswordHashed,
  maskPasswordHash,
  verifyPassword,
} from './passwordHash';
import {
  deleteOrderOverlayEntry,
  loadOrderOverlayMap,
  loadOverlayCustomerPrices,
  saveOrderOverlayEntry,
  saveOverlayCustomerPrices,
  type OrderV3Overlay,
} from './v3Overlay';

export type CollectionKey =
  | 'units'
  | 'products'
  | 'departments'
  | 'customers'
  | 'customerPrices'
  | 'suppliers'
  | 'users'
  | 'pics'
  | 'paymentMethods'
  | 'orders'
  | 'payments'
  | 'purchases'
  | 'supplierPayments'
  | 'expenses'
  | 'opnames';

export interface DeleteSnapshot {
  record: Record<string, unknown>;
  cascadedPayments?: PaymentRecord[];
  cascadedSupplierPayments?: SupplierPaymentRecord[];
}

export class HttpApiError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function toStableUuid(namespace: string, rawId?: string): string {
  if (isUuid(rawId)) return rawId.toLowerCase();
  if (!rawId) return crypto.randomUUID();
  const hash = crypto.createHash('sha256').update(`${namespace}:${rawId}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function nullableDate(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
}

function requiredDate(val: unknown): string {
  return nullableDate(val) || todayISO();
}

function nullableText(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function assertOk<T>(
  res: { data: T; error: { code?: string; message: string; details?: string | null } | null },
  context: string
): T {
  if (res.error) {
    const status = res.error.code === '23505' ? 409 : res.error.code === '23503' ? 400 : 500;
    throw new HttpApiError(status, `${context}: ${res.error.message}`, undefined, res.error.code);
  }
  return res.data;
}

let cachedState: DatabaseState | null = null;
let cachedProfile: StoreProfile | null = null;
let cachedUsersList: UserAccount[] | null = null;
let cachedStateAt = 0;
let stateVersion = 1;
let lastChangeReason = 'init';
let inflightStateLoad: Promise<DatabaseState> | null = null;

export function getStateVersion(): number {
  return stateVersion;
}

export function getStateEtag(scope: 'master' | 'admin' | 'profile'): string {
  return `W/"v${stateVersion}-${scope}"`;
}

export function getCachedUsers(): UserAccount[] | null {
  return cachedState?.users ?? cachedUsersList;
}

export function getCacheDiagnostics() {
  return {
    stateVersion,
    hasCachedState: Boolean(cachedState),
    hasCachedProfile: Boolean(cachedProfile),
    cachedStateAt: cachedStateAt ? new Date(cachedStateAt).toISOString() : null,
    lastChangeReason,
  };
}

export function invalidateSupabaseCache(reason = 'mutation'): number {
  cachedState = null;
  cachedProfile = null;
  cachedStateAt = 0;
  inflightStateLoad = null;
  if (/users|app_users|reset|rollback|mutation/i.test(reason)) {
    cachedUsersList = null;
  }
  stateVersion += 1;
  lastChangeReason = reason;
  return stateVersion;
}

export async function getCachedProfileFromSupabase(sb: SupabaseClient): Promise<StoreProfile> {
  if (cachedProfile) return structuredClone(cachedProfile);
  if (cachedState?.profile) {
    cachedProfile = structuredClone(cachedState.profile);
    return structuredClone(cachedProfile);
  }
  const res = await sb.from('store_profile').select('*').eq('id', 'default').maybeSingle();
  const row = assertOk(res, 'Load public store_profile');
  cachedProfile = mapProfileFromRow(row);
  return structuredClone(cachedProfile);
}

function mapProfileFromRow(row: Record<string, unknown> | null): StoreProfile {
  return {
    storeName: String(row?.store_name || ''),
    tagline: String(row?.tagline || ''),
    logoUrl: row?.logo_url ? String(row.logo_url) : undefined,
    address: String(row?.address || ''),
    phone: String(row?.phone || ''),
    email: String(row?.email || ''),
    bankInfo: String(row?.bank_info || ''),
    signerName: String(row?.signer_name || ''),
    signerTitle: String(row?.signer_title || ''),
    initialCapital: num(row?.initial_capital, 0),
    initialCapitalDate: String(row?.initial_capital_date || todayISO()).slice(0, 10),
  };
}

function mapUserFromRow(row: Record<string, unknown>): UserAccount {
  const rawHash = String(row.password_hash || '');
  return {
    id: String(row.id),
    username: String(row.username),
    password: rawHash,
    passwordMasked: maskPasswordHash(rawHash),
    fullName: String(row.full_name),
    role: String(row.role),
    isActive: row.is_active !== false,
  };
}

function mapUnitFromRow(row: Record<string, unknown>): UnitItem {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description || ''),
  };
}

function mapDepartmentFromRow(row: Record<string, unknown>): Department {
  return {
    id: String(row.id),
    name: String(row.name),
    description: row.description ? String(row.description) : undefined,
  };
}

function mapPicFromRow(row: Record<string, unknown>): PicPerson {
  return {
    id: String(row.id),
    name: String(row.name),
    role: String(row.role || ''),
    phone: row.phone ? String(row.phone) : undefined,
  };
}

function mapPaymentMethodFromRow(row: Record<string, unknown>): PaymentMethod {
  return {
    id: String(row.id),
    name: String(row.name),
    type: row.type as PaymentMethod['type'],
    accountInfo: row.account_info ? String(row.account_info) : undefined,
    openingBalance: num(row.opening_balance, 0),
    openingBalanceDate: row.opening_balance_date ? String(row.opening_balance_date).slice(0, 10) : undefined,
  };
}

function mapCustomerFromRow(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    name: String(row.name),
    address: String(row.address || ''),
    phone: row.phone ? String(row.phone) : undefined,
    defaultDepartment: String(row.default_department || ''),
    departments: Array.isArray(row.departments) ? row.departments.map(String) : [],
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapSupplierFromRow(row: Record<string, unknown>): Supplier {
  return {
    id: String(row.id),
    name: String(row.name),
    address: String(row.address || ''),
    phone: row.phone ? String(row.phone) : undefined,
    contactPerson: row.contact_person ? String(row.contact_person) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapProductFromRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    category: row.category as Product['category'],
    unit: String(row.unit),
    catalogPrice: num(row.catalog_price, 0),
    referenceBuyPrice: num(row.reference_buy_price, 0),
    minStock: num(row.min_stock, 0),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapCustomerPriceFromRow(row: Record<string, unknown>): CustomerProductPrice {
  return {
    id: String(row.id),
    customerName: String(row.customer_name),
    productId: row.product_id ? String(row.product_id) : '',
    productName: String(row.product_name),
    category: String(row.category || ''),
    unit: String(row.unit || ''),
    sellPrice: num(row.sell_price, 0),
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function isMissingTableOrColError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

function mapOrderItemFromRow(
  row: Record<string, unknown>,
  overlay?: OrderV3Overlay['itemsById']
): OrderLineItem {
  const id = String(row.id);
  const ov = overlay?.[id];
  return {
    id,
    productId: row.product_id ? String(row.product_id) : '',
    productName: String(row.product_name),
    category: row.category as OrderLineItem['category'],
    unit: String(row.unit),
    qty: num(row.qty, 0),
    catalogPrice: num(row.catalog_price, 0),
    subtotal: num(row.subtotal, 0),
    buyerPic: row.buyer_pic ? String(row.buyer_pic) : ov?.buyerPic,
    fulfillmentStatus: (row.fulfillment_status
      ? String(row.fulfillment_status)
      : ov?.fulfillmentStatus) as OrderItemFulfillmentStatus | undefined,
    shortfallNote: row.shortfall_note ? String(row.shortfall_note) : ov?.shortfallNote,
  };
}

function mapOrderFromRow(
  row: Record<string, unknown>,
  items: OrderLineItem[],
  overlay?: OrderV3Overlay
): SalesOrder {
  return {
    id: String(row.id),
    invoiceSeq: row.invoice_seq !== null && row.invoice_seq !== undefined ? num(row.invoice_seq) : undefined,
    invoiceNumber: row.invoice_number ? String(row.invoice_number) : undefined,
    noPo: String(row.no_po),
    noPr: String(row.no_pr),
    orderDate: String(row.order_date).slice(0, 10),
    customerName: String(row.customer_name),
    customerAddress: row.customer_address ? String(row.customer_address) : undefined,
    department: String(row.department),
    pic: String(row.pic),
    items,
    totalAmount: num(row.total_amount, 0),
    notes: row.notes ? String(row.notes) : undefined,
    deliveryStatus: (row.delivery_status
      ? String(row.delivery_status)
      : overlay?.deliveryStatus) as OrderDeliveryStatus | undefined,
    deliveryDate: row.delivery_date
      ? String(row.delivery_date).slice(0, 10)
      : overlay?.deliveryDate,
    suratJalanNumber: row.surat_jalan_number
      ? String(row.surat_jalan_number)
      : overlay?.suratJalanNumber,
    batchLabel: row.batch_label ? String(row.batch_label) : overlay?.batchLabel,
    parentOrderId: row.parent_order_id ? String(row.parent_order_id) : overlay?.parentOrderId,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapPaymentFromRow(row: Record<string, unknown>): PaymentRecord {
  return {
    id: String(row.id),
    receiptNumber: String(row.receipt_number),
    orderId: String(row.order_id),
    noPr: String(row.no_pr),
    noPo: String(row.no_po),
    customerName: String(row.customer_name),
    paymentDate: String(row.payment_date).slice(0, 10),
    amount: num(row.amount, 0),
    paymentMethod: String(row.payment_method),
    pic: String(row.pic),
    referenceNo: row.reference_no ? String(row.reference_no) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapPurchaseItemFromRow(row: Record<string, unknown>): PurchaseLineItem {
  return {
    id: String(row.id),
    productId: row.product_id ? String(row.product_id) : '',
    productName: String(row.product_name),
    category: row.category as PurchaseLineItem['category'],
    unit: String(row.unit),
    qty: num(row.qty, 0),
    buyPrice: num(row.buy_price, 0),
    subtotal: num(row.subtotal, 0),
  };
}

function mapPurchaseFromRow(row: Record<string, unknown>, items: PurchaseLineItem[]): StockPurchase {
  return {
    id: String(row.id),
    invoiceNumber: String(row.invoice_number),
    purchaseDate: String(row.purchase_date).slice(0, 10),
    dueDate: row.due_date ? String(row.due_date).slice(0, 10) : undefined,
    supplierName: String(row.supplier_name),
    supplierAddress: row.supplier_address ? String(row.supplier_address) : undefined,
    paymentMethod: String(row.payment_method),
    isCredit: Boolean(row.is_credit),
    pic: String(row.pic),
    items,
    totalAmount: num(row.total_amount, 0),
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapSupplierPaymentFromRow(row: Record<string, unknown>): SupplierPaymentRecord {
  return {
    id: String(row.id),
    voucherNumber: String(row.voucher_number),
    purchaseId: String(row.purchase_id),
    invoiceNumber: String(row.invoice_number),
    supplierName: String(row.supplier_name),
    paymentDate: String(row.payment_date).slice(0, 10),
    amount: num(row.amount, 0),
    paymentMethod: String(row.payment_method),
    pic: String(row.pic),
    referenceNo: row.reference_no ? String(row.reference_no) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapExpenseFromRow(row: Record<string, unknown>): StoreExpense {
  return {
    id: String(row.id),
    voucherNumber: String(row.voucher_number),
    expenseDate: String(row.expense_date).slice(0, 10),
    group: row.expense_group as StoreExpense['group'],
    category: String(row.category),
    description: String(row.description),
    amount: num(row.amount, 0),
    direction: (row.direction === 'in' ? 'in' : 'out') as StoreExpense['direction'],
    paymentMethod: String(row.payment_method),
    pic: String(row.pic),
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapOpnameItemFromRow(row: Record<string, unknown>): StockOpnameItem {
  return {
    productId: row.product_id ? String(row.product_id) : '',
    productName: String(row.product_name),
    category: row.category as StockOpnameItem['category'],
    unit: String(row.unit),
    systemQty: num(row.system_qty, 0),
    physicalQty: num(row.physical_qty, 0),
    diffQty: num(row.diff_qty, 0),
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapOpnameFromRow(row: Record<string, unknown>, items: StockOpnameItem[]): StockOpname {
  return {
    id: String(row.id),
    opnameNumber: String(row.opname_number),
    opnameDate: String(row.opname_date).slice(0, 10),
    pic: String(row.pic),
    items,
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

async function fetchAllTableRows(
  sb: SupabaseClient,
  table: string,
  orderBy: string
): Promise<{
  data: Array<Record<string, unknown>>;
  error: { code?: string; message: string; details?: string | null } | null;
}> {
  const pageSize = 1000;
  const rows: Array<Record<string, unknown>> = [];
  let from = 0;

  while (true) {
    const { data, error } = await sb
      .from(table)
      .select('*')
      .order(orderBy, { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      return { data: [], error };
    }
    if (!data || data.length === 0) break;
    rows.push(...(data as Array<Record<string, unknown>>));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: rows, error: null };
}

export async function loadStateFromSupabase(
  sb: SupabaseClient,
  bypassCache = false
): Promise<DatabaseState> {
  if (!bypassCache && cachedState) {
    return structuredClone(cachedState);
  }

  if (!bypassCache && inflightStateLoad) {
    const shared = await inflightStateLoad;
    return structuredClone(shared);
  }

  const loadPromise = (async (): Promise<DatabaseState> => {
    const [
      profileRes,
      usersRes,
      unitsRes,
      departmentsRes,
      picsRes,
      paymentMethodsRes,
      customersRes,
      customerPricesRes,
      suppliersRes,
      productsRes,
      ordersRes,
      orderItemsRes,
      paymentsRes,
      purchasesRes,
      purchaseItemsRes,
      supplierPaymentsRes,
      expensesRes,
      opnamesRes,
      opnameItemsRes,
    ] = await Promise.all([
      sb.from('store_profile').select('*').eq('id', 'default').maybeSingle(),
      sb.from('app_users').select('*').order('created_at', { ascending: true }),
      sb.from('units').select('*').order('created_at', { ascending: true }),
      sb.from('departments').select('*').order('created_at', { ascending: true }),
      sb.from('pics').select('*').order('created_at', { ascending: true }),
      sb.from('payment_methods').select('*').order('created_at', { ascending: true }),
      sb.from('customers').select('*').order('created_at', { ascending: true }),
      fetchAllTableRows(sb, 'customer_product_prices', 'customer_name'),
      sb.from('suppliers').select('*').order('created_at', { ascending: true }),
      fetchAllTableRows(sb, 'products', 'code'),
      sb.from('sales_orders').select('*').order('created_at', { ascending: true }),
      sb.from('sales_order_items').select('*'),
      sb.from('customer_payments').select('*').order('created_at', { ascending: true }),
      sb.from('stock_purchases').select('*').order('created_at', { ascending: true }),
      sb.from('stock_purchase_items').select('*'),
      sb.from('supplier_payments').select('*').order('created_at', { ascending: true }),
      sb.from('store_expenses').select('*').order('created_at', { ascending: true }),
      sb.from('stock_opnames').select('*').order('created_at', { ascending: true }),
      sb.from('stock_opname_items').select('*'),
    ]);

    const profileRow = assertOk(profileRes, 'Load store_profile');
    const usersRows = assertOk(usersRes, 'Load app_users') || [];
    const unitsRows = assertOk(unitsRes, 'Load units') || [];
    const deptRows = assertOk(departmentsRes, 'Load departments') || [];
    const picRows = assertOk(picsRes, 'Load pics') || [];
    const pmRows = assertOk(paymentMethodsRes, 'Load payment_methods') || [];
    const custRows = assertOk(customersRes, 'Load customers') || [];
    let customerPrices: CustomerProductPrice[] = [];
    if (customerPricesRes.error) {
      if (isMissingTableOrColError(customerPricesRes.error)) {
        customerPrices = loadOverlayCustomerPrices();
      } else {
        assertOk(customerPricesRes, 'Load customer_product_prices');
      }
    } else {
      customerPrices = (customerPricesRes.data || []).map(mapCustomerPriceFromRow);
    }
    const supRows = assertOk(suppliersRes, 'Load suppliers') || [];
    const prodRows = assertOk(productsRes, 'Load products') || [];
    const orderRows = assertOk(ordersRes, 'Load sales_orders') || [];
    const orderItemRows = assertOk(orderItemsRes, 'Load sales_order_items') || [];
    const paymentRows = assertOk(paymentsRes, 'Load customer_payments') || [];
    const purchaseRows = assertOk(purchasesRes, 'Load stock_purchases') || [];
    const purchaseItemRows = assertOk(purchaseItemsRes, 'Load stock_purchase_items') || [];
    const supPayRows = assertOk(supplierPaymentsRes, 'Load supplier_payments') || [];
    const expRows = assertOk(expensesRes, 'Load store_expenses') || [];
    const opnameRows = assertOk(opnamesRes, 'Load stock_opnames') || [];
    const opnameItemRows = assertOk(opnameItemsRes, 'Load stock_opname_items') || [];

    const orderOverlayMap = loadOrderOverlayMap();
    const orderItemsByOrder = new Map<string, OrderLineItem[]>();
    for (const r of orderItemRows) {
      const oid = String(r.order_id);
      const arr = orderItemsByOrder.get(oid) || [];
      arr.push(mapOrderItemFromRow(r, orderOverlayMap[oid]?.itemsById));
      orderItemsByOrder.set(oid, arr);
    }

    const purchaseItemsByPurchase = new Map<string, PurchaseLineItem[]>();
    for (const r of purchaseItemRows) {
      const pid = String(r.purchase_id);
      const arr = purchaseItemsByPurchase.get(pid) || [];
      arr.push(mapPurchaseItemFromRow(r));
      purchaseItemsByPurchase.set(pid, arr);
    }

    const opnameItemsByOpname = new Map<string, StockOpnameItem[]>();
    for (const r of opnameItemRows) {
      const oid = String(r.opname_id);
      const arr = opnameItemsByOpname.get(oid) || [];
      arr.push(mapOpnameItemFromRow(r));
      opnameItemsByOpname.set(oid, arr);
    }

    const state: DatabaseState = {
      profile: mapProfileFromRow(profileRow),
      users: usersRows.map(mapUserFromRow),
      units: unitsRows.map(mapUnitFromRow),
      departments: deptRows.map(mapDepartmentFromRow),
      pics: picRows.map(mapPicFromRow),
      paymentMethods: pmRows.map(mapPaymentMethodFromRow),
      customers: custRows.map(mapCustomerFromRow),
      customerPrices,
      suppliers: supRows.map(mapSupplierFromRow),
      products: prodRows.map(mapProductFromRow),
      orders: orderRows.map((r) =>
        mapOrderFromRow(r, orderItemsByOrder.get(String(r.id)) || [], orderOverlayMap[String(r.id)])
      ),
      payments: paymentRows.map(mapPaymentFromRow),
      purchases: purchaseRows.map((r) =>
        mapPurchaseFromRow(r, purchaseItemsByPurchase.get(String(r.id)) || [])
      ),
      supplierPayments: supPayRows.map(mapSupplierPaymentFromRow),
      expenses: expRows.map(mapExpenseFromRow),
      opnames: opnameRows.map((r) => mapOpnameFromRow(r, opnameItemsByOpname.get(String(r.id)) || [])),
    };

    cachedState = structuredClone(state);
    cachedProfile = structuredClone(state.profile);
    cachedUsersList = structuredClone(state.users || []);
    cachedStateAt = Date.now();
    return state;
  })();

  if (!bypassCache) {
    inflightStateLoad = loadPromise;
  }
  try {
    return await loadPromise;
  } finally {
    if (inflightStateLoad === loadPromise) {
      inflightStateLoad = null;
    }
  }
}

export async function listCollectionFromSupabase(sb: SupabaseClient, key: CollectionKey): Promise<unknown[]> {
  switch (key) {
    case 'units': {
      const rows = assertOk(await sb.from('units').select('*').order('created_at', { ascending: true }), 'List units');
      return (rows || []).map(mapUnitFromRow);
    }
    case 'departments': {
      const rows = assertOk(await sb.from('departments').select('*').order('created_at', { ascending: true }), 'List departments');
      return (rows || []).map(mapDepartmentFromRow);
    }
    case 'pics': {
      const rows = assertOk(await sb.from('pics').select('*').order('created_at', { ascending: true }), 'List pics');
      return (rows || []).map(mapPicFromRow);
    }
    case 'paymentMethods': {
      const rows = assertOk(await sb.from('payment_methods').select('*').order('created_at', { ascending: true }), 'List paymentMethods');
      return (rows || []).map(mapPaymentMethodFromRow);
    }
    case 'customers': {
      const rows = assertOk(await sb.from('customers').select('*').order('created_at', { ascending: true }), 'List customers');
      return (rows || []).map(mapCustomerFromRow);
    }
    case 'customerPrices': {
      const res = await fetchAllTableRows(sb, 'customer_product_prices', 'customer_name');
      if (res.error) {
        if (isMissingTableOrColError(res.error)) return loadOverlayCustomerPrices();
        assertOk(res, 'List customer_product_prices');
      }
      return (res.data || []).map(mapCustomerPriceFromRow);
    }
    case 'suppliers': {
      const rows = assertOk(await sb.from('suppliers').select('*').order('created_at', { ascending: true }), 'List suppliers');
      return (rows || []).map(mapSupplierFromRow);
    }
    case 'users': {
      const rows = assertOk(await sb.from('app_users').select('*').order('created_at', { ascending: true }), 'List users');
      return (rows || []).map(mapUserFromRow);
    }
    case 'products': {
      const rows = assertOk(
        await fetchAllTableRows(sb, 'products', 'code'),
        'List products'
      );
      return (rows || []).map(mapProductFromRow);
    }
    case 'payments': {
      const rows = assertOk(await sb.from('customer_payments').select('*').order('created_at', { ascending: true }), 'List payments');
      return (rows || []).map(mapPaymentFromRow);
    }
    case 'supplierPayments': {
      const rows = assertOk(await sb.from('supplier_payments').select('*').order('created_at', { ascending: true }), 'List supplierPayments');
      return (rows || []).map(mapSupplierPaymentFromRow);
    }
    case 'expenses': {
      const rows = assertOk(await sb.from('store_expenses').select('*').order('created_at', { ascending: true }), 'List expenses');
      return (rows || []).map(mapExpenseFromRow);
    }
    case 'orders': {
      const [ordersRes, itemsRes] = await Promise.all([
        sb.from('sales_orders').select('*').order('created_at', { ascending: true }),
        sb.from('sales_order_items').select('*'),
      ]);
      const orders = assertOk(ordersRes, 'List orders') || [];
      const orderOverlayMap = loadOrderOverlayMap();
      const items = assertOk(itemsRes, 'List order items') || [];
      const byOrder = new Map<string, OrderLineItem[]>();
      for (const it of items) {
        const oid = String(it.order_id);
        const arr = byOrder.get(oid) || [];
        arr.push(mapOrderItemFromRow(it, orderOverlayMap[oid]?.itemsById));
        byOrder.set(oid, arr);
      }
      return orders.map((r) =>
        mapOrderFromRow(r, byOrder.get(String(r.id)) || [], orderOverlayMap[String(r.id)])
      );
    }
    case 'purchases': {
      const [purRes, itemsRes] = await Promise.all([
        sb.from('stock_purchases').select('*').order('created_at', { ascending: true }),
        sb.from('stock_purchase_items').select('*'),
      ]);
      const purchases = assertOk(purRes, 'List purchases') || [];
      const items = assertOk(itemsRes, 'List purchase items') || [];
      const byPur = new Map<string, PurchaseLineItem[]>();
      for (const it of items) {
        const pid = String(it.purchase_id);
        const arr = byPur.get(pid) || [];
        arr.push(mapPurchaseItemFromRow(it));
        byPur.set(pid, arr);
      }
      return purchases.map((r) => mapPurchaseFromRow(r, byPur.get(String(r.id)) || []));
    }
    case 'opnames': {
      const [opRes, itemsRes] = await Promise.all([
        sb.from('stock_opnames').select('*').order('created_at', { ascending: true }),
        sb.from('stock_opname_items').select('*'),
      ]);
      const opnames = assertOk(opRes, 'List opnames') || [];
      const items = assertOk(itemsRes, 'List opname items') || [];
      const byOp = new Map<string, StockOpnameItem[]>();
      for (const it of items) {
        const oid = String(it.opname_id);
        const arr = byOp.get(oid) || [];
        arr.push(mapOpnameItemFromRow(it));
        byOp.set(oid, arr);
      }
      return opnames.map((r) => mapOpnameFromRow(r, byOp.get(String(r.id)) || []));
    }
  }
}

const COLLECTION_TABLE: Record<CollectionKey, string> = {
  units: 'units',
  products: 'products',
  departments: 'departments',
  customers: 'customers',
  customerPrices: 'customer_product_prices',
  suppliers: 'suppliers',
  users: 'app_users',
  pics: 'pics',
  paymentMethods: 'payment_methods',
  orders: 'sales_orders',
  payments: 'customer_payments',
  purchases: 'stock_purchases',
  supplierPayments: 'supplier_payments',
  expenses: 'store_expenses',
  opnames: 'stock_opnames',
};

function mapSimpleRow(key: CollectionKey, row: Record<string, unknown>): Record<string, unknown> {
  switch (key) {
    case 'units': return mapUnitFromRow(row) as unknown as Record<string, unknown>;
    case 'departments': return mapDepartmentFromRow(row) as unknown as Record<string, unknown>;
    case 'pics': return mapPicFromRow(row) as unknown as Record<string, unknown>;
    case 'paymentMethods': return mapPaymentMethodFromRow(row) as unknown as Record<string, unknown>;
    case 'customers': return mapCustomerFromRow(row) as unknown as Record<string, unknown>;
    case 'customerPrices': return mapCustomerPriceFromRow(row) as unknown as Record<string, unknown>;
    case 'suppliers': return mapSupplierFromRow(row) as unknown as Record<string, unknown>;
    case 'users': return mapUserFromRow(row) as unknown as Record<string, unknown>;
    case 'products': return mapProductFromRow(row) as unknown as Record<string, unknown>;
    case 'payments': return mapPaymentFromRow(row) as unknown as Record<string, unknown>;
    case 'supplierPayments': return mapSupplierPaymentFromRow(row) as unknown as Record<string, unknown>;
    case 'expenses': return mapExpenseFromRow(row) as unknown as Record<string, unknown>;
    default: return row;
  }
}

export async function getRecordSnapshotFromSupabase(
  sb: SupabaseClient,
  key: CollectionKey,
  id: string
): Promise<DeleteSnapshot | null> {
  if (key === 'customerPrices') {
    const res = await sb.from('customer_product_prices').select('*').eq('id', id).maybeSingle();
    if (res.error && isMissingTableOrColError(res.error)) {
      const found = loadOverlayCustomerPrices().find((p) => p.id === id);
      return found ? { record: found as unknown as Record<string, unknown> } : null;
    }
    const row = assertOk(res, 'Snapshot customer_product_prices');
    if (!row) return null;
    return { record: mapCustomerPriceFromRow(row) as unknown as Record<string, unknown> };
  }

  if (key === 'orders') {
    const [orderRes, itemsRes, paysRes] = await Promise.all([
      sb.from('sales_orders').select('*').eq('id', id).maybeSingle(),
      sb.from('sales_order_items').select('*').eq('order_id', id),
      sb.from('customer_payments').select('*').eq('order_id', id),
    ]);
    const row = assertOk(orderRes, 'Snapshot sales_order');
    if (!row) return null;
    const ov = loadOrderOverlayMap()[id];
    const items = (assertOk(itemsRes, 'Snapshot sales_order_items') || []).map((r) =>
      mapOrderItemFromRow(r, ov?.itemsById)
    );
    const cascadedPayments = (assertOk(paysRes, 'Snapshot customer_payments') || []).map(mapPaymentFromRow);
    return {
      record: mapOrderFromRow(row, items, ov) as unknown as Record<string, unknown>,
      cascadedPayments,
    };
  }

  if (key === 'purchases') {
    const [purRes, itemsRes, spRes] = await Promise.all([
      sb.from('stock_purchases').select('*').eq('id', id).maybeSingle(),
      sb.from('stock_purchase_items').select('*').eq('purchase_id', id),
      sb.from('supplier_payments').select('*').eq('purchase_id', id),
    ]);
    const row = assertOk(purRes, 'Snapshot stock_purchase');
    if (!row) return null;
    const items = (assertOk(itemsRes, 'Snapshot stock_purchase_items') || []).map(mapPurchaseItemFromRow);
    const cascadedSupplierPayments = (assertOk(spRes, 'Snapshot supplier_payments') || []).map(
      mapSupplierPaymentFromRow
    );
    return {
      record: mapPurchaseFromRow(row, items) as unknown as Record<string, unknown>,
      cascadedSupplierPayments,
    };
  }

  if (key === 'opnames') {
    const [opRes, itemsRes] = await Promise.all([
      sb.from('stock_opnames').select('*').eq('id', id).maybeSingle(),
      sb.from('stock_opname_items').select('*').eq('opname_id', id),
    ]);
    const row = assertOk(opRes, 'Snapshot stock_opname');
    if (!row) return null;
    const items = (assertOk(itemsRes, 'Snapshot stock_opname_items') || []).map(mapOpnameItemFromRow);
    return {
      record: mapOpnameFromRow(row, items) as unknown as Record<string, unknown>,
    };
  }

  const table = COLLECTION_TABLE[key];
  const row = assertOk(await sb.from(table).select('*').eq('id', id).maybeSingle(), `Snapshot ${table}`);
  if (!row) return null;
  return { record: mapSimpleRow(key, row) };
}

export async function getProfileFromSupabase(sb: SupabaseClient): Promise<StoreProfile> {
  const existing = assertOk(
    await sb.from('store_profile').select('*').eq('id', 'default').maybeSingle(),
    'Read store_profile'
  );
  return mapProfileFromRow(existing);
}

export async function updateProfileInSupabase(
  sb: SupabaseClient,
  patch: Partial<StoreProfile>
): Promise<{ before: StoreProfile; after: StoreProfile }> {
  const before = await getProfileFromSupabase(sb);
  const merged: StoreProfile = { ...before, ...patch };

  const row = {
    id: 'default',
    store_name: merged.storeName,
    tagline: merged.tagline || '',
    logo_url: nullableText(merged.logoUrl),
    address: merged.address || '',
    phone: merged.phone || '',
    email: merged.email || '',
    bank_info: merged.bankInfo || '',
    signer_name: merged.signerName || '',
    signer_title: merged.signerTitle || '',
    initial_capital: num(merged.initialCapital, 0),
    initial_capital_date: requiredDate(merged.initialCapitalDate),
    updated_at: new Date().toISOString(),
  };

  const saved = assertOk(
    await sb.from('store_profile').upsert(row, { onConflict: 'id' }).select('*').single(),
    'Update store_profile'
  );
  invalidateSupabaseCache();
  return { before, after: mapProfileFromRow(saved) };
}

export async function authenticateUserInSupabase(
  sb: SupabaseClient,
  username: string,
  password: string
): Promise<{ id: string; username: string; fullName: string; role: string } | null> {
  const target = username.trim();
  if (!target) return null;

  const rows = assertOk(
    await sb.from('app_users').select('*').ilike('username', target),
    'Auth lookup'
  );
  const candidate = (rows || []).find(
    (u) => String(u.username || '').trim().toLowerCase() === target.toLowerCase()
  );

  if (candidate && candidate.is_active === false) {
    throw new HttpApiError(403, 'Akun Anda telah dinonaktifkan oleh Master.');
  }

  const matched =
    candidate && verifyPassword(password, String(candidate.password_hash || ''))
      ? candidate
      : null;

  if (matched && !isPasswordHashed(String(matched.password_hash || ''))) {
    await sb
      .from('app_users')
      .update({ password_hash: hashPassword(password) })
      .eq('id', matched.id);
    invalidateSupabaseCache('users:upgrade-hash');
  }

  if (!matched && config.bootstrapAdmin) {
    const countRes = await sb.from('app_users').select('id', { count: 'exact', head: true });
    if (!countRes.error && (countRes.count ?? 0) === 0) {
      if (
        config.bootstrapAdmin.username.toLowerCase() === target.toLowerCase() &&
        config.bootstrapAdmin.password === password
      ) {
        const created = assertOk(
          await sb
            .from('app_users')
            .insert({
              id: crypto.randomUUID(),
              username: config.bootstrapAdmin.username,
              password_hash: hashPassword(config.bootstrapAdmin.password),
              full_name: config.bootstrapAdmin.fullName,
              role: config.bootstrapAdmin.role,
              is_active: true,
            })
            .select('*')
            .single(),
          'Bootstrap admin user'
        );
        invalidateSupabaseCache('users:bootstrap');
        return {
          id: String(created.id),
          username: String(created.username),
          fullName: String(created.full_name),
          role: String(created.role),
        };
      }
    }
  }

  if (!matched) return null;
  return {
    id: String(matched.id),
    username: String(matched.username),
    fullName: String(matched.full_name),
    role: String(matched.role),
  };
}

async function checkDuplicateProductName(
  sb: SupabaseClient,
  name: string,
  excludeId?: string
): Promise<void> {
  const norm = normalizeProductName(name);
  const searchPattern = `%${norm.replace(/\s+/g, '%')}%`;
  const rows =
    assertOk(
      await sb
        .from('products')
        .select('id, code, name, category, unit, catalog_price, reference_buy_price, min_stock')
        .ilike('name', searchPattern),
      'Check product duplicate'
    ) || [];

  const existing = rows.find(
    (r) => String(r.id) !== excludeId && normalizeProductName(String(r.name || '')) === norm
  );
  if (existing) {
    const mapped = mapProductFromRow(existing);
    throw new HttpApiError(
      409,
      excludeId
        ? `Nama barang "${mapped.name}" sudah digunakan di kategori ${mapped.category} (Kode: ${mapped.code}). Tidak boleh duplikat!`
        : `Barang "${mapped.name}" sudah pernah diinput sebelumnya di kategori ${mapped.category} (Kode: ${mapped.code}, Satuan: ${mapped.unit}). Tidak diperbolehkan input ganda!`,
      { duplicate: mapped },
      'DUPLICATE_PRODUCT'
    );
  }
}

function isRpcMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    String(err.message || '').includes('Could not find the function')
  );
}

export async function createCollectionItemInSupabase(
  sb: SupabaseClient,
  key: CollectionKey,
  payload: Record<string, unknown>
): Promise<unknown> {
  const id = isUuid(payload.id) ? payload.id.toLowerCase() : crypto.randomUUID();
  const createdAt = typeof payload.createdAt === 'string' ? payload.createdAt : new Date().toISOString();

  let result: unknown;

  switch (key) {
    case 'units': {
      const row = assertOk(
        await sb
          .from('units')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            description: String(payload.description || ''),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create unit'
      );
      result = mapUnitFromRow(row);
      break;
    }

    case 'departments': {
      const row = assertOk(
        await sb
          .from('departments')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            description: String(payload.description || ''),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create department'
      );
      result = mapDepartmentFromRow(row);
      break;
    }

    case 'pics': {
      const row = assertOk(
        await sb
          .from('pics')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            role: String(payload.role || ''),
            phone: nullableText(payload.phone),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create PIC'
      );
      result = mapPicFromRow(row);
      break;
    }

    case 'paymentMethods': {
      const row = assertOk(
        await sb
          .from('payment_methods')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            type: String(payload.type || 'cash'),
            account_info: nullableText(payload.accountInfo),
            opening_balance: num(payload.openingBalance, 0),
            opening_balance_date: requiredDate(payload.openingBalanceDate),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create payment method'
      );
      result = mapPaymentMethodFromRow(row);
      break;
    }

    case 'customers': {
      const depts = Array.isArray(payload.departments) ? payload.departments.map(String) : [];
      const row = assertOk(
        await sb
          .from('customers')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            address: String(payload.address || ''),
            phone: nullableText(payload.phone),
            default_department: String(payload.defaultDepartment || depts[0] || ''),
            departments: depts,
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create customer'
      );
      result = mapCustomerFromRow(row);
      break;
    }

    case 'customerPrices': {
      const customerName = String(payload.customerName || '').trim();
      const productName = String(payload.productName || '').trim();
      const category = String(payload.category || '').trim();
      const unit = String(payload.unit || '').trim();
      const sellPrice = num(payload.sellPrice, 0);
      const productId = isUuid(payload.productId) ? payload.productId.toLowerCase() : null;
      const notes = nullableText(payload.notes);

      const [custMatch, prodMatch] = await Promise.all([
        sb.from('customers').select('id').eq('name', customerName).maybeSingle(),
        productId
          ? Promise.resolve({ data: { id: productId } })
          : sb.from('products').select('id').ilike('name', productName).maybeSingle(),
      ]);

      const insRes = await sb
        .from('customer_product_prices')
        .upsert(
          {
            id,
            customer_id: custMatch.data?.id || null,
            customer_name: customerName,
            product_id: prodMatch.data?.id || null,
            product_name: productName,
            category,
            unit,
            sell_price: sellPrice,
            notes,
            created_at: createdAt,
          },
          { onConflict: 'customer_name,product_name' }
        )
        .select('*')
        .single();

      if (insRes.error && isMissingTableOrColError(insRes.error)) {
        const list = loadOverlayCustomerPrices();
        const item: CustomerProductPrice = {
          id,
          customerName,
          productId: String(prodMatch.data?.id || payload.productId || ''),
          productName,
          category,
          unit,
          sellPrice,
          notes: notes || undefined,
        };
        const existingIdx = list.findIndex(
          (x) =>
            x.customerName.toUpperCase() === customerName.toUpperCase() &&
            normalizeProductName(x.productName) === normalizeProductName(productName)
        );
        if (existingIdx >= 0) {
          item.id = list[existingIdx].id;
          list[existingIdx] = item;
        } else {
          list.push(item);
        }
        saveOverlayCustomerPrices(list);
        result = item;
      } else {
        result = mapCustomerPriceFromRow(assertOk(insRes, 'Create customer_product_price'));
      }
      break;
    }

    case 'suppliers': {
      const row = assertOk(
        await sb
          .from('suppliers')
          .insert({
            id,
            name: String(payload.name || '').trim(),
            address: String(payload.address || ''),
            phone: nullableText(payload.phone),
            contact_person: nullableText(payload.contactPerson),
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create supplier'
      );
      result = mapSupplierFromRow(row);
      break;
    }

    case 'users': {
      const rawPw = String(payload.password || '').trim();
      if (!rawPw) {
        throw new HttpApiError(400, 'Password wajib diisi saat mendaftarkan akun baru.');
      }
      const row = assertOk(
        await sb
          .from('app_users')
          .insert({
            id,
            username: String(payload.username || '').trim(),
            password_hash: hashPassword(rawPw),
            full_name: String(payload.fullName || ''),
            role: String(payload.role || 'Admin'),
            is_active: payload.isActive !== false,
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create user'
      );
      result = mapUserFromRow(row);
      break;
    }

    case 'products': {
      if (typeof payload.name === 'string') {
        await checkDuplicateProductName(sb, payload.name);
      }
      const row = assertOk(
        await sb
          .from('products')
          .insert({
            id,
            code: String(payload.code || '').trim(),
            name: String(payload.name || '').trim(),
            category: String(payload.category || ''),
            unit: String(payload.unit || ''),
            catalog_price: num(payload.catalogPrice, 0),
            reference_buy_price: num(payload.referenceBuyPrice, 0),
            min_stock: num(payload.minStock, 0),
            image_url: nullableText(payload.imageUrl),
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create product'
      );
      result = mapProductFromRow(row);
      break;
    }

    case 'orders': {
      const maxRow = assertOk(
        await sb
          .from('sales_orders')
          .select('invoice_seq')
          .order('invoice_seq', { ascending: false })
          .limit(1)
          .maybeSingle(),
        'Read max invoice_seq'
      );
      const nextSeq = num(payload.invoiceSeq, 0) || num(maxRow?.invoice_seq, 0) + 1;
      const customerName = String(payload.customerName || 'UMUM');
      const orderDate = requiredDate(payload.orderDate);
      const rawNoPr = String(payload.noPr || '').trim();
      const noPr = rawNoPr || `NO-PR-${nextSeq}`;
      const invoiceNumber =
        typeof payload.invoiceNumber === 'string' && payload.invoiceNumber.trim()
          ? payload.invoiceNumber.trim()
          : generateInvoiceNumber(customerName, nextSeq, orderDate);

      const rawItems = Array.isArray(payload.items) ? (payload.items as OrderLineItem[]) : [];
      const deliveryStatus = (payload.deliveryStatus || 'DRAFT') as OrderDeliveryStatus;
      const deliveryDate = nullableDate(payload.deliveryDate);
      const suratJalanNumber =
        nullableText(payload.suratJalanNumber) ||
        (deliveryStatus === 'SHIPPED'
          ? generateSuratJalanNumber(customerName, nextSeq, deliveryDate || orderDate)
          : null);
      const batchLabel = nullableText(payload.batchLabel);
      const parentOrderId = isUuid(payload.parentOrderId) ? payload.parentOrderId.toLowerCase() : null;

      const orderDto = {
        id,
        invoice_seq: nextSeq,
        invoice_number: invoiceNumber,
        no_po: String(payload.noPo || ''),
        no_pr: noPr,
        order_date: orderDate,
        customer_name: customerName,
        customer_address: nullableText(payload.customerAddress),
        department: String(payload.department || ''),
        pic: String(payload.pic || ''),
        total_amount: num(payload.totalAmount, 0),
        notes: nullableText(payload.notes),
        delivery_status: deliveryStatus,
        delivery_date: deliveryDate,
        surat_jalan_number: suratJalanNumber,
        batch_label: batchLabel,
        parent_order_id: parentOrderId,
        created_at: createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        id: isUuid(it.id) ? it.id.toLowerCase() : crypto.randomUUID(),
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        qty: num(it.qty, 0),
        catalog_price: num(it.catalogPrice, 0),
        subtotal: num(it.subtotal, 0),
        buyer_pic: nullableText(it.buyerPic),
        fulfillment_status: it.fulfillmentStatus || 'PENDING',
        shortfall_note: nullableText(it.shortfallNote),
      }));

      const overlayEntry: OrderV3Overlay = {
        deliveryStatus,
        deliveryDate: deliveryDate || undefined,
        suratJalanNumber: suratJalanNumber || undefined,
        batchLabel: batchLabel || undefined,
        parentOrderId: parentOrderId || undefined,
        itemsById: Object.fromEntries(
          itemsDto.map((it) => [
            it.id,
            {
              buyerPic: it.buyer_pic || undefined,
              fulfillmentStatus: it.fulfillment_status as OrderItemFulfillmentStatus,
              shortfallNote: it.shortfall_note || undefined,
            },
          ])
        ),
      };

      const rpcRes = await sb.rpc('tx_upsert_sales_order', {
        p_order: orderDto,
        p_items: itemsDto,
        p_replace_items: true,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { order: Record<string, unknown>; items: Record<string, unknown>[] };
        const hasNativeV3 = d.order && 'delivery_status' in d.order;
        if (!hasNativeV3) saveOrderOverlayEntry(id, overlayEntry);
        result = mapOrderFromRow(
          d.order,
          (d.items || []).map((r) => mapOrderItemFromRow(r, hasNativeV3 ? undefined : overlayEntry.itemsById)),
          hasNativeV3 ? undefined : overlayEntry
        );
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Create sales_order (RPC)');
      } else {
        const custMatch = await sb.from('customers').select('id').eq('name', customerName).maybeSingle();
        const baseOrderInsert = {
          id: orderDto.id,
          invoice_seq: orderDto.invoice_seq,
          invoice_number: orderDto.invoice_number,
          no_po: orderDto.no_po,
          no_pr: orderDto.no_pr,
          order_date: orderDto.order_date,
          customer_id: custMatch.data?.id || null,
          customer_name: orderDto.customer_name,
          customer_address: orderDto.customer_address,
          department: orderDto.department,
          pic: orderDto.pic,
          total_amount: orderDto.total_amount,
          notes: orderDto.notes,
          created_at: orderDto.created_at,
        };
        const orderRow = assertOk(
          await sb.from('sales_orders').insert(baseOrderInsert).select('*').single(),
          'Create sales_order'
        );
        try {
          let insertedItems: OrderLineItem[] = [];
          if (itemsDto.length > 0) {
            const savedItems = assertOk(
              await sb
                .from('sales_order_items')
                .insert(
                  itemsDto.map((it) => ({
                    id: it.id,
                    order_id: id,
                    product_id: it.product_id,
                    product_name: it.product_name,
                    category: it.category,
                    unit: it.unit,
                    qty: it.qty,
                    catalog_price: it.catalog_price,
                    subtotal: it.subtotal,
                  }))
                )
                .select('*'),
              'Create sales_order_items'
            );
            insertedItems = (savedItems || []).map((r) => mapOrderItemFromRow(r, overlayEntry.itemsById));
          }
          saveOrderOverlayEntry(id, overlayEntry);
          result = mapOrderFromRow(orderRow, insertedItems, overlayEntry);
        } catch (itemErr) {
          await sb.from('sales_orders').delete().eq('id', id);
          throw itemErr;
        }
      }
      break;
    }

    case 'payments': {
      const row = assertOk(
        await sb
          .from('customer_payments')
          .insert({
            id,
            receipt_number: String(payload.receiptNumber || ''),
            order_id: String(payload.orderId),
            no_pr: String(payload.noPr || ''),
            no_po: String(payload.noPo || ''),
            customer_name: String(payload.customerName || ''),
            payment_date: requiredDate(payload.paymentDate),
            amount: num(payload.amount, 0),
            payment_method: String(payload.paymentMethod || ''),
            pic: String(payload.pic || ''),
            reference_no: nullableText(payload.referenceNo),
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create customer_payment'
      );
      result = mapPaymentFromRow(row);
      break;
    }

    case 'purchases': {
      const supplierName = String(payload.supplierName || '');
      const rawItems = Array.isArray(payload.items) ? (payload.items as PurchaseLineItem[]) : [];
      const purDto = {
        id,
        invoice_number: String(payload.invoiceNumber || ''),
        purchase_date: requiredDate(payload.purchaseDate),
        due_date: nullableDate(payload.dueDate),
        supplier_name: supplierName,
        supplier_address: nullableText(payload.supplierAddress),
        payment_method: String(payload.paymentMethod || ''),
        is_credit: Boolean(payload.isCredit),
        pic: String(payload.pic || ''),
        total_amount: num(payload.totalAmount, 0),
        notes: nullableText(payload.notes),
        created_at: createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        id: isUuid(it.id) ? it.id.toLowerCase() : crypto.randomUUID(),
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        qty: num(it.qty, 0),
        buy_price: num(it.buyPrice, 0),
        subtotal: num(it.subtotal, 0),
      }));

      const rpcRes = await sb.rpc('tx_upsert_stock_purchase', {
        p_purchase: purDto,
        p_items: itemsDto,
        p_replace_items: true,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { purchase: Record<string, unknown>; items: Record<string, unknown>[] };
        result = mapPurchaseFromRow(d.purchase, (d.items || []).map(mapPurchaseItemFromRow));
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Create stock_purchase (RPC)');
      } else {
        const supMatch = await sb.from('suppliers').select('id').eq('name', supplierName).maybeSingle();
        const purRow = assertOk(
          await sb
            .from('stock_purchases')
            .insert({ ...purDto, supplier_id: supMatch.data?.id || null })
            .select('*')
            .single(),
          'Create stock_purchase'
        );
        try {
          let insertedItems: PurchaseLineItem[] = [];
          if (itemsDto.length > 0) {
            const savedItems = assertOk(
              await sb
                .from('stock_purchase_items')
                .insert(itemsDto.map((it) => ({ ...it, purchase_id: id })))
                .select('*'),
              'Create stock_purchase_items'
            );
            insertedItems = (savedItems || []).map(mapPurchaseItemFromRow);
          }
          result = mapPurchaseFromRow(purRow, insertedItems);
        } catch (itemErr) {
          await sb.from('stock_purchases').delete().eq('id', id);
          throw itemErr;
        }
      }
      break;
    }

    case 'supplierPayments': {
      const row = assertOk(
        await sb
          .from('supplier_payments')
          .insert({
            id,
            voucher_number: String(payload.voucherNumber || ''),
            purchase_id: String(payload.purchaseId),
            invoice_number: String(payload.invoiceNumber || ''),
            supplier_name: String(payload.supplierName || ''),
            payment_date: requiredDate(payload.paymentDate),
            amount: num(payload.amount, 0),
            payment_method: String(payload.paymentMethod || ''),
            pic: String(payload.pic || ''),
            reference_no: nullableText(payload.referenceNo),
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create supplier_payment'
      );
      result = mapSupplierPaymentFromRow(row);
      break;
    }

    case 'expenses': {
      const row = assertOk(
        await sb
          .from('store_expenses')
          .insert({
            id,
            voucher_number: String(payload.voucherNumber || ''),
            expense_date: requiredDate(payload.expenseDate),
            expense_group: String(payload.group || 'operasional'),
            category: String(payload.category || ''),
            description: String(payload.description || ''),
            amount: num(payload.amount, 0),
            direction: payload.direction === 'in' ? 'in' : 'out',
            payment_method: String(payload.paymentMethod || ''),
            pic: String(payload.pic || ''),
            notes: nullableText(payload.notes),
            created_at: createdAt,
          })
          .select('*')
          .single(),
        'Create store_expense'
      );
      result = mapExpenseFromRow(row);
      break;
    }

    case 'opnames': {
      const rawItems = Array.isArray(payload.items) ? (payload.items as StockOpnameItem[]) : [];
      const opDto = {
        id,
        opname_number: String(payload.opnameNumber || ''),
        opname_date: requiredDate(payload.opnameDate),
        pic: String(payload.pic || ''),
        notes: nullableText(payload.notes),
        created_at: createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        system_qty: num(it.systemQty, 0),
        physical_qty: num(it.physicalQty, 0),
        diff_qty: num(it.diffQty, 0),
        notes: nullableText(it.notes),
      }));

      const rpcRes = await sb.rpc('tx_upsert_stock_opname', {
        p_opname: opDto,
        p_items: itemsDto,
        p_replace_items: true,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { opname: Record<string, unknown>; items: Record<string, unknown>[] };
        result = mapOpnameFromRow(d.opname, (d.items || []).map(mapOpnameItemFromRow));
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Create stock_opname (RPC)');
      } else {
        const opRow = assertOk(
          await sb.from('stock_opnames').insert(opDto).select('*').single(),
          'Create stock_opname'
        );
        try {
          let insertedItems: StockOpnameItem[] = [];
          if (itemsDto.length > 0) {
            const savedItems = assertOk(
              await sb
                .from('stock_opname_items')
                .insert(itemsDto.map((it) => ({ id: crypto.randomUUID(), opname_id: id, ...it })))
                .select('*'),
              'Create stock_opname_items'
            );
            insertedItems = (savedItems || []).map(mapOpnameItemFromRow);
          }
          result = mapOpnameFromRow(opRow, insertedItems);
        } catch (itemErr) {
          await sb.from('stock_opnames').delete().eq('id', id);
          throw itemErr;
        }
      }
      break;
    }
  }

  invalidateSupabaseCache();
  return result;
}

export async function updateCollectionItemInSupabase(
  sb: SupabaseClient,
  key: CollectionKey,
  id: string,
  payload: Record<string, unknown>
): Promise<{ before: Record<string, unknown>; after: Record<string, unknown> }> {
  const preSnap = await getRecordSnapshotFromSupabase(sb, key, id);
  if (!preSnap) throw new HttpApiError(404, `Item not found in ${key}`);

  let updated: unknown;

  switch (key) {
    case 'units': {
      const prev = preSnap.record as unknown as UnitItem;
      const row = assertOk(
        await sb
          .from('units')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            description: payload.description !== undefined ? String(payload.description) : prev.description,
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update unit'
      );
      updated = mapUnitFromRow(row);
      break;
    }

    case 'departments': {
      const prev = preSnap.record as unknown as Department;
      const row = assertOk(
        await sb
          .from('departments')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            description: payload.description !== undefined ? String(payload.description) : prev.description || '',
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update department'
      );
      updated = mapDepartmentFromRow(row);
      break;
    }

    case 'pics': {
      const prev = preSnap.record as unknown as PicPerson;
      const row = assertOk(
        await sb
          .from('pics')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            role: payload.role !== undefined ? String(payload.role) : prev.role,
            phone: payload.phone !== undefined ? nullableText(payload.phone) : nullableText(prev.phone),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update PIC'
      );
      updated = mapPicFromRow(row);
      break;
    }

    case 'paymentMethods': {
      const prev = preSnap.record as unknown as PaymentMethod;
      const row = assertOk(
        await sb
          .from('payment_methods')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            type: payload.type !== undefined ? String(payload.type) : prev.type,
            account_info:
              payload.accountInfo !== undefined ? nullableText(payload.accountInfo) : nullableText(prev.accountInfo),
            opening_balance:
              payload.openingBalance !== undefined ? num(payload.openingBalance, 0) : num(prev.openingBalance, 0),
            opening_balance_date:
              payload.openingBalanceDate !== undefined
                ? requiredDate(payload.openingBalanceDate)
                : requiredDate(prev.openingBalanceDate),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update payment_method'
      );
      updated = mapPaymentMethodFromRow(row);
      break;
    }

    case 'customers': {
      const prev = preSnap.record as unknown as Customer;
      const row = assertOk(
        await sb
          .from('customers')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            address: payload.address !== undefined ? String(payload.address) : prev.address || '',
            phone: payload.phone !== undefined ? nullableText(payload.phone) : nullableText(prev.phone),
            default_department:
              payload.defaultDepartment !== undefined
                ? String(payload.defaultDepartment)
                : prev.defaultDepartment,
            departments: Array.isArray(payload.departments)
              ? payload.departments.map(String)
              : prev.departments || [],
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update customer'
      );
      updated = mapCustomerFromRow(row);
      break;
    }

    case 'customerPrices': {
      const prev = preSnap.record as unknown as CustomerProductPrice;
      const next: CustomerProductPrice = {
        id,
        customerName:
          payload.customerName !== undefined ? String(payload.customerName).trim() : prev.customerName,
        productId: payload.productId !== undefined ? String(payload.productId) : prev.productId,
        productName:
          payload.productName !== undefined ? String(payload.productName).trim() : prev.productName,
        category: payload.category !== undefined ? String(payload.category).trim() : prev.category,
        unit: payload.unit !== undefined ? String(payload.unit).trim() : prev.unit,
        sellPrice: payload.sellPrice !== undefined ? num(payload.sellPrice, 0) : prev.sellPrice,
        notes: payload.notes !== undefined ? (nullableText(payload.notes) || undefined) : prev.notes,
      };
      const upRes = await sb
        .from('customer_product_prices')
        .update({
          customer_name: next.customerName,
          product_id: isUuid(next.productId) ? next.productId : null,
          product_name: next.productName,
          category: next.category,
          unit: next.unit,
          sell_price: next.sellPrice,
          notes: nullableText(next.notes),
        })
        .eq('id', id)
        .select('*')
        .single();
      if (upRes.error && isMissingTableOrColError(upRes.error)) {
        const list = loadOverlayCustomerPrices();
        const idx = list.findIndex((x) => x.id === id);
        if (idx >= 0) list[idx] = next;
        else list.push(next);
        saveOverlayCustomerPrices(list);
        updated = next;
      } else {
        updated = mapCustomerPriceFromRow(assertOk(upRes, 'Update customer_product_price'));
      }
      break;
    }

    case 'suppliers': {
      const prev = preSnap.record as unknown as Supplier;
      const row = assertOk(
        await sb
          .from('suppliers')
          .update({
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            address: payload.address !== undefined ? String(payload.address) : prev.address,
            phone: payload.phone !== undefined ? nullableText(payload.phone) : nullableText(prev.phone),
            contact_person:
              payload.contactPerson !== undefined
                ? nullableText(payload.contactPerson)
                : nullableText(prev.contactPerson),
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update supplier'
      );
      updated = mapSupplierFromRow(row);
      break;
    }

    case 'users': {
      const prev = preSnap.record as unknown as UserAccount;
      const incomingPw =
        typeof payload.password === 'string' && payload.password.trim().length > 0
          ? hashPassword(payload.password.trim())
          : prev.password;
      const row = assertOk(
        await sb
          .from('app_users')
          .update({
            username: payload.username !== undefined ? String(payload.username).trim() : prev.username,
            password_hash: incomingPw,
            full_name: payload.fullName !== undefined ? String(payload.fullName) : prev.fullName,
            role: payload.role !== undefined ? String(payload.role) : prev.role,
            is_active:
              payload.isActive !== undefined ? Boolean(payload.isActive) : prev.isActive !== false,
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update user'
      );
      updated = mapUserFromRow(row);
      break;
    }

    case 'products': {
      const prev = preSnap.record as unknown as Product;
      if (typeof payload.name === 'string') {
        await checkDuplicateProductName(sb, payload.name, id);
      }
      const row = assertOk(
        await sb
          .from('products')
          .update({
            code: payload.code !== undefined ? String(payload.code).trim() : prev.code,
            name: payload.name !== undefined ? String(payload.name).trim() : prev.name,
            category: payload.category !== undefined ? String(payload.category) : prev.category,
            unit: payload.unit !== undefined ? String(payload.unit) : prev.unit,
            catalog_price:
              payload.catalogPrice !== undefined ? num(payload.catalogPrice, 0) : prev.catalogPrice,
            reference_buy_price:
              payload.referenceBuyPrice !== undefined
                ? num(payload.referenceBuyPrice, 0)
                : prev.referenceBuyPrice,
            min_stock: payload.minStock !== undefined ? num(payload.minStock, 0) : prev.minStock,
            image_url:
              payload.imageUrl !== undefined ? nullableText(payload.imageUrl) : nullableText(prev.imageUrl),
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update product'
      );
      updated = mapProductFromRow(row);
      break;
    }

    case 'orders': {
      const prev = preSnap.record as unknown as SalesOrder;
      const seq = num(payload.invoiceSeq, num(prev.invoiceSeq, 1));
      const customerName = payload.customerName !== undefined ? String(payload.customerName) : prev.customerName;
      const orderDate = payload.orderDate !== undefined ? requiredDate(payload.orderDate) : prev.orderDate;
      const invoiceNumber = generateInvoiceNumber(customerName, seq, orderDate);
      const noPo = payload.noPo !== undefined ? String(payload.noPo) : prev.noPo;
      const noPr =
        payload.noPr !== undefined
          ? String(payload.noPr || '').trim() || `NO-PR-${seq}`
          : prev.noPr || `NO-PR-${seq}`;

      const replaceItems = Array.isArray(payload.items);
      const rawItems = replaceItems ? (payload.items as OrderLineItem[]) : prev.items;
      const deliveryStatus = (
        payload.deliveryStatus !== undefined ? payload.deliveryStatus : prev.deliveryStatus || 'DRAFT'
      ) as OrderDeliveryStatus;
      const deliveryDate =
        payload.deliveryDate !== undefined ? nullableDate(payload.deliveryDate) : nullableDate(prev.deliveryDate);
      const suratJalanNumber =
        payload.suratJalanNumber !== undefined
          ? nullableText(payload.suratJalanNumber)
          : nullableText(prev.suratJalanNumber) ||
            (deliveryStatus === 'SHIPPED'
              ? generateSuratJalanNumber(customerName, seq, deliveryDate || orderDate)
              : null);
      const batchLabel =
        payload.batchLabel !== undefined ? nullableText(payload.batchLabel) : nullableText(prev.batchLabel);
      const parentOrderId =
        payload.parentOrderId !== undefined
          ? isUuid(payload.parentOrderId)
            ? payload.parentOrderId.toLowerCase()
            : null
          : isUuid(prev.parentOrderId)
            ? prev.parentOrderId.toLowerCase()
            : null;

      const orderDto = {
        id,
        invoice_seq: seq,
        invoice_number: invoiceNumber,
        no_po: noPo,
        no_pr: noPr,
        order_date: orderDate,
        customer_name: customerName,
        customer_address:
          payload.customerAddress !== undefined
            ? nullableText(payload.customerAddress)
            : nullableText(prev.customerAddress),
        department: payload.department !== undefined ? String(payload.department) : prev.department,
        pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
        total_amount: payload.totalAmount !== undefined ? num(payload.totalAmount, 0) : prev.totalAmount,
        notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
        delivery_status: deliveryStatus,
        delivery_date: deliveryDate,
        surat_jalan_number: suratJalanNumber,
        batch_label: batchLabel,
        parent_order_id: parentOrderId,
        created_at: prev.createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        id: isUuid(it.id) ? it.id.toLowerCase() : crypto.randomUUID(),
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        qty: num(it.qty, 0),
        catalog_price: num(it.catalogPrice, 0),
        subtotal: num(it.subtotal, 0),
        buyer_pic: nullableText(it.buyerPic),
        fulfillment_status: it.fulfillmentStatus || 'PENDING',
        shortfall_note: nullableText(it.shortfallNote),
      }));

      const overlayEntry: OrderV3Overlay = {
        deliveryStatus,
        deliveryDate: deliveryDate || undefined,
        suratJalanNumber: suratJalanNumber || undefined,
        batchLabel: batchLabel || undefined,
        parentOrderId: parentOrderId || undefined,
        itemsById: Object.fromEntries(
          itemsDto.map((it) => [
            it.id,
            {
              buyerPic: it.buyer_pic || undefined,
              fulfillmentStatus: it.fulfillment_status as OrderItemFulfillmentStatus,
              shortfallNote: it.shortfall_note || undefined,
            },
          ])
        ),
      };

      const rpcRes = await sb.rpc('tx_upsert_sales_order', {
        p_order: orderDto,
        p_items: itemsDto,
        p_replace_items: replaceItems,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { order: Record<string, unknown>; items: Record<string, unknown>[] };
        const hasNativeV3 = d.order && 'delivery_status' in d.order;
        if (!hasNativeV3) saveOrderOverlayEntry(id, overlayEntry);
        updated = mapOrderFromRow(
          d.order,
          (d.items || []).map((r) => mapOrderItemFromRow(r, hasNativeV3 ? undefined : overlayEntry.itemsById)),
          hasNativeV3 ? undefined : overlayEntry
        );
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Update sales_order (RPC)');
      } else {
        const custMatch = await sb.from('customers').select('id').eq('name', customerName).maybeSingle();
        const updatedOrder = assertOk(
          await sb
            .from('sales_orders')
            .update({
              invoice_seq: orderDto.invoice_seq,
              invoice_number: orderDto.invoice_number,
              no_po: orderDto.no_po,
              no_pr: orderDto.no_pr,
              order_date: orderDto.order_date,
              customer_id: custMatch.data?.id || null,
              customer_name: orderDto.customer_name,
              customer_address: orderDto.customer_address,
              department: orderDto.department,
              pic: orderDto.pic,
              total_amount: orderDto.total_amount,
              notes: orderDto.notes,
            })
            .eq('id', id)
            .select('*')
            .single(),
          'Update sales_order'
        );
        let items = prev.items;
        if (replaceItems) {
          assertOk(await sb.from('sales_order_items').delete().eq('order_id', id), 'Clear sales_order_items');
          if (itemsDto.length > 0) {
            const saved = assertOk(
              await sb
                .from('sales_order_items')
                .insert(
                  itemsDto.map((it) => ({
                    id: it.id,
                    order_id: id,
                    product_id: it.product_id,
                    product_name: it.product_name,
                    category: it.category,
                    unit: it.unit,
                    qty: it.qty,
                    catalog_price: it.catalog_price,
                    subtotal: it.subtotal,
                  }))
                )
                .select('*'),
              'Insert updated sales_order_items'
            );
            items = (saved || []).map((r) => mapOrderItemFromRow(r, overlayEntry.itemsById));
          } else {
            items = [];
          }
        }
        saveOrderOverlayEntry(id, overlayEntry);
        await sb
          .from('customer_payments')
          .update({ no_pr: noPr, no_po: noPo, customer_name: customerName })
          .eq('order_id', id);
        updated = mapOrderFromRow(updatedOrder, items, overlayEntry);
      }
      break;
    }

    case 'payments': {
      const prev = preSnap.record as unknown as PaymentRecord;
      const row = assertOk(
        await sb
          .from('customer_payments')
          .update({
            receipt_number:
              payload.receiptNumber !== undefined ? String(payload.receiptNumber) : prev.receiptNumber,
            order_id: payload.orderId !== undefined ? String(payload.orderId) : prev.orderId,
            no_pr: payload.noPr !== undefined ? String(payload.noPr) : prev.noPr,
            no_po: payload.noPo !== undefined ? String(payload.noPo) : prev.noPo,
            customer_name:
              payload.customerName !== undefined ? String(payload.customerName) : prev.customerName,
            payment_date:
              payload.paymentDate !== undefined ? requiredDate(payload.paymentDate) : prev.paymentDate,
            amount: payload.amount !== undefined ? num(payload.amount, 0) : prev.amount,
            payment_method:
              payload.paymentMethod !== undefined ? String(payload.paymentMethod) : prev.paymentMethod,
            pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
            reference_no:
              payload.referenceNo !== undefined ? nullableText(payload.referenceNo) : nullableText(prev.referenceNo),
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update customer_payment'
      );
      updated = mapPaymentFromRow(row);
      break;
    }

    case 'purchases': {
      const prev = preSnap.record as unknown as StockPurchase;
      const supplierName = payload.supplierName !== undefined ? String(payload.supplierName) : prev.supplierName;
      const invoiceNumber =
        payload.invoiceNumber !== undefined ? String(payload.invoiceNumber) : prev.invoiceNumber;
      const replaceItems = Array.isArray(payload.items);
      const rawItems = replaceItems ? (payload.items as PurchaseLineItem[]) : prev.items;

      const purDto = {
        id,
        invoice_number: invoiceNumber,
        purchase_date: payload.purchaseDate !== undefined ? requiredDate(payload.purchaseDate) : prev.purchaseDate,
        due_date: payload.dueDate !== undefined ? nullableDate(payload.dueDate) : nullableDate(prev.dueDate),
        supplier_name: supplierName,
        supplier_address:
          payload.supplierAddress !== undefined
            ? nullableText(payload.supplierAddress)
            : nullableText(prev.supplierAddress),
        payment_method: payload.paymentMethod !== undefined ? String(payload.paymentMethod) : prev.paymentMethod,
        is_credit: payload.isCredit !== undefined ? Boolean(payload.isCredit) : prev.isCredit,
        pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
        total_amount: payload.totalAmount !== undefined ? num(payload.totalAmount, 0) : prev.totalAmount,
        notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
        created_at: prev.createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        id: isUuid(it.id) ? it.id.toLowerCase() : crypto.randomUUID(),
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        qty: num(it.qty, 0),
        buy_price: num(it.buyPrice, 0),
        subtotal: num(it.subtotal, 0),
      }));

      const rpcRes = await sb.rpc('tx_upsert_stock_purchase', {
        p_purchase: purDto,
        p_items: itemsDto,
        p_replace_items: replaceItems,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { purchase: Record<string, unknown>; items: Record<string, unknown>[] };
        updated = mapPurchaseFromRow(d.purchase, (d.items || []).map(mapPurchaseItemFromRow));
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Update stock_purchase (RPC)');
      } else {
        const supMatch = await sb.from('suppliers').select('id').eq('name', supplierName).maybeSingle();
        const updatedPur = assertOk(
          await sb
            .from('stock_purchases')
            .update({ ...purDto, supplier_id: supMatch.data?.id || null })
            .eq('id', id)
            .select('*')
            .single(),
          'Update stock_purchase'
        );
        let items = prev.items;
        if (replaceItems) {
          assertOk(await sb.from('stock_purchase_items').delete().eq('purchase_id', id), 'Clear stock_purchase_items');
          if (itemsDto.length > 0) {
            const saved = assertOk(
              await sb
                .from('stock_purchase_items')
                .insert(itemsDto.map((it) => ({ ...it, purchase_id: id })))
                .select('*'),
              'Insert updated stock_purchase_items'
            );
            items = (saved || []).map(mapPurchaseItemFromRow);
          } else {
            items = [];
          }
        }
        await sb
          .from('supplier_payments')
          .update({ invoice_number: invoiceNumber, supplier_name: supplierName })
          .eq('purchase_id', id);
        updated = mapPurchaseFromRow(updatedPur, items);
      }
      break;
    }

    case 'supplierPayments': {
      const prev = preSnap.record as unknown as SupplierPaymentRecord;
      const row = assertOk(
        await sb
          .from('supplier_payments')
          .update({
            voucher_number:
              payload.voucherNumber !== undefined ? String(payload.voucherNumber) : prev.voucherNumber,
            purchase_id: payload.purchaseId !== undefined ? String(payload.purchaseId) : prev.purchaseId,
            invoice_number:
              payload.invoiceNumber !== undefined ? String(payload.invoiceNumber) : prev.invoiceNumber,
            supplier_name:
              payload.supplierName !== undefined ? String(payload.supplierName) : prev.supplierName,
            payment_date:
              payload.paymentDate !== undefined ? requiredDate(payload.paymentDate) : prev.paymentDate,
            amount: payload.amount !== undefined ? num(payload.amount, 0) : prev.amount,
            payment_method:
              payload.paymentMethod !== undefined ? String(payload.paymentMethod) : prev.paymentMethod,
            pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
            reference_no:
              payload.referenceNo !== undefined ? nullableText(payload.referenceNo) : nullableText(prev.referenceNo),
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update supplier_payment'
      );
      updated = mapSupplierPaymentFromRow(row);
      break;
    }

    case 'expenses': {
      const prev = preSnap.record as unknown as StoreExpense;
      const row = assertOk(
        await sb
          .from('store_expenses')
          .update({
            voucher_number:
              payload.voucherNumber !== undefined ? String(payload.voucherNumber) : prev.voucherNumber,
            expense_date:
              payload.expenseDate !== undefined ? requiredDate(payload.expenseDate) : prev.expenseDate,
            expense_group: payload.group !== undefined ? String(payload.group) : prev.group,
            category: payload.category !== undefined ? String(payload.category) : prev.category,
            description: payload.description !== undefined ? String(payload.description) : prev.description,
            amount: payload.amount !== undefined ? num(payload.amount, 0) : prev.amount,
            direction: payload.direction !== undefined ? String(payload.direction) : prev.direction,
            payment_method:
              payload.paymentMethod !== undefined ? String(payload.paymentMethod) : prev.paymentMethod,
            pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
            notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
          })
          .eq('id', id)
          .select('*')
          .single(),
        'Update store_expense'
      );
      updated = mapExpenseFromRow(row);
      break;
    }

    case 'opnames': {
      const prev = preSnap.record as unknown as StockOpname;
      const replaceItems = Array.isArray(payload.items);
      const rawItems = replaceItems ? (payload.items as StockOpnameItem[]) : prev.items;
      const opDto = {
        id,
        opname_number: payload.opnameNumber !== undefined ? String(payload.opnameNumber) : prev.opnameNumber,
        opname_date: payload.opnameDate !== undefined ? requiredDate(payload.opnameDate) : prev.opnameDate,
        pic: payload.pic !== undefined ? String(payload.pic) : prev.pic,
        notes: payload.notes !== undefined ? nullableText(payload.notes) : nullableText(prev.notes),
        created_at: prev.createdAt,
      };
      const itemsDto = rawItems.map((it) => ({
        product_id: isUuid(it.productId) ? it.productId.toLowerCase() : null,
        product_name: String(it.productName),
        category: String(it.category || ''),
        unit: String(it.unit || ''),
        system_qty: num(it.systemQty, 0),
        physical_qty: num(it.physicalQty, 0),
        diff_qty: num(it.diffQty, 0),
        notes: nullableText(it.notes),
      }));

      const rpcRes = await sb.rpc('tx_upsert_stock_opname', {
        p_opname: opDto,
        p_items: itemsDto,
        p_replace_items: replaceItems,
      });

      if (!rpcRes.error && rpcRes.data) {
        const d = rpcRes.data as { opname: Record<string, unknown>; items: Record<string, unknown>[] };
        updated = mapOpnameFromRow(d.opname, (d.items || []).map(mapOpnameItemFromRow));
      } else if (!isRpcMissingError(rpcRes.error)) {
        assertOk(rpcRes, 'Update stock_opname (RPC)');
      } else {
        const updatedOp = assertOk(
          await sb.from('stock_opnames').update(opDto).eq('id', id).select('*').single(),
          'Update stock_opname'
        );
        let items = prev.items;
        if (replaceItems) {
          assertOk(await sb.from('stock_opname_items').delete().eq('opname_id', id), 'Clear stock_opname_items');
          if (itemsDto.length > 0) {
            const saved = assertOk(
              await sb
                .from('stock_opname_items')
                .insert(itemsDto.map((it) => ({ id: crypto.randomUUID(), opname_id: id, ...it })))
                .select('*'),
              'Insert updated stock_opname_items'
            );
            items = (saved || []).map(mapOpnameItemFromRow);
          } else {
            items = [];
          }
        }
        updated = mapOpnameFromRow(updatedOp, items);
      }
      break;
    }
  }

  invalidateSupabaseCache();
  return {
    before: preSnap.record,
    after: updated as Record<string, unknown>,
  };
}

export async function deleteCollectionItemInSupabase(
  sb: SupabaseClient,
  key: CollectionKey,
  id: string
): Promise<{ deleted: true; snapshot: DeleteSnapshot }> {
  if (key === 'customerPrices') {
    const pre = await getRecordSnapshotFromSupabase(sb, key, id);
    if (!pre) throw new HttpApiError(404, 'Item not found in customerPrices');
    const delRes = await sb.from('customer_product_prices').delete().eq('id', id);
    if (delRes.error && isMissingTableOrColError(delRes.error)) {
      const list = loadOverlayCustomerPrices().filter((x) => x.id !== id);
      saveOverlayCustomerPrices(list);
    } else {
      assertOk(delRes, 'Delete customer_product_prices');
    }
    invalidateSupabaseCache();
    return { deleted: true, snapshot: pre };
  }

  if (isUuid(id)) {
    const rpcRes = await sb.rpc('tx_delete_with_snapshot', {
      p_collection: key,
      p_id: id,
    });
    if (!rpcRes.error) {
      if (!rpcRes.data) throw new HttpApiError(404, `Item not found in ${key}`);
      const raw = rpcRes.data as {
        record: Record<string, unknown>;
        items?: Record<string, unknown>[];
        cascadedPayments?: Record<string, unknown>[];
        cascadedSupplierPayments?: Record<string, unknown>[];
      };
      let mappedRecord: Record<string, unknown>;
      if (key === 'orders') {
        const ov = loadOrderOverlayMap()[id];
        mappedRecord = mapOrderFromRow(
          raw.record,
          (raw.items || []).map((r) => mapOrderItemFromRow(r, ov?.itemsById)),
          ov
        ) as unknown as Record<string, unknown>;
        deleteOrderOverlayEntry(id);
      } else if (key === 'purchases') {
        mappedRecord = mapPurchaseFromRow(
          raw.record,
          (raw.items || []).map(mapPurchaseItemFromRow)
        ) as unknown as Record<string, unknown>;
      } else if (key === 'opnames') {
        mappedRecord = mapOpnameFromRow(
          raw.record,
          (raw.items || []).map(mapOpnameItemFromRow)
        ) as unknown as Record<string, unknown>;
      } else {
        mappedRecord = mapSimpleRow(key, raw.record);
      }

      invalidateSupabaseCache();
      return {
        deleted: true,
        snapshot: {
          record: mappedRecord,
          cascadedPayments: raw.cascadedPayments?.map(mapPaymentFromRow),
          cascadedSupplierPayments: raw.cascadedSupplierPayments?.map(mapSupplierPaymentFromRow),
        },
      };
    } else if (!isRpcMissingError(rpcRes.error)) {
      assertOk(rpcRes, `Delete ${key} (RPC)`);
    }
  }

  const snapshot = await getRecordSnapshotFromSupabase(sb, key, id);
  if (!snapshot) throw new HttpApiError(404, `Item not found in ${key}`);

  const table = COLLECTION_TABLE[key];
  assertOk(await sb.from(table).delete().eq('id', id), `Delete ${table}`);
  if (key === 'orders') deleteOrderOverlayEntry(id);
  invalidateSupabaseCache();
  return { deleted: true, snapshot };
}

export async function restoreSnapshotInSupabase(
  sb: SupabaseClient,
  key: CollectionKey,
  snapshot: DeleteSnapshot
): Promise<unknown> {
  const restored = await createCollectionItemInSupabase(sb, key, snapshot.record);

  if (key === 'orders' && snapshot.cascadedPayments && snapshot.cascadedPayments.length > 0) {
    for (const pay of snapshot.cascadedPayments) {
      await createCollectionItemInSupabase(sb, 'payments', pay as unknown as Record<string, unknown>);
    }
  }
  if (
    key === 'purchases' &&
    snapshot.cascadedSupplierPayments &&
    snapshot.cascadedSupplierPayments.length > 0
  ) {
    for (const sp of snapshot.cascadedSupplierPayments) {
      await createCollectionItemInSupabase(sb, 'supplierPayments', sp as unknown as Record<string, unknown>);
    }
  }

  invalidateSupabaseCache();
  return restored;
}

export async function syncDatabaseStateToSupabase(
  sb: SupabaseClient,
  state: DatabaseState,
  options: { wipeFirst?: boolean } = {}
): Promise<Record<string, number>> {
  if (options.wipeFirst) {
    const tablesToClear = [
      'stock_opname_items',
      'stock_opnames',
      'store_expenses',
      'supplier_payments',
      'stock_purchase_items',
      'stock_purchases',
      'customer_payments',
      'sales_order_items',
      'sales_orders',
      'products',
      'suppliers',
      'customers',
      'payment_methods',
      'pics',
      'departments',
      'units',
      'app_users',
    ];
    for (const tbl of tablesToClear) {
      assertOk(
        await sb.from(tbl).delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        `Clear ${tbl}`
      );
    }
  }

  await updateProfileInSupabase(sb, state.profile);

  const users = state.users || [];
  if (users.length > 0) {
    assertOk(
      await sb.from('app_users').upsert(
        users.map((u) => ({
          id: toStableUuid('app_users', u.id),
          username: u.username,
          password_hash: hashPassword(u.password),
          full_name: u.fullName,
          role: u.role,
          is_active: u.isActive !== false,
        })),
        { onConflict: 'username' }
      ),
      'Sync app_users'
    );
  }

  if (state.units.length > 0) {
    assertOk(
      await sb.from('units').upsert(
        state.units.map((u) => ({
          id: toStableUuid('units', u.id),
          name: u.name,
          description: u.description || '',
        })),
        { onConflict: 'name' }
      ),
      'Sync units'
    );
  }

  if (state.departments.length > 0) {
    assertOk(
      await sb.from('departments').upsert(
        state.departments.map((d) => ({
          id: toStableUuid('departments', d.id),
          name: d.name,
          description: d.description || '',
        })),
        { onConflict: 'name' }
      ),
      'Sync departments'
    );
  }

  if (state.pics.length > 0) {
    assertOk(
      await sb.from('pics').upsert(
        state.pics.map((p) => ({
          id: toStableUuid('pics', p.id),
          name: p.name,
          role: p.role || '',
          phone: nullableText(p.phone),
        })),
        { onConflict: 'name' }
      ),
      'Sync pics'
    );
  }

  if (state.paymentMethods.length > 0) {
    assertOk(
      await sb.from('payment_methods').upsert(
        state.paymentMethods.map((pm) => ({
          id: toStableUuid('payment_methods', pm.id),
          name: pm.name,
          type: pm.type,
          account_info: nullableText(pm.accountInfo),
          opening_balance: num(pm.openingBalance, 0),
          opening_balance_date: requiredDate(pm.openingBalanceDate),
        })),
        { onConflict: 'name' }
      ),
      'Sync payment_methods'
    );
  }

  const customerNameToId = new Map<string, string>();
  if (state.customers.length > 0) {
    const custRows = assertOk(
      await sb
        .from('customers')
        .upsert(
          state.customers.map((c) => ({
            id: toStableUuid('customers', c.id),
            name: c.name,
            address: c.address || '',
            phone: nullableText(c.phone),
            default_department: c.defaultDepartment || '',
            departments: c.departments || [],
            notes: nullableText(c.notes),
          })),
          { onConflict: 'name' }
        )
        .select('id, name'),
      'Sync customers'
    );
    for (const r of custRows || []) customerNameToId.set(String(r.name), String(r.id));
  }

  const supplierNameToId = new Map<string, string>();
  const suppliers = state.suppliers || [];
  if (suppliers.length > 0) {
    const supRows = assertOk(
      await sb
        .from('suppliers')
        .upsert(
          suppliers.map((s) => ({
            id: toStableUuid('suppliers', s.id),
            name: s.name,
            address: s.address || '',
            phone: nullableText(s.phone),
            contact_person: nullableText(s.contactPerson),
            notes: nullableText(s.notes),
          })),
          { onConflict: 'name' }
        )
        .select('id, name'),
      'Sync suppliers'
    );
    for (const r of supRows || []) supplierNameToId.set(String(r.name), String(r.id));
  }

  const productIdMap = new Map<string, string>();
  const productCodeToId = new Map<string, string>();
  if (state.products.length > 0) {
    const chunkSize = 100;
    for (let i = 0; i < state.products.length; i += chunkSize) {
      const chunk = state.products.slice(i, i + chunkSize);
      const saved = assertOk(
        await sb
          .from('products')
          .upsert(
            chunk.map((p) => ({
              id: toStableUuid('products', p.id),
              code: p.code,
              name: p.name,
              category: p.category,
              unit: p.unit,
              catalog_price: num(p.catalogPrice, 0),
              reference_buy_price: num(p.referenceBuyPrice, 0),
              min_stock: num(p.minStock, 0),
              image_url: nullableText(p.imageUrl),
              notes: nullableText(p.notes),
            })),
            { onConflict: 'code' }
          )
          .select('id, code'),
        `Sync products batch ${i}`
      );
      for (const r of saved || []) productCodeToId.set(String(r.code), String(r.id));
    }
    for (const p of state.products) {
      productIdMap.set(p.id, productCodeToId.get(p.code) || toStableUuid('products', p.id));
    }
  }

  const orderIdMap = new Map<string, string>();
  for (let i = 0; i < state.orders.length; i++) {
    const o = state.orders[i];
    const seq = o.invoiceSeq || i + 1;
    const invoiceNumber = o.invoiceNumber || generateInvoiceNumber(o.customerName, seq, o.orderDate);
    const savedOrder = assertOk(
      await sb
        .from('sales_orders')
        .upsert(
          {
            id: toStableUuid('sales_orders', o.id),
            invoice_seq: seq,
            invoice_number: invoiceNumber,
            no_po: o.noPo,
            no_pr: o.noPr,
            order_date: requiredDate(o.orderDate),
            customer_id: customerNameToId.get(o.customerName) || null,
            customer_name: o.customerName,
            customer_address: nullableText(o.customerAddress),
            department: o.department,
            pic: o.pic,
            total_amount: num(o.totalAmount, 0),
            notes: nullableText(o.notes),
            created_at: o.createdAt || new Date().toISOString(),
          },
          { onConflict: 'no_pr' }
        )
        .select('id')
        .single(),
      `Sync sales_order ${o.noPr}`
    );
    if (!savedOrder) throw new Error(`Failed to upsert sales_order ${o.noPr}`);
    const mappedOrderId = String(savedOrder.id);
    orderIdMap.set(o.id, mappedOrderId);

    assertOk(await sb.from('sales_order_items').delete().eq('order_id', mappedOrderId), 'Replace order items');
    if (o.items.length > 0) {
      assertOk(
        await sb.from('sales_order_items').insert(
          o.items.map((it, idx) => ({
            id: toStableUuid('sales_order_items', `${o.id}:${it.id || idx}`),
            order_id: mappedOrderId,
            product_id: productIdMap.get(it.productId) || (isUuid(it.productId) ? it.productId : null),
            product_name: it.productName,
            category: it.category,
            unit: it.unit,
            qty: num(it.qty, 0),
            catalog_price: num(it.catalogPrice, 0),
            subtotal: num(it.subtotal, 0),
          }))
        ),
        `Sync sales_order_items for ${o.noPr}`
      );
    }
  }

  if (state.payments.length > 0) {
    assertOk(
      await sb.from('customer_payments').upsert(
        state.payments
          .filter((p) => orderIdMap.has(p.orderId) || isUuid(p.orderId))
          .map((p) => ({
            id: toStableUuid('customer_payments', p.id),
            receipt_number: p.receiptNumber,
            order_id: orderIdMap.get(p.orderId) || p.orderId,
            no_pr: p.noPr,
            no_po: p.noPo,
            customer_name: p.customerName,
            payment_date: requiredDate(p.paymentDate),
            amount: num(p.amount, 0),
            payment_method: p.paymentMethod,
            pic: p.pic,
            reference_no: nullableText(p.referenceNo),
            notes: nullableText(p.notes),
            created_at: p.createdAt || new Date().toISOString(),
          })),
        { onConflict: 'receipt_number' }
      ),
      'Sync customer_payments'
    );
  }

  const purchaseIdMap = new Map<string, string>();
  for (const pu of state.purchases) {
    const savedPur = assertOk(
      await sb
        .from('stock_purchases')
        .upsert(
          {
            id: toStableUuid('stock_purchases', pu.id),
            invoice_number: pu.invoiceNumber,
            purchase_date: requiredDate(pu.purchaseDate),
            due_date: nullableDate(pu.dueDate),
            supplier_id: supplierNameToId.get(pu.supplierName) || null,
            supplier_name: pu.supplierName,
            supplier_address: nullableText(pu.supplierAddress),
            payment_method: pu.paymentMethod,
            is_credit: Boolean(pu.isCredit),
            pic: pu.pic,
            total_amount: num(pu.totalAmount, 0),
            notes: nullableText(pu.notes),
            created_at: pu.createdAt || new Date().toISOString(),
          },
          { onConflict: 'invoice_number' }
        )
        .select('id')
        .single(),
      `Sync stock_purchase ${pu.invoiceNumber}`
    );
    if (!savedPur) throw new Error(`Failed to upsert stock_purchase ${pu.invoiceNumber}`);
    const mappedPurId = String(savedPur.id);
    purchaseIdMap.set(pu.id, mappedPurId);

    assertOk(
      await sb.from('stock_purchase_items').delete().eq('purchase_id', mappedPurId),
      'Replace purchase items'
    );
    if (pu.items.length > 0) {
      assertOk(
        await sb.from('stock_purchase_items').insert(
          pu.items.map((it, idx) => ({
            id: toStableUuid('stock_purchase_items', `${pu.id}:${it.id || idx}`),
            purchase_id: mappedPurId,
            product_id: productIdMap.get(it.productId) || (isUuid(it.productId) ? it.productId : null),
            product_name: it.productName,
            category: it.category,
            unit: it.unit,
            qty: num(it.qty, 0),
            buy_price: num(it.buyPrice, 0),
            subtotal: num(it.subtotal, 0),
          }))
        ),
        `Sync stock_purchase_items for ${pu.invoiceNumber}`
      );
    }
  }

  const supPayments = state.supplierPayments || [];
  if (supPayments.length > 0) {
    assertOk(
      await sb.from('supplier_payments').upsert(
        supPayments
          .filter((sp) => purchaseIdMap.has(sp.purchaseId) || isUuid(sp.purchaseId))
          .map((sp) => ({
            id: toStableUuid('supplier_payments', sp.id),
            voucher_number: sp.voucherNumber,
            purchase_id: purchaseIdMap.get(sp.purchaseId) || sp.purchaseId,
            invoice_number: sp.invoiceNumber,
            supplier_name: sp.supplierName,
            payment_date: requiredDate(sp.paymentDate),
            amount: num(sp.amount, 0),
            payment_method: sp.paymentMethod,
            pic: sp.pic,
            reference_no: nullableText(sp.referenceNo),
            notes: nullableText(sp.notes),
            created_at: sp.createdAt || new Date().toISOString(),
          })),
        { onConflict: 'voucher_number' }
      ),
      'Sync supplier_payments'
    );
  }

  if (state.expenses.length > 0) {
    assertOk(
      await sb.from('store_expenses').upsert(
        state.expenses.map((ex) => ({
          id: toStableUuid('store_expenses', ex.id),
          voucher_number: ex.voucherNumber,
          expense_date: requiredDate(ex.expenseDate),
          expense_group: ex.group,
          category: ex.category,
          description: ex.description,
          amount: num(ex.amount, 0),
          direction: ex.direction === 'in' ? 'in' : 'out',
          payment_method: ex.paymentMethod,
          pic: ex.pic,
          notes: nullableText(ex.notes),
          created_at: ex.createdAt || new Date().toISOString(),
        })),
        { onConflict: 'voucher_number' }
      ),
      'Sync store_expenses'
    );
  }

  for (const op of state.opnames) {
    const savedOp = assertOk(
      await sb
        .from('stock_opnames')
        .upsert(
          {
            id: toStableUuid('stock_opnames', op.id),
            opname_number: op.opnameNumber,
            opname_date: requiredDate(op.opnameDate),
            pic: op.pic,
            notes: nullableText(op.notes),
            created_at: op.createdAt || new Date().toISOString(),
          },
          { onConflict: 'opname_number' }
        )
        .select('id')
        .single(),
      `Sync stock_opname ${op.opnameNumber}`
    );
    if (!savedOp) throw new Error(`Failed to upsert stock_opname ${op.opnameNumber}`);
    const mappedOpId = String(savedOp.id);
    assertOk(await sb.from('stock_opname_items').delete().eq('opname_id', mappedOpId), 'Replace opname items');
    if (op.items.length > 0) {
      assertOk(
        await sb.from('stock_opname_items').insert(
          op.items.map((it, idx) => ({
            id: toStableUuid('stock_opname_items', `${op.id}:${it.productId || idx}`),
            opname_id: mappedOpId,
            product_id: productIdMap.get(it.productId) || (isUuid(it.productId) ? it.productId : null),
            product_name: it.productName,
            category: it.category,
            unit: it.unit,
            system_qty: num(it.systemQty, 0),
            physical_qty: num(it.physicalQty, 0),
            diff_qty: num(it.diffQty, 0),
            notes: nullableText(it.notes),
          }))
        ),
        `Sync stock_opname_items for ${op.opnameNumber}`
      );
    }
  }

  invalidateSupabaseCache();
  return {
    users: users.length,
    units: state.units.length,
    departments: state.departments.length,
    pics: state.pics.length,
    paymentMethods: state.paymentMethods.length,
    customers: state.customers.length,
    suppliers: suppliers.length,
    products: state.products.length,
    orders: state.orders.length,
    payments: state.payments.length,
    purchases: state.purchases.length,
    supplierPayments: supPayments.length,
    expenses: state.expenses.length,
    opnames: state.opnames.length,
  };
}
