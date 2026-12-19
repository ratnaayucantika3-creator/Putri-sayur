import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  FileText,
  CreditCard,
  Lock,
  Unlock,
  Leaf,
  Apple,
  Package,
  Truck,
  CheckSquare,
  Square,
  AlertTriangle,
  Split,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  SearchInput,
  SectionHeader,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { DecimalInput } from '../components/DecimalInput';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import { SuratJalanModal } from '../components/SuratJalanModal';
import {
  computeFifoInventory,
  validateOrderStockAvailability,
} from '../../shared/financeEngine';
import {
  normalizeProductName,
  PRODUCT_CATEGORY_PRESETS,
  type DatabaseState,
  type OrderItemFulfillmentStatus,
  type OrderLineItem,
  type OrderPaymentSummary,
  type ProductCategory,
  type ProductInventorySummary,
  type SalesOrder,
} from '../../shared/types';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  generateId,
  generateInvoiceNumber,
  generateSuratJalanNumber,
  todayISO,
} from '../../shared/formatters';

interface EditableLine {
  id: string;
  category: ProductCategory;
  productId: string;
  unit: string;
  qty: number;
  catalogPrice: number;
  priceFromCustomer: boolean;
  buyerPic: string;
  fulfillmentStatus: OrderItemFulfillmentStatus;
  shortfallNote: string;
}

