export type ProductCategory = string;

export const PRODUCT_CATEGORY_PRESETS: string[] = [
  'Sayur',
  'Buah',
  'Lainnya',
];

export interface CustomerProductPrice {
  id: string;
  customerName: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: string;
  sellPrice: number;
  notes?: string;
}

export interface UnitItem {
  id: string;
  name: string;
  description: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: ProductCategory;
  unit: string;
  catalogPrice: number;
  referenceBuyPrice: number;
  minStock: number;
  imageUrl?: string;
  notes?: string;
}

export interface Department {
  id: string;
  name: string;
  description?: string;
}

export interface Customer {
  id: string;
  name: string;
  defaultDepartment: string;
  departments?: string[];
  phone?: string;
  address?: string;
  notes?: string;
}

export interface Supplier {
  id: string;
  name: string;
  address: string;
  phone?: string;
  contactPerson?: string;
  notes?: string;
}

export type UserRole = 'Master' | 'Admin';

export function isMasterRole(role?: string | null): boolean {
  return String(role || '').trim().toLowerCase() === 'master';
}

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  passwordMasked?: string;
  fullName: string;
  role: string;
  isActive?: boolean;
}

export interface PicPerson {
  id: string;
  name: string;
  role: string;
  phone?: string;
}

export type PaymentMethodType = 'cash' | 'bank' | 'ewallet' | 'credit';

export interface PaymentMethod {
  id: string;
  name: string;
  type: PaymentMethodType;
  accountInfo?: string;
  openingBalance?: number;
  openingBalanceDate?: string;
}

export interface StoreProfile {
  storeName: string;
  tagline: string;
  logoUrl?: string;
  address: string;
  phone: string;
  email: string;
  bankInfo: string;
  signerName: string;
  signerTitle: string;
  initialCapital: number;
  initialCapitalDate: string;
}

export type OrderItemFulfillmentStatus = 'PENDING' | 'READY' | 'CANCELED';

export interface OrderLineItem {
  id: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: string;
  qty: number;
  catalogPrice: number;
  subtotal: number;
  buyerPic?: string;
  fulfillmentStatus?: OrderItemFulfillmentStatus;
  shortfallNote?: string;
}

export type OrderDeliveryStatus = 'DRAFT' | 'READY_TO_SHIP' | 'SHIPPED';

export interface SalesOrder {
  id: string;
  invoiceNumber?: string;
  invoiceSeq?: number;
  noPo: string;
  noPr: string;
  orderDate: string;
  customerName: string;
  customerAddress?: string;
  department: string;
  pic: string;
  items: OrderLineItem[];
  totalAmount: number;
  notes?: string;
  deliveryStatus?: OrderDeliveryStatus;
  deliveryDate?: string;
  suratJalanNumber?: string;
  batchLabel?: string;
  parentOrderId?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  orderId: string;
  noPr: string;
  noPo: string;
  customerName: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  pic: string;
  referenceNo?: string;
  notes?: string;
  createdAt: string;
}

export interface PurchaseLineItem {
  id: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: string;
  qty: number;
  buyPrice: number;
  subtotal: number;
}

export interface StockPurchase {
  id: string;
  invoiceNumber: string;
  purchaseDate: string;
  dueDate?: string;
  supplierName: string;
  supplierAddress?: string;
  paymentMethod: string;
  isCredit: boolean;
  pic: string;
  items: PurchaseLineItem[];
  totalAmount: number;
  notes?: string;
  createdAt: string;
}

export interface SupplierPaymentRecord {
  id: string;
  voucherNumber: string;
  purchaseId: string;
  invoiceNumber: string;
  supplierName: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  pic: string;
  referenceNo?: string;
  notes?: string;
  createdAt: string;
}

export type ExpenseGroup = 'operasional' | 'investasi' | 'pendanaan';

export interface StoreExpense {
  id: string;
  voucherNumber: string;
  expenseDate: string;
  group: ExpenseGroup;
  category: string;
  description: string;
  amount: number;
  direction: 'out' | 'in';
  paymentMethod: string;
  pic: string;
  notes?: string;
  createdAt: string;
}

export interface StockOpnameItem {
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: string;
  systemQty: number;
  physicalQty: number;
  diffQty: number;
  notes?: string;
}

export interface StockOpname {
  id: string;
  opnameNumber: string;
  opnameDate: string;
  pic: string;
  items: StockOpnameItem[];
  notes?: string;
  createdAt: string;
}

export interface DatabaseState {
  profile: StoreProfile;
  users?: UserAccount[];
  units: UnitItem[];
  products: Product[];
  departments: Department[];
  customers: Customer[];
  customerPrices?: CustomerProductPrice[];
  suppliers?: Supplier[];
  pics: PicPerson[];
  paymentMethods: PaymentMethod[];
  orders: SalesOrder[];
  payments: PaymentRecord[];
  purchases: StockPurchase[];
  supplierPayments: SupplierPaymentRecord[];
  expenses: StoreExpense[];
  opnames: StockOpname[];
}

export function normalizeProductName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

