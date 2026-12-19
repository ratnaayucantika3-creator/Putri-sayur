import type {
  BalanceSheetReport,
  CashFlowReport,
  DatabaseState,
  FifoLayer,
  OrderPaymentSummary,
  ProductInventorySummary,
  PurchasePaymentSummary,
  StockMovement,
} from './types';
import { startOfMonthISO, formatNumber } from './formatters';

interface ChronologicalStockEvent {
  date: string;
  createdAt: string;
  priority: number;
  kind: 'PURCHASE' | 'SALE' | 'OPNAME';
  refId: string;
  refNumber: string;
  party: string;
  pic: string;
  productId: string;
  qty: number;
  unitCost?: number;
}

export interface OpnameBreakdown {
  loss: number;
  gain: number;
  net: number;
}

export interface FifoCalculationResult {
  inventoryByProduct: Map<string, ProductInventorySummary>;
  inventoryList: ProductInventorySummary[];
  totalFifoInventoryValue: number;
  orderCogsById: Map<string, number>;
  totalFifoCogs: number;
  totalOpnameShrinkageNet: number;
  totalOpnameLoss: number;
  totalOpnameGain: number;
  opnameValueImpactById: Map<string, number>;
  opnameBreakdownById: Map<string, OpnameBreakdown>;
  opnameItemImpactByKey: Map<string, { unitCost: number; valueImpact: number }>;
}