export function OrdersPage({
  db,
  orderSummaries,
  inventoryByProduct,
  canViewFinance = true,
  onCreateOrder,
  onUpdateOrder,
  onDeleteOrder,
  onOpenInvoice,
  onQuickPay,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  inventoryByProduct: Map<string, ProductInventorySummary>;
  canViewFinance?: boolean;
  onCreateOrder: (order: Partial<SalesOrder>) => Promise<void>;
  onUpdateOrder: (id: string, order: Partial<SalesOrder>) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
  onOpenInvoice: (summary: OrderPaymentSummary) => void;
  onQuickPay: (summary: OrderPaymentSummary) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterDelivery, setFilterDelivery] = useState('ALL');
  const [filterPic, setFilterPic] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const [viewSummary, setViewSummary] = useState<OrderPaymentSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesOrder | null>(null);

  const [fulfillOrder, setFulfillOrder] = useState<SalesOrder | null>(null);
  const [fulfillItems, setFulfillItems] = useState<OrderLineItem[]>([]);
  const [shipDate, setShipDate] = useState(todayISO());
  const [fulfillSaving, setFulfillSaving] = useState(false);
  const [sjOrder, setSjOrder] = useState<SalesOrder | null>(null);

  const [noPo, setNoPo] = useState('');
  const [noPr, setNoPr] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [department, setDepartment] = useState('');
  const [pic, setPic] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<EditableLine[]>([]);
  const [saving, setSaving] = useState(false);

  const lookupCustomerPrice = (custName: string, prodId: string) => {
    const prod = db.products.find((p) => p.id === prodId);
    if (!prod) return null;
    const targetCust = custName.trim().toUpperCase();
    const targetProdNorm = normalizeProductName(prod.name);
    const match = (db.customerPrices || []).find(
      (cp) =>
        cp.customerName.trim().toUpperCase() === targetCust &&
        (cp.productId === prod.id || normalizeProductName(cp.productName) === targetProdNorm)
    );
    if (match && match.sellPrice > 0) {
      return {
        price: match.sellPrice,
        unit: match.unit || prod.unit,
        fromCustomer: true,
      };
    }
    return {
      price: prod.catalogPrice,
      unit: prod.unit,
      fromCustomer: false,
    };
  };

  const allCategories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORY_PRESETS);
    db.products.forEach((p) => p.category && set.add(p.category));
    return Array.from(set);
  }, [db.products]);

  const productsByCategory = useMemo(() => {
    const map: Record<string, typeof db.products> = {};
    for (const c of allCategories) map[c] = [];
    for (const p of db.products) {
      const cat = p.category || 'Lainnya';
      if (!map[cat]) map[cat] = [];
      map[cat].push(p);
    }
    return map;
  }, [db.products, allCategories]);

  const activeInventoryByProduct = useMemo(() => {
    if (!editingOrder) return inventoryByProduct;
    return computeFifoInventory({
      ...db,
      orders: db.orders.filter((o) => o.id !== editingOrder.id),
    }).inventoryByProduct;
  }, [db, editingOrder, inventoryByProduct]);

  const productOptionsByCat = useMemo(() => {
    const res: Record<string, SelectOption[]> = {};
    for (const [cat, prods] of Object.entries(productsByCategory)) {
      res[cat] = prods.map((p) => {
        const custInfo = customerName ? lookupCustomerPrice(customerName, p.id) : null;
        const effectivePrice = custInfo ? custInfo.price : p.catalogPrice;
        const effectiveUnit = custInfo ? custInfo.unit : p.unit;
        const avail = activeInventoryByProduct.get(p.id)?.currentQty || 0;
        const stockLabel = avail <= 0 ? 'Stok 0 (HABIS)' : `Stok ${formatNumber(avail)}`;
        return {
          value: p.id,
          label: p.name,
          badge: `${effectiveUnit} • ${stockLabel}`,
          sublabel: `${p.code} • ${custInfo?.fromCustomer ? 'Harga Customer' : 'Katalog'} ${formatRupiah(effectivePrice)}/${effectiveUnit}`,
          imageUrl: p.imageUrl,
          searchText: `${p.code} ${p.name} ${effectiveUnit} ${p.category}`,
        };
      });
    }
    return res;
  }, [productsByCategory, customerName, db.customerPrices, activeInventoryByProduct]);

  const customerSelectOptions = useMemo<SelectOption[]>(
    () =>
      db.customers.map((c) => {
        const depts =
          c.departments && c.departments.length > 0
            ? c.departments
            : c.defaultDepartment
              ? [c.defaultDepartment]
              : [];
        const customPriceCount = (db.customerPrices || []).filter(
          (cp) => cp.customerName.trim().toUpperCase() === c.name.trim().toUpperCase()
        ).length;
        return {
          value: c.name,
          label: c.name,
          badge: customPriceCount > 0 ? `${customPriceCount} harga` : `${depts.length} Dept`,
          sublabel: c.address || 'Alamat belum diatur',
          searchText: `${c.name} ${c.address || ''} ${depts.join(' ')}`,
        };
      }),
    [db.customers, db.customerPrices]
  );

  const availableDepartmentsForCustomer = useMemo(() => {
    const matched = db.customers.find((c) => c.name === customerName);
    const set = new Set<string>();
    if (matched) {
      if (matched.departments) matched.departments.forEach((d) => set.add(d));
      if (matched.defaultDepartment) set.add(matched.defaultDepartment);
    }
    if (set.size === 0) db.departments.forEach((d) => set.add(d.name));
    if (department && !set.has(department)) set.add(department);
    return Array.from(set);
  }, [db.customers, db.departments, customerName, department]);

  const previewInvoiceNumber = useMemo(() => {
    const maxSeq = db.orders.reduce((max, o, idx) => Math.max(max, o.invoiceSeq || idx + 1), 0);
    const seq = editingOrder?.invoiceSeq || maxSeq + 1;
    return generateInvoiceNumber(customerName || 'UMUM', seq, orderDate);
  }, [db.orders, editingOrder, customerName, orderDate]);

  const deptFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua Departemen' },
      ...db.departments.map((d) => ({ value: d.name, label: d.name })),
    ],
    [db.departments]
  );

  const statusFilterOptions: SelectOption[] = [
    { value: 'ALL', label: 'Semua Status Bayar' },
    { value: 'BELUM_BAYAR', label: 'Belum Bayar' },
    { value: 'SEBAGIAN', label: 'Dibayar Sebagian' },
    { value: 'LUNAS', label: 'Lunas' },
  ];

  const deliveryFilterOptions: SelectOption[] = [
    { value: 'ALL', label: 'Semua Pengiriman' },
    { value: 'UNSHIPPED', label: 'Belum Kirim / Ceklis' },
    { value: 'SHIPPED', label: 'Sudah Terkirim (SJ)' },
  ];

  const picFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua PIC' },
      ...db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
    ],
    [db.pics]
  );

  const picFormOptions = useMemo<SelectOption[]>(() => {
    const map = new Map<string, SelectOption>();
    for (const p of db.pics) {
      if (!p.name) continue;
      map.set(p.name.trim().toLowerCase(), {
        value: p.name,
        label: p.name,
        sublabel: p.role || 'PIC',
      });
    }
    for (const u of db.users || []) {
      const name = u.fullName?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          value: name,
          label: name,
          sublabel: u.role || 'Karyawan',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [db.pics, db.users]);

  const categoryOptions = useMemo<SelectOption[]>(
    () => allCategories.map((c) => ({ value: c, label: c })),
    [allCategories]
  );

  const pendingShortfalls = useMemo(() => {
    const alerts: Array<{
      order: SalesOrder;
      item: OrderLineItem;
      available: number;
      shortfall: number;
    }> = [];
    for (const order of db.orders) {
      const isShipped = order.deliveryStatus === undefined || order.deliveryStatus === 'SHIPPED';
      if (isShipped) continue;
      for (const item of order.items) {
        if (item.fulfillmentStatus === 'CANCELED') continue;
        const avail = inventoryByProduct.get(item.productId)?.currentQty || 0;
        if (avail < item.qty) {
          alerts.push({
            order,
            item,
            available: avail,
            shortfall: Number((item.qty - avail).toFixed(4)),
          });
        }
      }
    }
    return alerts;
  }, [db.orders, inventoryByProduct]);

  const makeBlankLine = (category: ProductCategory): EditableLine => ({
    id: generateId('oi'),
    category,
    productId: '',
    unit: '',
    qty: 0,
    catalogPrice: 0,
    priceFromCustomer: false,
    buyerPic: '',
    fulfillmentStatus: 'PENDING',
    shortfallNote: '',
  });

  const openCreateModal = () => {
    setEditingOrder(null);
    setNoPo('');
    setNoPr('');
    setOrderDate(todayISO());
    setCustomerName('');
    setCustomerAddress('');
    setDepartment('');
    setPic('');
    setNotes('');
    setLines([]);
    setFormOpen(true);
  };

  const openEditModal = (order: SalesOrder) => {
    setEditingOrder(order);
    setNoPo(order.noPo);
    setNoPr(order.noPr);
    setOrderDate(order.orderDate);
    setCustomerName(order.customerName);
    const matched = db.customers.find((c) => c.name === order.customerName);
    setCustomerAddress(order.customerAddress || matched?.address || '');
    setDepartment(order.department);
    setPic(order.pic);
    setNotes(order.notes || '');
    setLines(
      order.items.map((item) => ({
        id: item.id,
        category: item.category,
        productId: item.productId,
        unit: item.unit,
        qty: item.qty,
        catalogPrice: item.catalogPrice,
        priceFromCustomer: false,
        buyerPic: item.buyerPic || order.pic,
        fulfillmentStatus: item.fulfillmentStatus || 'PENDING',
        shortfallNote: item.shortfallNote || '',
      }))
    );
    setFormOpen(true);
  };

  const handleCustomerSelect = (name: string) => {
    setCustomerName(name);
    const matched = db.customers.find((c) => c.name === name);
    if (matched) {
      setCustomerAddress(matched.address || '');
      const depts =
        matched.departments && matched.departments.length > 0
          ? matched.departments
          : matched.defaultDepartment
            ? [matched.defaultDepartment]
            : [];
      if (depts.length > 0) setDepartment(depts[0]);
    } else {
      setCustomerAddress('');
    }

    setLines((prev) =>
      prev.map((row) => {
        if (!row.productId) return row;
        const resolved = lookupCustomerPrice(name, row.productId);
        if (!resolved) return row;
        return {
          ...row,
          unit: resolved.unit,
          catalogPrice: resolved.price,
          priceFromCustomer: resolved.fromCustomer,
        };
      })
    );
  };

  const updateLine = (idx: number, patch: Partial<EditableLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };

        if (patch.category !== undefined && patch.category !== row.category) {
          next.productId = '';
          next.unit = '';
          next.catalogPrice = 0;
          next.priceFromCustomer = false;
        }

        if (patch.productId && patch.productId !== row.productId) {
          const prod = db.products.find((p) => p.id === patch.productId);
          if (prod) {
            const resolved = lookupCustomerPrice(customerName, prod.id);
            next.unit = resolved?.unit || prod.unit;
            next.catalogPrice = resolved?.price ?? prod.catalogPrice;
            next.priceFromCustomer = Boolean(resolved?.fromCustomer);
            next.category = prod.category;
          }
        }
        return next;
      })
    );
  };

  const lineStockValidation = useMemo(() => {
    const requestedByProduct = new Map<string, number>();
    const zeroStockIds = new Set<string>();
    for (const l of lines) {
      if (!l.productId || l.fulfillmentStatus === 'CANCELED') continue;
      const avail = Math.max(0, Number((activeInventoryByProduct.get(l.productId)?.currentQty || 0).toFixed(4)));
      if (avail <= 0) zeroStockIds.add(l.productId);
      const q = Number(l.qty) || 0;
      if (q > 0) {
        requestedByProduct.set(
          l.productId,
          Number(((requestedByProduct.get(l.productId) || 0) + q).toFixed(4))
        );
      }
    }
    const items = lines
      .filter((l) => l.productId && l.qty > 0 && l.fulfillmentStatus !== 'CANCELED')
      .map((l) => {
        const prod = db.products.find((p) => p.id === l.productId);
        return {
          productId: l.productId,
          productName: prod?.name || 'Barang',
          unit: l.unit || prod?.unit || '',
          qty: Number(l.qty) || 0,
          fulfillmentStatus: l.fulfillmentStatus,
        };
      });
    const check = validateOrderStockAvailability(db, {
      id: editingOrder?.id,
      items,
    });
    return { requestedByProduct, zeroStockIds, check };
  }, [lines, db, editingOrder, activeInventoryByProduct]);

  const grandTotal = useMemo(
    () =>
      lines
        .filter((l) => l.fulfillmentStatus !== 'CANCELED')
        .reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.catalogPrice) || 0), 0),
    [lines]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noPo.trim() || !customerName.trim() || !department.trim() || !pic.trim()) {
      alert('Mohon lengkapi No. PO, Nama Pemesan, Departemen, dan PIC.');
      return;
    }
    const validItems: OrderLineItem[] = lines
      .filter((l) => l.productId && l.qty > 0)
      .map((l) => {
        const prod = db.products.find((p) => p.id === l.productId);
        const resolved = lookupCustomerPrice(customerName, l.productId);
        const price = Number(l.catalogPrice) || 0;
        const qty = Number(l.qty) || 0;
        return {
          id: l.id,
          productId: l.productId,
          productName: prod?.name || 'Barang',
          category: prod?.category || l.category,
          unit: resolved?.unit || prod?.unit || l.unit || db.units[0]?.name || '',
          qty,
          catalogPrice: price,
          subtotal: price * qty,
          buyerPic: l.buyerPic.trim() || pic.trim(),
          fulfillmentStatus: l.fulfillmentStatus || 'PENDING',
          shortfallNote: l.shortfallNote.trim() || undefined,
        };
      });

    if (validItems.length === 0) {
      alert('Tambahkan minimal 1 rincian barang dengan Qty > 0.');
      return;
    }

    const stockCheck = validateOrderStockAvailability(db, {
      id: editingOrder?.id,
      items: validItems,
    });
    if (!stockCheck.ok) {
      alert(stockCheck.message);
      return;
    }

    const activeTotal = validItems
      .filter((i) => i.fulfillmentStatus !== 'CANCELED')
      .reduce((s, i) => s + i.subtotal, 0);

    setSaving(true);
    try {
      const payload: Partial<SalesOrder> = {
        noPo: noPo.trim(),
        noPr: noPr.trim(),
        orderDate,
        customerName: customerName.trim(),
        customerAddress: customerAddress.trim() || undefined,
        department: department.trim(),
        pic: pic.trim(),
        items: validItems,
        totalAmount: activeTotal,
        notes: notes.trim(),
        deliveryStatus: editingOrder ? editingOrder.deliveryStatus || 'DRAFT' : 'DRAFT',
        deliveryDate: editingOrder?.deliveryDate,
        suratJalanNumber: editingOrder?.suratJalanNumber,
        batchLabel: editingOrder?.batchLabel || 'Kloter 1',
      };
      if (editingOrder) {
        await onUpdateOrder(editingOrder.id, payload);
      } else {
        await onCreateOrder(payload);
      }
      setFormOpen(false);
    } catch {
      return;
    } finally {
      setSaving(false);
    }
  };

  const openFulfillModal = (order: SalesOrder) => {
    setFulfillOrder(order);
    setFulfillItems(
      order.items.map((it) => ({
        ...it,
        fulfillmentStatus:
          it.fulfillmentStatus || (order.deliveryStatus === 'SHIPPED' ? 'READY' : 'PENDING'),
      }))
    );
    setShipDate(order.deliveryDate || todayISO());
  };

  const toggleFulfillItem = (itemId: string, status: OrderItemFulfillmentStatus) => {
    setFulfillItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, fulfillmentStatus: status } : it))
    );
  };

  const readyItemsCount = fulfillItems.filter((i) => i.fulfillmentStatus === 'READY').length;
  const unreadyItems = fulfillItems.filter((i) => i.fulfillmentStatus !== 'READY');
  const allReadyToShip = fulfillItems.length > 0 && unreadyItems.length === 0;

  const handleSaveChecklistOnly = async () => {
    if (!fulfillOrder) return;
    setFulfillSaving(true);
    try {
      const nextDeliveryStatus =
        fulfillOrder.deliveryStatus === 'SHIPPED'
          ? 'SHIPPED'
          : allReadyToShip
            ? 'READY_TO_SHIP'
            : 'DRAFT';
      const activeTotal = fulfillItems
        .filter((i) => i.fulfillmentStatus !== 'CANCELED')
        .reduce((s, i) => s + i.subtotal, 0);
      await onUpdateOrder(fulfillOrder.id, {
        items: fulfillItems,
        totalAmount: activeTotal,
        deliveryStatus: nextDeliveryStatus,
      });
      setFulfillOrder(null);
    } finally {
      setFulfillSaving(false);
    }
  };

  const handleSplitUnreadyToNextKloter = async () => {
    if (!fulfillOrder) return;
    const readyList = fulfillItems.filter((i) => i.fulfillmentStatus === 'READY');
    const pendingList = fulfillItems.filter((i) => i.fulfillmentStatus !== 'READY');

    if (readyList.length === 0) {
      alert('Ceklis minimal 1 barang yang READY terlebih dahulu sebelum memindahkan sisanya ke kloter berikutnya.');
      return;
    }
    if (pendingList.length === 0) return;

    setFulfillSaving(true);
    try {
      const basePr = fulfillOrder.noPr.replace(/-K\d+$/i, '');
      const existingBatchCount = db.orders.filter(
        (o) => o.noPr === basePr || o.noPr.startsWith(`${basePr}-K`)
      ).length;
      const nextKloterNum = existingBatchCount + 1;
      const nextPr = `${basePr}-K${nextKloterNum}`;

      const readyTotal = readyList.reduce((s, i) => s + i.subtotal, 0);
      await onUpdateOrder(fulfillOrder.id, {
        items: readyList,
        totalAmount: readyTotal,
        deliveryStatus: 'READY_TO_SHIP',
        batchLabel: fulfillOrder.batchLabel || 'Kloter 1',
      });

      const nextItems: OrderLineItem[] = pendingList.map((it) => ({
        ...it,
        id: generateId('oi'),
        fulfillmentStatus: 'PENDING',
      }));
      const nextTotal = nextItems.reduce((s, i) => s + i.subtotal, 0);
      await onCreateOrder({
        noPo: fulfillOrder.noPo,
        noPr: nextPr,
        orderDate: todayISO(),
        customerName: fulfillOrder.customerName,
        customerAddress: fulfillOrder.customerAddress,
        department: fulfillOrder.department,
        pic: fulfillOrder.pic,
        items: nextItems,
        totalAmount: nextTotal,
        notes: `Kloter susulan dari ${fulfillOrder.noPr} (${nextItems.length} barang belum ready).`,
        deliveryStatus: 'DRAFT',
        batchLabel: `Kloter ${nextKloterNum} (Susulan)`,
        parentOrderId: fulfillOrder.id,
      });

      setFulfillItems(readyList);
      setFulfillOrder({
        ...fulfillOrder,
        items: readyList,
        totalAmount: readyTotal,
        deliveryStatus: 'READY_TO_SHIP',
      });
    } finally {
      setFulfillSaving(false);
    }
  };

  const handleMarkShipped = async () => {
    if (!fulfillOrder) return;
    if (!allReadyToShip) {
      alert(
        'Masih ada barang yang belum READY. Ceklis semua barang yang siap, atau klik "Pindah Sisa ke Kloter Berikutnya" terlebih dahulu.'
      );
      return;
    }
    const shipStockCheck = validateOrderStockAvailability(db, {
      id: fulfillOrder.id,
      items: fulfillItems,
    });
    if (!shipStockCheck.ok) {
      alert(shipStockCheck.message);
      return;
    }
    setFulfillSaving(true);
    try {
      const deliveryDate = shipDate || todayISO();
      const sjNo =
        fulfillOrder.suratJalanNumber ||
        generateSuratJalanNumber(
          fulfillOrder.customerName,
          fulfillOrder.invoiceSeq || 1,
          deliveryDate
        );
      const activeTotal = fulfillItems.reduce((s, i) => s + i.subtotal, 0);
      await onUpdateOrder(fulfillOrder.id, {
        items: fulfillItems,
        totalAmount: activeTotal,
        deliveryStatus: 'SHIPPED',
        deliveryDate,
        suratJalanNumber: sjNo,
      });
      const shippedSnapshot: SalesOrder = {
        ...fulfillOrder,
        items: fulfillItems,
        totalAmount: activeTotal,
        deliveryStatus: 'SHIPPED',
        deliveryDate,
        suratJalanNumber: sjNo,
      };
      setFulfillOrder(null);
      setSjOrder(shippedSnapshot);
    } catch {
      return;
    } finally {
      setFulfillSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return orderSummaries.filter((s) => {
      const q = search.toLowerCase().trim();
      if (q) {
        const match =
          s.order.noPo.toLowerCase().includes(q) ||
          s.order.noPr.toLowerCase().includes(q) ||
          (s.order.suratJalanNumber || '').toLowerCase().includes(q) ||
          s.order.customerName.toLowerCase().includes(q) ||
          s.order.department.toLowerCase().includes(q) ||
          s.order.items.some(
            (i) =>
              i.productName.toLowerCase().includes(q) ||
              (i.buyerPic || '').toLowerCase().includes(q)
          );
        if (!match) return false;
      }
      if (filterDept !== 'ALL' && s.order.department !== filterDept) return false;
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (filterPic !== 'ALL' && s.order.pic !== filterPic) return false;
      if (filterDelivery !== 'ALL') {
        const isShipped = s.order.deliveryStatus === undefined || s.order.deliveryStatus === 'SHIPPED';
        if (filterDelivery === 'SHIPPED' && !isShipped) return false;
        if (filterDelivery === 'UNSHIPPED' && isShipped) return false;
      }
      return true;
    });
  }, [orderSummaries, search, filterDept, filterStatus, filterPic, filterDelivery]);

  const totalFilteredValue = filtered.reduce((s, o) => s + o.order.totalAmount, 0);
  const totalFilteredRemaining = filtered.reduce((s, o) => s + o.remainingAmount, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pesanan Customer (PO / PR & Surat Jalan)"
        subtitle="Catat order dengan PIC pembeli per barang & harga otomatis per customer. Ceklis kesiapan barang, pindahkan barang kurang ke kloter selanjutnya, cetak Surat Jalan, dan stok otomatis terpotong saat dikirim."
        actions={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Pesanan Baru
          </button>
        }
      />

      {pendingShortfalls.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Alert Barang Kurang ({pendingShortfalls.length} item pada pesanan belum dikirim)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {pendingShortfalls.slice(0, 6).map((sf) => (
              <div
                key={`${sf.order.id}-${sf.item.id}`}
                className="bg-white/85 rounded-xl px-3 py-2 border border-[#FECACA] text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A] truncate">{sf.item.productName}</p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {sf.order.noPr} • {sf.order.customerName}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono font-bold text-[#DC2626]">
                    Kurang {formatNumber(sf.shortfall)} {sf.item.unit}
                  </p>
                  <p className="text-[10px] text-[#64748B]">
                    Stok {formatNumber(sf.available)} / Pesan {formatNumber(sf.item.qty)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari No. PO, No. PR, No. SJ, customer, barang, atau PIC pembeli..."
          className="flex-1 min-w-[240px]"
        />
        <SearchableSelect
          searchable={false}
          options={deliveryFilterOptions}
          value={filterDelivery}
          onChange={setFilterDelivery}
          className="w-44"
        />
        <SearchableSelect
          searchable={false}
          options={deptFilterOptions}
          value={filterDept}
          onChange={setFilterDept}
          className="w-44"
        />
        <SearchableSelect
          searchable={false}
          options={statusFilterOptions}
          value={filterStatus}
          onChange={setFilterStatus}
          className="w-44"
        />
        <SearchableSelect
          searchable={false}
          options={picFilterOptions}
          value={filterPic}
          onChange={setFilterPic}
          className="w-40"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#64748B]">Jumlah Pesanan</span>
          <span className="text-base font-bold text-[#0F172A]">{filtered.length} Order</span>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#64748B]">Total Nilai Pesanan</span>
          <span className="text-base font-mono font-bold text-[#059669] tabular-nums">
            {formatRupiah(totalFilteredValue)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#64748B]">Sisa Belum Dibayar</span>
          <span className="text-base font-mono font-bold text-[#B45309] tabular-nums">
            {formatRupiah(totalFilteredRemaining)}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Belum ada pesanan ditemukan"
            description="Buat pesanan baru atau ubah kata kunci pencarian Anda."
            action={
              <button
                onClick={openCreateModal}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
              >
                + Buat Pesanan Pertama
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase tracking-wider text-[#64748B]">
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">No. PR / No. PO / SJ</th>
                  <th className="py-3 px-4 text-left">Pemesan & Departemen</th>
                  <th className="py-3 px-4 text-center">Pengiriman & Ceklis</th>
                  <th className="py-3 px-4 text-right">Total Tagihan</th>
                  <th className="py-3 px-4 text-center">Bayar</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filtered.map((s) => {
                  const isShipped =
                    s.order.deliveryStatus === undefined || s.order.deliveryStatus === 'SHIPPED';
                  const readyCount = s.order.items.filter(
                    (i) => i.fulfillmentStatus === 'READY' || isShipped
                  ).length;
                  const totalItems = s.order.items.length;
                  const hasShortfall =
                    !isShipped &&
                    s.order.items.some(
                      (i) =>
                        i.fulfillmentStatus !== 'CANCELED' &&
                        (inventoryByProduct.get(i.productId)?.currentQty || 0) < i.qty
                    );
                  return (
                    <tr key={s.order.id} className="hover:bg-[#F8FAFC] transition">
                      <td className="py-3 px-4 whitespace-nowrap text-[#64748B] text-xs">
                        <div>Pesan: {formatDateID(s.order.orderDate)}</div>
                        {s.order.deliveryDate && (
                          <div className="text-[#059669] font-semibold mt-0.5">
                            Kirim: {formatDateID(s.order.deliveryDate)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#059669]">{s.order.noPr}</span>
                          {s.order.batchLabel && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#334155] font-semibold">
                              {s.order.batchLabel}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-[#0F172A]">
                          {s.order.invoiceNumber ||
                            generateInvoiceNumber(
                              s.order.customerName,
                              s.order.invoiceSeq || 1,
                              s.order.orderDate
                            )}
                        </p>
                        <p className="font-mono text-[10px] text-[#94A3B8]">
                          {s.order.noPo}
                          {s.order.suratJalanNumber ? ` • ${s.order.suratJalanNumber}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{s.order.customerName}</p>
                        <p className="text-xs text-[#64748B]">
                          {s.order.department} • PIC: {s.order.pic}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          {isShipped ? (
                            <Badge color="emerald">Terkirim (Stok Dipotong)</Badge>
                          ) : s.order.deliveryStatus === 'READY_TO_SHIP' ? (
                            <Badge color="blue">Siap Kirim ({readyCount}/{totalItems})</Badge>
                          ) : (
                            <Badge color={hasShortfall ? 'rose' : 'amber'}>
                              {hasShortfall
                                ? `Kurang Stok (${readyCount}/${totalItems})`
                                : `Ceklis (${readyCount}/${totalItems})`}
                            </Badge>
                          )}
                          <button
                            type="button"
                            onClick={() => openFulfillModal(s.order)}
                            className="text-[11px] font-semibold text-[#0F172A] underline hover:text-[#059669] cursor-pointer"
                          >
                            {isShipped ? 'Lihat Ceklis / SJ' : 'Ceklis & Kirim →'}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                        <div>{formatRupiah(s.order.totalAmount)}</div>
                        {s.remainingAmount > 0 && (
                          <div className="text-[11px] font-semibold text-[#B45309]">
                            Sisa {formatRupiah(s.remainingAmount)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {s.status === 'LUNAS' && <Badge color="emerald">Lunas</Badge>}
                        {s.status === 'SEBAGIAN' && <Badge color="amber">Sebagian</Badge>}
                        {s.status === 'BELUM_BAYAR' && <Badge color="rose">Belum Bayar</Badge>}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewSummary(s)}
                          onEdit={() => openEditModal(s.order)}
                          onDelete={() => setDeleteTarget(s.order)}
                          extra={
                            <>
                              {(isShipped || s.order.deliveryStatus === 'READY_TO_SHIP') && (
                                <button
                                  onClick={() => setSjOrder(s.order)}
                                  className="p-1.5 rounded-lg text-[#059669] hover:bg-[#ECFDF5] transition cursor-pointer"
                                  title="Cetak Surat Jalan"
                                >
                                  <Truck className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                onClick={() => onOpenInvoice(s)}
                                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                                title="Cetak Invoice"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              {s.remainingAmount > 0 && (
                                <button
                                  onClick={() => onQuickPay(s)}
                                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#059669] hover:bg-[#ECFDF5] transition cursor-pointer"
                                  title="Bayar No. PR ini"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingOrder ? `Edit Pesanan — ${editingOrder.noPr}` : 'Buat Pesanan Customer Baru'}
        subtitle="Pilih customer & barang — harga jual khusus customer otomatis terisi. Isi PIC pembeli pada tiap baris barang."
        size="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="order-form"
              disabled={saving || !lineStockValidation.check.ok || lineStockValidation.zeroStockIds.size > 0}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editingOrder ? 'Simpan Perubahan' : 'Simpan Pesanan (Belum Kirim)'}
            </button>
          </>
        }
      >
        <form id="order-form" onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0]">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                No. PO (Purchase Order) *
              </label>
              <input
                required
                value={noPo}
                onChange={(e) => setNoPo(e.target.value)}
                placeholder="Masukkan No. PO..."
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#64748B] mb-1">
                <span>No. PR (Opsional)</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] text-[9px] font-bold">
                  OPSIONAL
                </span>
              </label>
              <input
                value={noPr}
                onChange={(e) => setNoPr(e.target.value)}
                placeholder="Kosongkan jika belum ada..."
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Tanggal Pesan *
              </label>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Nama Pemesan / Customer *
              </label>
              <SearchableSelect
                options={customerSelectOptions}
                value={customerName}
                onChange={handleCustomerSelect}
                placeholder="Pilih customer..."
                searchPlaceholder="Ketik nama customer..."
              />
            </div>
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#64748B] mb-1">
                <span>Departemen (Sesuai Customer) *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <SearchableSelect
                autoFilled={!!department}
                searchable={availableDepartmentsForCustomer.length > 5}
                options={availableDepartmentsForCustomer.map((dName) => ({
                  value: dName,
                  label: dName,
                }))}
                value={department}
                onChange={setDepartment}
                placeholder="Pilih departemen..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                PIC Utama Pesanan *
              </label>
              <SearchableSelect
                searchable={false}
                options={picFormOptions}
                value={pic}
                onChange={setPic}
                placeholder="Pilih PIC..."
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="px-3.5 py-2.5 rounded-xl border field-auto text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#059669] block">
                    No. Invoice Otomatis (Format SYR)
                  </span>
                  <span className="font-mono font-bold text-sm text-[#065F46]">
                    {previewInvoiceNumber}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#A7F3D0] text-[#047857] text-[10px] font-bold">
                  AUTO
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl border field-auto text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#059669] block">
                    Alamat Customer (Otomatis)
                  </span>
                  <span className="font-medium text-[#065F46] truncate block">
                    {customerAddress || 'Belum ada alamat di Master Customer'}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#A7F3D0] text-[#047857] text-[10px] font-bold shrink-0">
                  AUTO
                </span>
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Catatan Pengiriman (Opsional)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masukkan catatan pengiriman..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#0F172A]">
                  Rincian Barang Dipesan (dengan PIC Pembeli & Harga Per Customer)
                </h4>
                <p className="text-xs text-[#64748B]">
                  Stok gudang belum dipotong saat simpan pesanan — stok otomatis dipotong ketika pesanan ditandai <strong>Terkirim (Surat Jalan)</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine('Sayur')])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] hover:bg-[#D1FAE5] cursor-pointer"
                >
                  <Leaf className="w-3.5 h-3.5" /> + Sayur
                </button>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine('Buah')])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] hover:bg-[#f6e3d0] cursor-pointer"
                >
                  <Apple className="w-3.5 h-3.5" /> + Buah
                </button>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine('Lainnya')])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] hover:bg-[#e1e9f0] cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" /> + Lainnya
                </button>
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 px-2 text-left w-[108px]">Kategori</th>
                    <th className="py-2.5 px-2 text-left min-w-[230px]">Nama Barang</th>
                    <th className="py-2.5 px-2 text-left min-w-[185px]">PIC Pembeli</th>
                    <th className="py-2.5 px-2 text-right w-[86px]">Qty</th>
                    <th className="py-2.5 px-2 text-left w-[112px]">Satuan</th>
                    <th className="py-2.5 px-2 text-right w-[142px]">Harga Jual</th>
                    <th className="py-2.5 px-2 text-right w-[120px]">Subtotal</th>
                    <th className="py-2.5 px-2 text-left min-w-[165px]">Keterangan</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 px-4 text-center text-xs text-[#64748B]">
                        Belum ada barang dipilih. Klik tombol{' '}
                        <strong className="text-[#047857]">+ Sayur</strong>,{' '}
                        <strong className="text-[#B45309]">+ Buah</strong>, atau{' '}
                        <strong className="text-[#1D4ED8]">+ Lainnya</strong> di atas untuk menambah baris barang.
                      </td>
                    </tr>
                  ) : (
                    lines.map((line, idx) => {
                      const subtotal = (Number(line.qty) || 0) * (Number(line.catalogPrice) || 0);
                      const availStock = line.productId
                        ? Math.max(0, Number((activeInventoryByProduct.get(line.productId)?.currentQty || 0).toFixed(4)))
                        : 0;
                      const totalReq = line.productId
                        ? lineStockValidation.requestedByProduct.get(line.productId) || 0
                        : 0;
                      const isZeroStock = !!line.productId && availStock <= 0;
                      const isOverStock = !!line.productId && !isZeroStock && totalReq > availStock + 1e-6;
                      return (
                        <tr
                          key={line.id}
                          className={isZeroStock || isOverStock ? 'bg-[#FEF2F2]/60' : undefined}
                        >
                          <td className="p-2 align-top">
                            <SearchableSelect
                              compact
                              searchable={false}
                              options={categoryOptions}
                              value={line.category}
                              placeholder="Kategori..."
                              onChange={(val) =>
                                updateLine(idx, { category: val as ProductCategory })
                              }
                            />
                          </td>
                          <td className="p-2 align-top">
                            <SearchableSelect
                              compact
                              disabled={!line.category}
                              options={productOptionsByCat[line.category] || []}
                              value={line.productId}
                              onChange={(val) => updateLine(idx, { productId: val })}
                              placeholder={
                                line.category
                                  ? `Pilih ${line.category}...`
                                  : 'Pilih kategori dulu...'
                              }
                              searchPlaceholder="Ketik nama barang..."
                            />
                            {line.productId && (
                              <p
                                className={`mt-1 text-[10px] font-semibold leading-tight ${
                                  isZeroStock || isOverStock ? 'text-[#DC2626]' : 'text-[#059669]'
                                }`}
                              >
                                {isZeroStock
                                  ? `Stok sistem 0 ${line.unit} — kosong, input/belanja stok dulu!`
                                  : isOverStock
                                    ? `Stok ${formatNumber(availStock)} ${line.unit} tidak cukup (total pesan ${formatNumber(totalReq)} ${line.unit})`
                                    : `Stok tersedia: ${formatNumber(availStock)} ${line.unit}`}
                              </p>
                            )}
                          </td>
                          <td className="p-2 align-top">
                            <SearchableSelect
                              compact
                              allowClear
                              allowCustom
                              searchable
                              options={picFormOptions}
                              value={line.buyerPic}
                              onChange={(val) => updateLine(idx, { buyerPic: val })}
                              placeholder="Pilih PIC..."
                              searchPlaceholder="Cari atau ketik nama PIC..."
                            />
                          </td>
                          <td className="p-2 align-top">
                            <DecimalInput
                              min={0}
                              allowBlankZero
                              placeholder="0"
                              value={line.qty}
                              onChange={(val) => updateLine(idx, { qty: val })}
                              className={`w-full px-2.5 py-1.5 text-xs font-mono text-right rounded-xl border bg-white tabular-nums font-semibold ${
                                isZeroStock || isOverStock ? 'border-[#EF4444] text-[#DC2626]' : 'border-[#CBD5E1]'
                              }`}
                            />
                          </td>
                          <td className="p-2 align-top">
                            <div
                              title="Satuan otomatis mengikuti pengaturan katalog / harga customer"
                              className={`w-full px-2.5 py-1.5 text-xs text-center font-semibold rounded-xl border select-none ${
                                line.unit
                                  ? 'field-auto'
                                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]'
                              }`}
                            >
                              {line.unit || 'Otomatis'}
                            </div>
                          </td>
                          <td className="p-2 align-top">
                            <CurrencyInput
                              compact
                              allowBlankZero
                              autoFilled={line.priceFromCustomer}
                              value={line.catalogPrice}
                              onChange={(val) =>
                                updateLine(idx, { catalogPrice: val, priceFromCustomer: false })
                              }
                            />
                          </td>
                          <td className="p-2 align-top text-right font-mono font-bold text-[#0F172A] tabular-nums whitespace-nowrap text-xs pt-3.5">
                            {formatRupiah(subtotal)}
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="text"
                              value={line.shortfallNote}
                              onChange={(e) =>
                                updateLine(idx, { shortfallNote: e.target.value })
                              }
                              placeholder="Tulis keterangan..."
                              className="w-full min-w-[140px] px-2.5 py-1.5 text-xs rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] placeholder:text-[#94A3B8]"
                            />
                          </td>
                          <td className="p-2 align-top text-center">
                            <button
                              type="button"
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {(!lineStockValidation.check.ok || lineStockValidation.zeroStockIds.size > 0) && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Pesanan belum bisa disimpan — stok sistem tidak cukup / kosong</p>
                  <p className="mt-0.5">
                    {!lineStockValidation.check.ok
                      ? lineStockValidation.check.message
                      : 'Terdapat barang dengan stok sistem 0. Hapus baris tersebut atau input stok / belanja stok terlebih dahulu.'}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0F172A] text-white rounded-2xl px-6 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                  Total Keseluruhan Pesanan (Harga × Qty)
                </p>
                <p className="text-xs text-[#CBD5E1] mt-0.5">
                  {lines.length} baris barang • Customer: {customerName || '-'}
                </p>
              </div>
              <p className="text-2xl font-mono font-bold tabular-nums text-[#6EE7B7]">
                {formatRupiah(grandTotal)}
              </p>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!fulfillOrder}
        onClose={() => !fulfillSaving && setFulfillOrder(null)}
        title={`Ceklis Kesiapan & Pengiriman — ${fulfillOrder?.noPr || ''}`}
        subtitle={
          fulfillOrder
            ? `${fulfillOrder.customerName} (${fulfillOrder.department}) • Ceklis barang yang sudah siap dikirim.`
            : ''
        }
        size="xl"
        footer={
          fulfillOrder && (
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {fulfillOrder.deliveryStatus !== 'SHIPPED' && (
                  <button
                    type="button"
                    disabled={fulfillSaving}
                    onClick={handleSaveChecklistOnly}
                    className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    Simpan Ceklis
                  </button>
                )}
                {fulfillOrder.deliveryStatus !== 'SHIPPED' &&
                  unreadyItems.length > 0 &&
                  readyItemsCount > 0 && (
                    <button
                      type="button"
                      disabled={fulfillSaving}
                      onClick={handleSplitUnreadyToNextKloter}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] hover:bg-[#f6e3d0] cursor-pointer"
                    >
                      <Split className="w-3.5 h-3.5" /> Pindah {unreadyItems.length} Item Belum Ready ke Kloter Berikutnya
                    </button>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(allReadyToShip || fulfillOrder.deliveryStatus === 'SHIPPED') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target: SalesOrder = {
                        ...fulfillOrder,
                        items: fulfillItems,
                        deliveryDate: shipDate,
                      };
                      setSjOrder(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#059669] text-[#059669] bg-[#ECFDF5] hover:bg-[#D1FAE5] cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" /> Cetak Surat Jalan
                  </button>
                )}
                {fulfillOrder.deliveryStatus !== 'SHIPPED' && allReadyToShip && (
                  <button
                    type="button"
                    disabled={fulfillSaving}
                    onClick={handleMarkShipped}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />{' '}
                    {fulfillSaving ? 'Memproses...' : 'Tandai Terkirim & Potong Stok'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFulfillOrder(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          )
        }
      >
        {fulfillOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
              <div>
                <p className="text-[11px] font-semibold text-[#64748B]">Status Pengiriman</p>
                <div className="mt-1">
                  {fulfillOrder.deliveryStatus === 'SHIPPED' ? (
                    <Badge color="emerald">TERKIRIM — Stok Sudah Dipotong</Badge>
                  ) : allReadyToShip ? (
                    <Badge color="blue">SEMUA READY — Siap Cetak SJ & Kirim</Badge>
                  ) : (
                    <Badge color="amber">
                      {readyItemsCount}/{fulfillItems.length} Barang Ready
                    </Badge>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                  Tanggal Kirim (Tanggal Potong Stok) *
                </label>
                <input
                  type="date"
                  disabled={fulfillOrder.deliveryStatus === 'SHIPPED'}
                  value={shipDate}
                  onChange={(e) => setShipDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-[#CBD5E1] bg-white disabled:bg-[#F8FAFC]"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#64748B]">No. Surat Jalan Otomatis</p>
                <p className="font-mono font-bold text-xs text-[#0F172A] mt-1.5">
                  {fulfillOrder.suratJalanNumber ||
                    generateSuratJalanNumber(
                      fulfillOrder.customerName,
                      fulfillOrder.invoiceSeq || 1,
                      shipDate
                    )}
                </p>
              </div>
            </div>

            {fulfillOrder.deliveryStatus !== 'SHIPPED' && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <p className="text-[#64748B]">
                  Ceklis barang yang sudah siap dikirim. Jika ada barang belum siap/kurang, klik{' '}
                  <strong>Pindah ke Kloter Berikutnya</strong> agar barang yang ready bisa langsung dikirim pakai Surat Jalan.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setFulfillItems((prev) =>
                      prev.map((it) => ({ ...it, fulfillmentStatus: 'READY' }))
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-[#ECFDF5] text-[#047857] font-semibold shrink-0 cursor-pointer"
                >
                  Ceklis Semua Ready
                </button>
              </div>
            )}

            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 px-3 text-center w-16">Ready</th>
                    <th className="py-2.5 px-3 text-left">Barang</th>
                    <th className="py-2.5 px-3 text-left">PIC Pembeli</th>
                    <th className="py-2.5 px-3 text-right">Qty Pesan</th>
                    <th className="py-2.5 px-3 text-right">Stok Gudang</th>
                    <th className="py-2.5 px-3 text-center">Status / Alert</th>
                    {fulfillOrder.deliveryStatus !== 'SHIPPED' && (
                      <th className="py-2.5 px-3 text-center">Cancel</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {fulfillItems.map((item) => {
                    const avail = inventoryByProduct.get(item.productId)?.currentQty || 0;
                    const isShort =
                      fulfillOrder.deliveryStatus !== 'SHIPPED' && avail < item.qty;
                    const isReady = item.fulfillmentStatus === 'READY';
                    const isCanceled = item.fulfillmentStatus === 'CANCELED';
                    return (
                      <tr
                        key={item.id}
                        className={isCanceled ? 'bg-[#FEF2F2]/40 opacity-75' : ''}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={fulfillOrder.deliveryStatus === 'SHIPPED'}
                            onClick={() =>
                              toggleFulfillItem(item.id, isReady ? 'PENDING' : 'READY')
                            }
                            className="cursor-pointer disabled:opacity-50"
                          >
                            {isReady ? (
                              <CheckSquare className="w-5 h-5 text-[#059669] mx-auto" />
                            ) : (
                              <Square className="w-5 h-5 text-[#94A3B8] mx-auto" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3">
                          <p
                            className={`font-semibold ${
                              isCanceled ? 'line-through text-[#DC2626]' : 'text-[#0F172A]'
                            }`}
                          >
                            {item.productName}
                          </p>
                          <p className="text-[11px] text-[#94A3B8]">{item.category}</p>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-[#334155]">
                          {item.buyerPic || fulfillOrder.pic}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                          {formatNumber(item.qty)} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                          <span className={isShort ? 'text-[#DC2626] font-bold' : 'text-[#059669]'}>
                            {formatNumber(avail)} {item.unit}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {isCanceled ? (
                            <Badge color="rose">Cancel / Kloter Berikutnya</Badge>
                          ) : isReady ? (
                            <Badge color="emerald">Ready</Badge>
                          ) : isShort ? (
                            <Badge color="rose">
                              Kurang {formatNumber(item.qty - avail)} {item.unit}
                            </Badge>
                          ) : (
                            <Badge color="amber">Belum Diceklis</Badge>
                          )}
                        </td>
                        {fulfillOrder.deliveryStatus !== 'SHIPPED' && (
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                toggleFulfillItem(item.id, isCanceled ? 'PENDING' : 'CANCELED')
                              }
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isCanceled
                                  ? 'bg-[#FEF2F2] text-[#DC2626]'
                                  : 'text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2]'
                              }`}
                              title={
                                isCanceled
                                  ? 'Batalkan cancel'
                                  : 'Cancel / tandai tidak terpenuhi (pindah kloter)'
                              }
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!viewSummary}
        onClose={() => setViewSummary(null)}
        title={`Detail Pesanan — ${viewSummary?.order.noPr || ''}`}
        subtitle={`No. PO: ${viewSummary?.order.noPo || ''} • ${viewSummary?.order.customerName || ''}`}
        size="xl"
        footer={
          viewSummary && (
            <>
              <button
                onClick={() => {
                  const ord = viewSummary.order;
                  setViewSummary(null);
                  openFulfillModal(ord);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl border border-[#059669] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5] cursor-pointer"
              >
                <Truck className="w-4 h-4" /> Ceklis & Surat Jalan
              </button>
              <button
                onClick={() => {
                  const s = viewSummary;
                  setViewSummary(null);
                  onOpenInvoice(s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <FileText className="w-4 h-4" /> Buka Invoice
              </button>
              {viewSummary.remainingAmount > 0 && (
                <button
                  onClick={() => {
                    const s = viewSummary;
                    setViewSummary(null);
                    onQuickPay(s);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" /> Input Pembayaran
                </button>
              )}
              <button
                onClick={() => setViewSummary(null)}
                className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
              >
                Tutup
              </button>
            </>
          )
        }
      >
        {viewSummary && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">Tanggal Pesan / Kirim</p>
                <p className="font-bold text-[#0F172A] mt-0.5">
                  {formatDateID(viewSummary.order.orderDate)}
                  {viewSummary.order.deliveryDate
                    ? ` → ${formatDateID(viewSummary.order.deliveryDate)}`
                    : ' (Belum Kirim)'}
                </p>
              </div>
              <div className="bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">Departemen</p>
                <p className="font-bold text-[#0F172A] mt-0.5">{viewSummary.order.department}</p>
              </div>
              <div className="bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">PIC Penanggung Jawab</p>
                <p className="font-bold text-[#0F172A] mt-0.5">{viewSummary.order.pic}</p>
              </div>
              {canViewFinance ? (
                <div className="bg-[#ECFDF5] p-3 rounded-xl border border-[#A7F3D0]">
                  <p className="text-[#047857]">Margin Kotor (FIFO)</p>
                  <p className="font-mono font-bold text-[#047857] mt-0.5 tabular-nums">
                    {formatRupiah(viewSummary.grossProfit)}
                  </p>
                </div>
              ) : (
                <div className="bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                  <p className="text-[#64748B]">No. Surat Jalan</p>
                  <p className="font-mono font-bold text-[#0F172A] mt-0.5">
                    {viewSummary.order.suratJalanNumber || '-'}
                  </p>
                </div>
              )}
            </div>

            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 px-3 text-left">Barang</th>
                    <th className="py-2.5 px-3 text-left">Kategori</th>
                    <th className="py-2.5 px-3 text-left">PIC Pembeli</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-center">Satuan</th>
                    <th className="py-2.5 px-3 text-right">Harga</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-3 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {viewSummary.order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3 font-semibold text-[#0F172A]">
                        {item.productName}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          color={
                            item.category === 'Sayur'
                              ? 'emerald'
                              : item.category === 'Buah'
                                ? 'orange'
                                : 'blue'
                          }
                        >
                          {item.category}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-[#334155]">
                        {item.buyerPic || viewSummary.order.pic}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(item.qty)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-medium">{item.unit}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(item.catalogPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(item.subtotal)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#64748B]">
                        {item.shortfallNote || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#059669] text-white">
                <p className="text-xs text-[#94A3B8]">Total Tagihan</p>
                <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.order.totalAmount)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                <p className="text-xs text-[#047857]">Sudah Dibayar</p>
                <p className="text-lg font-mono font-bold text-[#047857] tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.paidAmount)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
                <p className="text-xs text-[#B45309]">Sisa Tagihan</p>
                <p className="text-lg font-mono font-bold text-[#B45309] tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.remainingAmount)}
                </p>
              </div>
            </div>

            {viewSummary.order.notes && (
              <p className="text-xs text-[#334155] bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                <strong>Catatan:</strong> {viewSummary.order.notes}
              </p>
            )}
          </div>
        )}
      </Modal>

      <SuratJalanModal
        open={!!sjOrder}
        onClose={() => setSjOrder(null)}
        order={sjOrder}
        profile={db.profile}
        customerAddress={
          sjOrder
            ? db.customers.find((c) => c.name === sjOrder.customerName)?.address
            : undefined
        }
      />

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus pesanan ${deleteTarget?.noPr} (${deleteTarget?.customerName})? Stok gudang (FIFO) akan otomatis dikembalikan dan riwayat pembayaran terkait No. PR ini juga akan dihapus.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteOrder(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