export const EXPENSE_CATEGORY_PRESETS: {
  group: ExpenseGroup;
  category: string;
  direction: 'out' | 'in';
  impactHint: string;
}[] = [
  { group: 'operasional', category: 'Gaji & Upah Karyawan', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Sewa Tempat / Lapak / Gudang', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Listrik, Air & Internet', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Transportasi, BBM & Ongkir', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Kemasan, Plastik & Packing', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Es Batu & Pendingin', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Perawatan & Perbaikan', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'ATK & Administrasi', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Marketing & Promosi', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'operasional', category: 'Beban Operasional Lainnya', direction: 'out', impactHint: 'Arus Kas Operasional • Beban Usaha (Laba Rugi)' },
  { group: 'investasi', category: 'Pembelian Peralatan / Aset Tetap', direction: 'out', impactHint: 'Arus Kas Investasi • Menambah Aset Tetap (Neraca)' },
  { group: 'pendanaan', category: 'Prive / Penarikan Modal Pemilik', direction: 'out', impactHint: 'Arus Kas Pendanaan • Mengurangi Ekuitas (Neraca)' },
  { group: 'pendanaan', category: 'Setoran Modal Tambahan', direction: 'in', impactHint: 'Arus Kas Pendanaan (Masuk) • Menambah Modal (Neraca)' },
];

export interface FifoLayer {
  batchId: string;
  date: string;
  sourceRef: string;
  sourceLabel: string;
  unitCost: number;
  initialQty: number;
  remainingQty: number;
  remainingValue: number;
}

export interface StockMovement {
  id: string;
  date: string;
  type: 'MASUK_BELI' | 'KELUAR_JUAL' | 'OPNAME_PLUS' | 'OPNAME_MINUS';
  reference: string;
  party: string;
  pic: string;
  qtyChange: number;
  unitCost: number;
  valueChange: number;
  balanceQtyAfter: number;
}

export interface ProductInventorySummary {
  product: Product;
  totalInQty: number;
  totalOutQty: number;
  opnameNetQty: number;
  currentQty: number;
  fifoValue: number;
  avgUnitCost: number;
  status: 'HABIS' | 'MENIPIS' | 'AMAN' | 'MINUS';
  layers: FifoLayer[];
  movements: StockMovement[];
}

export interface OrderPaymentSummary {
  order: SalesOrder;
  paidAmount: number;
  remainingAmount: number;
  status: 'LUNAS' | 'SEBAGIAN' | 'BELUM_BAYAR';
  payments: PaymentRecord[];
  fifoCogs: number;
  grossProfit: number;
}

export interface PurchasePaymentSummary {
  purchase: StockPurchase;
  paidAmount: number;
  remainingDebt: number;
  status: 'LUNAS' | 'SEBAGIAN' | 'BELUM_BAYAR';
  payments: SupplierPaymentRecord[];
}

export interface CashFlowReport {
  fromDate: string;
  toDate: string;
  openingCash: number;
  operatingInCustomerPayments: number;
  operatingOutSupplierPayments: number;
  operatingOutExpensesByCategory: { category: string; amount: number }[];
  operatingOutExpensesTotal: number;
  netOperatingCash: number;
  investingOutFixedAssets: number;
  netInvestingCash: number;
  financingInCapital: number;
  financingOutPrive: number;
  netFinancingCash: number;
  netCashChange: number;
  closingCash: number;
  cashByMethod: { method: string; balance: number }[];
}

export interface BalanceSheetReport {
  asOfDate: string;
  cashAndBank: number;
  accountsReceivable: number;
  inventoryFifoValue: number;
  totalCurrentAssets: number;
  fixedAssets: number;
  totalAssets: number;
  accountsPayable: number;
  totalLiabilities: number;
  paidInCapital: number;
  prive: number;
  currentEarnings: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
  incomeStatement: {
    revenue: number;
    fifoCogs: number;
    grossProfit: number;
    operatingExpenses: number;
    opnameShrinkageNet: number;
    netProfit: number;
  };
}

export type TransactionAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'PROFILE_UPDATE'
  | 'RESET'
  | 'ROLLBACK';

export type TransactionStatus = 'COMMITTED' | 'ROLLED_BACK' | 'FAILED';

export interface TransactionLogEntry {
  txId: string;
  timestamp: string;
  action: TransactionAction;
  collection: string;
  recordId?: string;
  actor: string;
  storageMode: 'supabase' | 'local-json';
  status: TransactionStatus;
  durationMs: number;
  summary: string;
  before?: unknown;
  after?: unknown;
  rolledBackAt?: string;
  rollbackTxId?: string;
  targetTxId?: string;
  errorMessage?: string;
}

export interface DiskHealthInfo {
  path: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  thresholdPercent: number;
  isNearFull: boolean;
}

export interface BackupArchiveInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  reason: string;
  entryCount: number;
  supabaseUrl?: string;
}

export interface TransactionSystemStatus {
  activeEntryCount: number;
  ledgerSizeBytes: number;
  ledgerSizeMb: number;
  maxLogMb: number;
  oldestEntryTimestamp: string | null;
  oldestEntryAgeDays: number;
  archiveAfterDays: number;
  disk: DiskHealthInfo;
  backups: BackupArchiveInfo[];
}