export function computeFifoInventory(
  db: DatabaseState,
  asOfDate?: string
): FifoCalculationResult {
  const cutoff = asOfDate || '9999-12-31';

  const productMap = new Map(db.products.map((p) => [p.id, p]));
  const events: ChronologicalStockEvent[] = [];

  for (const purchase of db.purchases) {
    if (purchase.purchaseDate > cutoff) continue;
    for (const item of purchase.items) {
      events.push({
        date: purchase.purchaseDate,
        createdAt: purchase.createdAt,
        priority: 1,
        kind: 'PURCHASE',
        refId: purchase.id,
        refNumber: purchase.invoiceNumber,
        party: purchase.supplierName,
        pic: purchase.pic,
        productId: item.productId,
        qty: item.qty,
        unitCost: item.buyPrice,
      });
    }
  }

  for (const order of db.orders) {
    const isShipped = order.deliveryStatus === undefined || order.deliveryStatus === 'SHIPPED';
    if (!isShipped) continue;
    const stockOutDate = order.deliveryDate || order.orderDate;
    if (stockOutDate > cutoff) continue;
    for (const item of order.items) {
      if (item.fulfillmentStatus === 'CANCELED') continue;
      events.push({
        date: stockOutDate,
        createdAt: order.createdAt,
        priority: 2,
        kind: 'SALE',
        refId: order.id,
        refNumber: order.suratJalanNumber || order.noPr,
        party: `${order.customerName} (${order.department})`,
        pic: item.buyerPic || order.pic,
        productId: item.productId,
        qty: item.qty,
      });
    }
  }

  for (const opname of db.opnames) {
    if (opname.opnameDate > cutoff) continue;
    for (const item of opname.items) {
      if (item.diffQty === 0) continue;
      events.push({
        date: opname.opnameDate,
        createdAt: opname.createdAt,
        priority: 3,
        kind: 'OPNAME',
        refId: opname.id,
        refNumber: opname.opnameNumber,
        party: 'Penyesuaian Stok Opname',
        pic: opname.pic,
        productId: item.productId,
        qty: item.diffQty,
      });
    }
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const layersByProduct = new Map<string, FifoLayer[]>();
  const movementsByProduct = new Map<string, StockMovement[]>();
  const statsByProduct = new Map<
    string,
    { totalInQty: number; totalOutQty: number; opnameNetQty: number; runningQty: number; negativeCostBalance: number }
  >();

  for (const p of db.products) {
    layersByProduct.set(p.id, []);
    movementsByProduct.set(p.id, []);
    statsByProduct.set(p.id, {
      totalInQty: 0,
      totalOutQty: 0,
      opnameNetQty: 0,
      runningQty: 0,
      negativeCostBalance: 0,
    });
  }

  const orderCogsById = new Map<string, number>();
  const opnameValueImpactById = new Map<string, number>();
  const opnameBreakdownById = new Map<string, OpnameBreakdown>();
  const opnameItemImpactByKey = new Map<string, { unitCost: number; valueImpact: number }>();
  let totalFifoCogs = 0;
  let totalOpnameShrinkageNet = 0;
  let totalOpnameLoss = 0;
  let totalOpnameGain = 0;

  const consumeFromLayers = (
    productId: string,
    qtyToConsume: number
  ): { totalCost: number; avgCost: number } => {
    const layers = layersByProduct.get(productId) || [];
    const prod = productMap.get(productId);
    const fallbackCost = prod?.referenceBuyPrice || 0;
    const stat = statsByProduct.get(productId);

    let remaining = qtyToConsume;
    let totalCost = 0;

    for (const layer of layers) {
      if (remaining <= 0) break;
      if (layer.remainingQty <= 0) continue;
      const take = Math.min(layer.remainingQty, remaining);
      layer.remainingQty = Number((layer.remainingQty - take).toFixed(4));
      layer.remainingValue = layer.remainingQty * layer.unitCost;
      totalCost += take * layer.unitCost;
      remaining = Number((remaining - take).toFixed(4));
    }

    if (remaining > 0) {
      const shortfallCost = remaining * fallbackCost;
      totalCost += shortfallCost;
      if (stat) {
        stat.negativeCostBalance += shortfallCost;
      }
    }

    return {
      totalCost,
      avgCost: qtyToConsume > 0 ? totalCost / qtyToConsume : fallbackCost,
    };
  };

  let moveIdx = 0;
  for (const ev of events) {
    const prod = productMap.get(ev.productId);
    if (!prod) continue;
    const layers = layersByProduct.get(ev.productId)!;
    const movements = movementsByProduct.get(ev.productId)!;
    const stat = statsByProduct.get(ev.productId)!;

    if (ev.kind === 'PURCHASE') {
      const unitCost = ev.unitCost ?? prod.referenceBuyPrice;
      let effectiveQty = ev.qty;

      if (stat.runningQty < 0 && stat.negativeCostBalance > 0) {
        const deficitQty = Math.abs(stat.runningQty);
        const coverQty = Math.min(deficitQty, effectiveQty);
        const coverCostRatio = coverQty / deficitQty;
        const settledNegativeCost = stat.negativeCostBalance * coverCostRatio;
        stat.negativeCostBalance = Math.max(0, stat.negativeCostBalance - settledNegativeCost);
        const actualCoverCost = coverQty * unitCost;
        const variance = actualCoverCost - settledNegativeCost;
        totalFifoCogs += variance;
        effectiveQty = Number((effectiveQty - coverQty).toFixed(4));
      }

      if (effectiveQty > 0) {
        layers.push({
          batchId: `${ev.refId}-${ev.productId}-${moveIdx}`,
          date: ev.date,
          sourceRef: ev.refNumber,
          sourceLabel: `Belanja: ${ev.party}`,
          unitCost,
          initialQty: ev.qty,
          remainingQty: effectiveQty,
          remainingValue: effectiveQty * unitCost,
        });
      }

      stat.totalInQty = Number((stat.totalInQty + ev.qty).toFixed(4));
      stat.runningQty = Number((stat.runningQty + ev.qty).toFixed(4));
      movements.push({
        id: `mov-${++moveIdx}`,
        date: ev.date,
        type: 'MASUK_BELI',
        reference: ev.refNumber,
        party: ev.party,
        pic: ev.pic,
        qtyChange: ev.qty,
        unitCost,
        valueChange: ev.qty * unitCost,
        balanceQtyAfter: stat.runningQty,
      });
    } else if (ev.kind === 'SALE') {
      const { totalCost, avgCost } = consumeFromLayers(ev.productId, ev.qty);
      orderCogsById.set(ev.refId, (orderCogsById.get(ev.refId) || 0) + totalCost);
      totalFifoCogs += totalCost;

      stat.totalOutQty = Number((stat.totalOutQty + ev.qty).toFixed(4));
      stat.runningQty = Number((stat.runningQty - ev.qty).toFixed(4));
      movements.push({
        id: `mov-${++moveIdx}`,
        date: ev.date,
        type: 'KELUAR_JUAL',
        reference: ev.refNumber,
        party: ev.party,
        pic: ev.pic,
        qtyChange: -ev.qty,
        unitCost: avgCost,
        valueChange: -totalCost,
        balanceQtyAfter: stat.runningQty,
      });
    } else if (ev.kind === 'OPNAME') {
      if (ev.qty < 0) {
        const shrinkQty = Math.abs(ev.qty);
        const { totalCost, avgCost } = consumeFromLayers(ev.productId, shrinkQty);
        totalOpnameShrinkageNet += totalCost;
        totalOpnameLoss += totalCost;
        opnameValueImpactById.set(
          ev.refId,
          (opnameValueImpactById.get(ev.refId) || 0) - totalCost
        );
        const curB = opnameBreakdownById.get(ev.refId) || { loss: 0, gain: 0, net: 0 };
        curB.loss += totalCost;
        curB.net = curB.gain - curB.loss;
        opnameBreakdownById.set(ev.refId, curB);
        opnameItemImpactByKey.set(`${ev.refId}:${ev.productId}`, {
          unitCost: avgCost,
          valueImpact: -totalCost,
        });

        stat.opnameNetQty = Number((stat.opnameNetQty - shrinkQty).toFixed(4));
        stat.runningQty = Number((stat.runningQty - shrinkQty).toFixed(4));
        movements.push({
          id: `mov-${++moveIdx}`,
          date: ev.date,
          type: 'OPNAME_MINUS',
          reference: ev.refNumber,
          party: 'Stok Opname (Susut/Kurang)',
          pic: ev.pic,
          qtyChange: -shrinkQty,
          unitCost: avgCost,
          valueChange: -totalCost,
          balanceQtyAfter: stat.runningQty,
        });
      } else if (ev.qty > 0) {
        const activeLayers = layers.filter((l) => l.remainingQty > 0);
        const refUnitCost =
          activeLayers.length > 0
            ? activeLayers[activeLayers.length - 1].unitCost
            : prod.referenceBuyPrice;
        const surplusVal = ev.qty * refUnitCost;

        layers.push({
          batchId: `${ev.refId}-${ev.productId}-${moveIdx}`,
          date: ev.date,
          sourceRef: ev.refNumber,
          sourceLabel: 'Penyesuaian Opname (+)',
          unitCost: refUnitCost,
          initialQty: ev.qty,
          remainingQty: ev.qty,
          remainingValue: surplusVal,
        });

        totalOpnameShrinkageNet -= surplusVal;
        totalOpnameGain += surplusVal;
        opnameValueImpactById.set(
          ev.refId,
          (opnameValueImpactById.get(ev.refId) || 0) + surplusVal
        );
        const curB = opnameBreakdownById.get(ev.refId) || { loss: 0, gain: 0, net: 0 };
        curB.gain += surplusVal;
        curB.net = curB.gain - curB.loss;
        opnameBreakdownById.set(ev.refId, curB);
        opnameItemImpactByKey.set(`${ev.refId}:${ev.productId}`, {
          unitCost: refUnitCost,
          valueImpact: surplusVal,
        });

        stat.opnameNetQty = Number((stat.opnameNetQty + ev.qty).toFixed(4));
        stat.runningQty = Number((stat.runningQty + ev.qty).toFixed(4));
        movements.push({
          id: `mov-${++moveIdx}`,
          date: ev.date,
          type: 'OPNAME_PLUS',
          reference: ev.refNumber,
          party: 'Stok Opname (Lebih)',
          pic: ev.pic,
          qtyChange: ev.qty,
          unitCost: refUnitCost,
          valueChange: surplusVal,
          balanceQtyAfter: stat.runningQty,
        });
      }
    }
  }

  const inventoryByProduct = new Map<string, ProductInventorySummary>();
  const inventoryList: ProductInventorySummary[] = [];
  let totalFifoInventoryValue = 0;

  for (const product of db.products) {
    const stat = statsByProduct.get(product.id)!;
    const allLayers = layersByProduct.get(product.id)!;
    const remainingLayers = allLayers.filter((l) => l.remainingQty > 0);
    const positiveVal = remainingLayers.reduce((s, l) => s + l.remainingValue, 0);
    const fifoValue = positiveVal - stat.negativeCostBalance;
    const currentQty = stat.runningQty;

    let status: ProductInventorySummary['status'] = 'AMAN';
    if (currentQty < 0) status = 'MINUS';
    else if (currentQty === 0) status = 'HABIS';
    else if (currentQty <= product.minStock) status = 'MENIPIS';

    const avgUnitCost =
      currentQty > 0 ? fifoValue / currentQty : product.referenceBuyPrice;

    const summary: ProductInventorySummary = {
      product,
      totalInQty: stat.totalInQty,
      totalOutQty: stat.totalOutQty,
      opnameNetQty: stat.opnameNetQty,
      currentQty,
      fifoValue,
      avgUnitCost,
      status,
      layers: remainingLayers,
      movements: movementsByProduct.get(product.id)!,
    };

    inventoryByProduct.set(product.id, summary);
    inventoryList.push(summary);
    totalFifoInventoryValue += fifoValue;
  }

  return {
    inventoryByProduct,
    inventoryList,
    totalFifoInventoryValue,
    orderCogsById,
    totalFifoCogs,
    totalOpnameShrinkageNet,
    totalOpnameLoss,
    totalOpnameGain,
    opnameValueImpactById,
    opnameBreakdownById,
    opnameItemImpactByKey,
  };
}

export function computeOrderSummaries(
  db: DatabaseState,
  fifo?: FifoCalculationResult
): OrderPaymentSummary[] {
  const fifoResult = fifo || computeFifoInventory(db);

  const paymentsByOrder = new Map<string, typeof db.payments>();
  for (const p of db.payments) {
    const list = paymentsByOrder.get(p.orderId) || [];
    list.push(p);
    paymentsByOrder.set(p.orderId, list);
  }

  return db.orders
    .map((order) => {
      const orderPayments = (paymentsByOrder.get(order.id) || []).sort((a, b) =>
        a.paymentDate.localeCompare(b.paymentDate)
      );
      const paidAmount = orderPayments.reduce((sum, p) => sum + p.amount, 0);
      const remainingAmount = Math.max(0, order.totalAmount - paidAmount);
      let status: OrderPaymentSummary['status'] = 'BELUM_BAYAR';
      if (paidAmount >= order.totalAmount && order.totalAmount > 0) {
        status = 'LUNAS';
      } else if (paidAmount > 0) {
        status = 'SEBAGIAN';
      }
      const fifoCogs = fifoResult.orderCogsById.get(order.id) || 0;
      return {
        order,
        paidAmount,
        remainingAmount,
        status,
        payments: orderPayments,
        fifoCogs,
        grossProfit: order.totalAmount - fifoCogs,
      };
    })
    .sort((a, b) => b.order.orderDate.localeCompare(a.order.orderDate));
}

export function computePurchaseSummaries(db: DatabaseState): PurchasePaymentSummary[] {
  const payByPurchase = new Map<string, typeof db.supplierPayments>();
  for (const sp of db.supplierPayments || []) {
    const list = payByPurchase.get(sp.purchaseId) || [];
    list.push(sp);
    payByPurchase.set(sp.purchaseId, list);
  }

  return db.purchases
    .map((purchase) => {
      const payments = (payByPurchase.get(purchase.id) || []).sort((a, b) =>
        a.paymentDate.localeCompare(b.paymentDate)
      );
      const paidAmount = payments.reduce((s, p) => s + p.amount, 0);
      const remainingDebt = Math.max(0, purchase.totalAmount - paidAmount);
      let status: PurchasePaymentSummary['status'] = 'BELUM_BAYAR';
      if (paidAmount >= purchase.totalAmount && purchase.totalAmount > 0) {
        status = 'LUNAS';
      } else if (paidAmount > 0) {
        status = 'SEBAGIAN';
      }
      return {
        purchase,
        paidAmount,
        remainingDebt,
        status,
        payments,
      };
    })
    .sort((a, b) => b.purchase.purchaseDate.localeCompare(a.purchase.purchaseDate));
}

function getOpeningBalancesTotal(
  db: DatabaseState,
  endDate: string,
  exclusiveEnd = false
): number {
  const inRange = (d: string) => (exclusiveEnd ? d < endDate : d <= endDate);
  const methodsWithOpening = (db.paymentMethods || []).filter(
    (m) => m.type !== 'credit' && typeof m.openingBalance === 'number'
  );
  if (methodsWithOpening.length > 0) {
    return methodsWithOpening.reduce((sum, m) => {
      const date = m.openingBalanceDate || db.profile.initialCapitalDate || startOfMonthISO();
      return inRange(date) ? sum + (m.openingBalance || 0) : sum;
    }, 0);
  }
  return inRange(db.profile.initialCapitalDate) ? db.profile.initialCapital : 0;
}

function computeCashDeltaUpTo(
  db: DatabaseState,
  endDate: string,
  exclusiveEnd = false
): number {
  const inRange = (d: string) => (exclusiveEnd ? d < endDate : d <= endDate);

  let cash = getOpeningBalancesTotal(db, endDate, exclusiveEnd);

  for (const pay of db.payments) {
    if (inRange(pay.paymentDate)) {
      cash += pay.amount;
    }
  }

  for (const sp of db.supplierPayments || []) {
    if (inRange(sp.paymentDate)) {
      cash -= sp.amount;
    }
  }

  for (const exp of db.expenses) {
    if (inRange(exp.expenseDate)) {
      cash += exp.direction === 'in' ? exp.amount : -exp.amount;
    }
  }

  return cash;
}

export function computeCashFlow(
  db: DatabaseState,
  fromDate: string,
  toDate: string
): CashFlowReport {
  const openingCash = computeCashDeltaUpTo(db, fromDate, true);
  const inPeriod = (d: string) => d >= fromDate && d <= toDate;

  let operatingInCustomerPayments = 0;
  let operatingOutSupplierPayments = 0;
  const opExpMap = new Map<string, number>();
  let investingOutFixedAssets = 0;
  let financingInCapital = 0;
  let financingOutPrive = 0;

  const methodsWithOpening = (db.paymentMethods || []).filter(
    (m) => m.type !== 'credit' && typeof m.openingBalance === 'number'
  );
  if (methodsWithOpening.length > 0) {
    for (const m of methodsWithOpening) {
      const d = m.openingBalanceDate || db.profile.initialCapitalDate || startOfMonthISO();
      if (inPeriod(d)) {
        financingInCapital += m.openingBalance || 0;
      }
    }
  } else if (inPeriod(db.profile.initialCapitalDate)) {
    financingInCapital += db.profile.initialCapital;
  }

  for (const pay of db.payments) {
    if (inPeriod(pay.paymentDate)) {
      operatingInCustomerPayments += pay.amount;
    }
  }

  for (const sp of db.supplierPayments || []) {
    if (inPeriod(sp.paymentDate)) {
      operatingOutSupplierPayments += sp.amount;
    }
  }

  for (const exp of db.expenses) {
    if (!inPeriod(exp.expenseDate)) continue;
    if (exp.group === 'operasional') {
      opExpMap.set(exp.category, (opExpMap.get(exp.category) || 0) + exp.amount);
    } else if (exp.group === 'investasi') {
      investingOutFixedAssets += exp.amount;
    } else if (exp.group === 'pendanaan') {
      if (exp.direction === 'in') {
        financingInCapital += exp.amount;
      } else {
        financingOutPrive += exp.amount;
      }
    }
  }

  const operatingOutExpensesByCategory = Array.from(opExpMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const operatingOutExpensesTotal = operatingOutExpensesByCategory.reduce(
    (s, x) => s + x.amount,
    0
  );

  const netOperatingCash =
    operatingInCustomerPayments - operatingOutSupplierPayments - operatingOutExpensesTotal;
  const netInvestingCash = -investingOutFixedAssets;
  const netFinancingCash = financingInCapital - financingOutPrive;
  const netCashChange = netOperatingCash + netInvestingCash + netFinancingCash;
  const closingCash = openingCash + netCashChange;

  const defaultMethodName =
    db.paymentMethods.find((pm) => pm.type !== 'credit')?.name || 'Tanpa Metode';
  const methodMap = new Map<string, number>();
  const addMethod = (m: string, delta: number) => {
    const key = m || defaultMethodName;
    methodMap.set(key, (methodMap.get(key) || 0) + delta);
  };

  if (methodsWithOpening.length > 0) {
    for (const m of db.paymentMethods) {
      if (m.type === 'credit') continue;
      const d = m.openingBalanceDate || db.profile.initialCapitalDate || startOfMonthISO();
      addMethod(m.name, d <= toDate ? m.openingBalance || 0 : 0);
    }
  } else if (db.profile.initialCapitalDate <= toDate && db.profile.initialCapital !== 0) {
    addMethod('Modal Awal (Kas & Bank Utama)', db.profile.initialCapital);
  }
  for (const pay of db.payments) {
    if (pay.paymentDate <= toDate) addMethod(pay.paymentMethod, pay.amount);
  }
  for (const sp of db.supplierPayments || []) {
    if (sp.paymentDate <= toDate) addMethod(sp.paymentMethod, -sp.amount);
  }
  for (const exp of db.expenses) {
    if (exp.expenseDate <= toDate) {
      addMethod(exp.paymentMethod, exp.direction === 'in' ? exp.amount : -exp.amount);
    }
  }

  const cashByMethod = Array.from(methodMap.entries()).map(([method, balance]) => ({
    method,
    balance,
  }));

  return {
    fromDate,
    toDate,
    openingCash,
    operatingInCustomerPayments,
    operatingOutSupplierPayments,
    operatingOutExpensesByCategory,
    operatingOutExpensesTotal,
    netOperatingCash,
    investingOutFixedAssets,
    netInvestingCash,
    financingInCapital,
    financingOutPrive,
    netFinancingCash,
    netCashChange,
    closingCash,
    cashByMethod,
  };
}

export interface OrderStockShortage {
  productId: string;
  productName: string;
  unit: string;
  available: number;
  requested: number;
  shortfall: number;
}

export function validateOrderStockAvailability(
  db: DatabaseState,
  candidate: {
    id?: string;
    items?: Array<{
      productId: string;
      productName: string;
      unit: string;
      qty: number;
      fulfillmentStatus?: string;
    }>;
  }
): { ok: true } | { ok: false; message: string; shortages: OrderStockShortage[] } {
  const items = candidate.items || [];
  const requestedByProduct = new Map<
    string,
    { productName: string; unit: string; requested: number }
  >();

  for (const item of items) {
    if (!item.productId) continue;
    if (item.fulfillmentStatus === 'CANCELED') continue;
    const qty = Number(item.qty) || 0;
    if (qty <= 0) continue;
    const prev = requestedByProduct.get(item.productId);
    if (prev) {
      prev.requested = Number((prev.requested + qty).toFixed(4));
    } else {
      requestedByProduct.set(item.productId, {
        productName: item.productName || 'Barang',
        unit: item.unit || '',
        requested: Number(qty.toFixed(4)),
      });
    }
  }

  if (requestedByProduct.size === 0) return { ok: true };

  const scopedDb: DatabaseState = candidate.id
    ? { ...db, orders: db.orders.filter((o) => o.id !== candidate.id) }
    : db;
  const fifo = computeFifoInventory(scopedDb);

  const shortages: OrderStockShortage[] = [];
  for (const [productId, req] of requestedByProduct) {
    const inv = fifo.inventoryByProduct.get(productId);
    const available = Math.max(0, Number((inv?.currentQty || 0).toFixed(4)));
    if (available <= 0 || req.requested > available + 1e-6) {
      const prod = db.products.find((p) => p.id === productId);
      const unit = req.unit || prod?.unit || '';
      const productName = req.productName || prod?.name || 'Barang';
      shortages.push({
        productId,
        productName,
        unit,
        available,
        requested: req.requested,
        shortfall: Number((req.requested - available).toFixed(4)),
      });
    }
  }

  if (shortages.length === 0) return { ok: true };

  const details = shortages.slice(0, 3).map((s) =>
    s.available <= 0
      ? `${s.productName} (stok 0 ${s.unit})`
      : `${s.productName} (stok ${formatNumber(s.available)} ${s.unit}, butuh ${formatNumber(s.requested)} ${s.unit})`
  );
  const moreNote = shortages.length > 3 ? ` dan ${shortages.length - 3} barang lainnya` : '';

  return {
    ok: false,
    shortages,
    message: `Stok sistem tidak mencukupi / kosong: ${details.join(', ')}${moreNote}. Silakan input stok atau belanja stok terlebih dahulu.`,
  };
}

export function computeBalanceSheet(
  db: DatabaseState,
  asOfDate: string
): BalanceSheetReport {
  const fifo = computeFifoInventory(db, asOfDate);

  const cashAndBank = computeCashDeltaUpTo(db, asOfDate, false);

  const revenue = db.orders
    .filter((o) => o.orderDate <= asOfDate)
    .reduce((s, o) => s + o.totalAmount, 0);
  const totalCustomerPaid = db.payments
    .filter((p) => p.paymentDate <= asOfDate)
    .reduce((s, p) => s + p.amount, 0);
  const accountsReceivable = revenue - totalCustomerPaid;

  const inventoryFifoValue = fifo.totalFifoInventoryValue;

  const fixedAssets = db.expenses
    .filter((e) => e.expenseDate <= asOfDate && e.group === 'investasi')
    .reduce((s, e) => s + e.amount, 0);

  const totalCurrentAssets = cashAndBank + accountsReceivable + inventoryFifoValue;
  const totalAssets = totalCurrentAssets + fixedAssets;

  const totalPurchasesVal = db.purchases
    .filter((p) => p.purchaseDate <= asOfDate)
    .reduce((s, p) => s + p.totalAmount, 0);
  const totalSupplierPaid = (db.supplierPayments || [])
    .filter((sp) => sp.paymentDate <= asOfDate)
    .reduce((s, sp) => s + sp.amount, 0);
  const accountsPayable = totalPurchasesVal - totalSupplierPaid;
  const totalLiabilities = accountsPayable;

  const additionalCapital = db.expenses
    .filter(
      (e) =>
        e.expenseDate <= asOfDate &&
        e.group === 'pendanaan' &&
        e.direction === 'in'
    )
    .reduce((s, e) => s + e.amount, 0);
  const paidInCapital =
    getOpeningBalancesTotal(db, asOfDate, false) + additionalCapital;

  const prive = db.expenses
    .filter(
      (e) =>
        e.expenseDate <= asOfDate &&
        e.group === 'pendanaan' &&
        e.direction === 'out'
    )
    .reduce((s, e) => s + e.amount, 0);

  const operatingExpenses = db.expenses
    .filter((e) => e.expenseDate <= asOfDate && e.group === 'operasional')
    .reduce((s, e) => s + e.amount, 0);

  const fifoCogs = fifo.totalFifoCogs;
  const grossProfit = revenue - fifoCogs;
  const opnameShrinkageNet = fifo.totalOpnameShrinkageNet;
  const currentEarnings = grossProfit - operatingExpenses - opnameShrinkageNet;

  const totalEquity = paidInCapital - prive + currentEarnings;
  const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;
  const isBalanced = Math.abs(totalAssets - totalLiabilitiesAndEquity) < 1;

  return {
    asOfDate,
    cashAndBank,
    accountsReceivable,
    inventoryFifoValue,
    totalCurrentAssets,
    fixedAssets,
    totalAssets,
    accountsPayable,
    totalLiabilities,
    paidInCapital,
    prive,
    currentEarnings,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced,
    incomeStatement: {
      revenue,
      fifoCogs,
      grossProfit,
      operatingExpenses,
      opnameShrinkageNet,
      netProfit: currentEarnings,
    },
  };
}
