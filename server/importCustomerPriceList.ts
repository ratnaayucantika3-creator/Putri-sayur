import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeProductName, type CustomerProductPrice, type Product } from '../shared/types';
import { loadDatabase, saveDatabase } from './db';
import { checkSupabaseHealth, getSupabaseAdmin } from './supabase';
import { invalidateSupabaseCache, toStableUuid } from './supabaseDb';
import { saveOverlayCustomerPrices } from './v3Overlay';

function normalizeUnit(raw: string): string {
  const u = raw.trim().toUpperCase();
  const map: Record<string, string> = {
    KG: 'Kg',
    PCS: 'Pcs',
    PACK: 'Pack',
    IKAT: 'Ikat',
    BUTIR: 'Butir',
    BKS: 'Bungkus',
    BUNGKUS: 'Bungkus',
    LITER: 'Liter',
    SISIR: 'Sisir',
    BUAH: 'Buah',
    PAPAN: 'Papan',
    KALENG: 'Kaleng',
    BOX: 'Box',
    KRAT: 'Krat',
    KARUNG: 'Karung',
    GRAM: 'Gram',
  };
  return map[u] || (u ? u[0] + u.slice(1).toLowerCase() : '');
}

function normalizeCategory(raw: string): string {
  const c = raw.trim().toUpperCase();
  if (c === 'SAYUR') return 'Sayur';
  if (c === 'BUAH') return 'Buah';
  return raw.trim();
}

function parsePrice(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

interface ParsedRow {
  productName: string;
  category: string;
  unit: string;
  sellPrice: number;
  customerName: string;
}

function parseTsvFile(filePath: string): ParsedRow[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const rows: ParsedRow[] = [];
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    if (cols.length < 5) continue;
    const productName = normalizeProductName(cols[0]);
    const category = normalizeCategory(cols[1]);
    const unit = normalizeUnit(cols[2]);
    const sellPrice = parsePrice(cols[3]);
    const customerName = cols[4].trim().replace(/\s+/g, ' ').toUpperCase();
    if (!productName || !customerName) continue;
    rows.push({ productName, category, unit, sellPrice, customerName });
  }
  return rows;
}

async function main() {
  const tsvPath = path.resolve(process.cwd(), 'supabase', 'customer_pricelist.tsv');
  if (!fs.existsSync(tsvPath)) {
    throw new Error(`File TSV tidak ditemukan: ${tsvPath}`);
  }

  const parsed = parseTsvFile(tsvPath);
  const uniqueCustomers = Array.from(new Set(parsed.map((r) => r.customerName)));
  const uniqueUnits = Array.from(new Set(parsed.map((r) => r.unit)));

  const customerPriceMap = new Map<string, ParsedRow>();
  for (const r of parsed) {
    const key = `${r.customerName}||${r.productName}`;
    const prev = customerPriceMap.get(key);
    if (!prev || r.sellPrice > 0) {
      customerPriceMap.set(key, r);
    }
  }
  const dedupedPrices = Array.from(customerPriceMap.values());

  const uniqueProductMap = new Map<string, { name: string; category: string; unit: string; price: number }>();
  for (const r of dedupedPrices) {
    const existing = uniqueProductMap.get(r.productName);
    if (!existing) {
      uniqueProductMap.set(r.productName, {
        name: r.productName,
        category: r.category,
        unit: r.unit,
        price: r.sellPrice,
      });
    } else if (existing.price === 0 && r.sellPrice > 0) {
      existing.price = r.sellPrice;
    }
  }

  console.log(
    `[Import] Parsed ${parsed.length} baris -> ${uniqueCustomers.length} customer, ${uniqueProductMap.size} produk unik, ${dedupedPrices.length} harga khusus customer.`
  );

  const health = await checkSupabaseHealth();
  const sb = health.dbReady ? getSupabaseAdmin() : null;

  const productIdByNormName = new Map<string, string>();
  const customerIdByName = new Map<string, string>();

  if (sb) {
    const existingUnitsRes = await sb.from('units').select('id, name');
    const existingUnitNames = new Set(
      (existingUnitsRes.data || []).map((u) => String(u.name).trim().toLowerCase())
    );
    const missingUnits = uniqueUnits.filter((u) => !existingUnitNames.has(u.toLowerCase()));
    if (missingUnits.length > 0) {
      const { error } = await sb.from('units').upsert(
        missingUnits.map((name) => ({
          id: toStableUuid('units', name),
          name,
          description: `Satuan ${name}`,
        })),
        { onConflict: 'name' }
      );
      if (error) console.warn('[Import] Units warn:', error.message);
    }

    const { data: savedCusts, error: custErr } = await sb
      .from('customers')
      .upsert(
        uniqueCustomers.map((name) => ({
          id: toStableUuid('customers', name),
          name,
          address: '',
          default_department: 'Kitchen / Dapur Utama',
          departments: ['Kitchen / Dapur Utama'],
        })),
        { onConflict: 'name' }
      )
      .select('id, name');
    if (custErr) throw new Error(`Upsert customers gagal: ${custErr.message}`);
    for (const c of savedCusts || []) {
      customerIdByName.set(String(c.name).toUpperCase(), String(c.id));
    }

    const { data: existingProds, error: prodReadErr } = await sb.from('products').select('id, code, name');
    if (prodReadErr) throw new Error(`Read products gagal: ${prodReadErr.message}`);
    const existingCodes = new Set<string>();
    for (const p of existingProds || []) {
      productIdByNormName.set(normalizeProductName(String(p.name)), String(p.id));
      existingCodes.add(String(p.code));
    }

    let nextSyr = 1;
    let nextBh = 1;
    let nextLn = 1;
    const allocCode = (cat: string): string => {
      const prefix = cat === 'Sayur' ? 'SYR' : cat === 'Buah' ? 'BH' : 'LN';
      while (true) {
        const n = cat === 'Sayur' ? nextSyr++ : cat === 'Buah' ? nextBh++ : nextLn++;
        const code = `${prefix}-${String(n).padStart(3, '0')}`;
        if (!existingCodes.has(code)) {
          existingCodes.add(code);
          return code;
        }
      }
    };

    const newProductsToInsert: Array<Record<string, unknown>> = [];
    for (const prod of uniqueProductMap.values()) {
      if (!productIdByNormName.has(prod.name)) {
        const pid = toStableUuid('products', prod.name);
        productIdByNormName.set(prod.name, pid);
        newProductsToInsert.push({
          id: pid,
          code: allocCode(prod.category),
          name: prod.name,
          category: prod.category,
          unit: prod.unit,
          catalog_price: prod.price,
          reference_buy_price: 0,
          min_stock: 0,
        });
      }
    }

    if (newProductsToInsert.length > 0) {
      for (let i = 0; i < newProductsToInsert.length; i += 100) {
        const chunk = newProductsToInsert.slice(i, i + 100);
        const { error: insErr } = await sb.from('products').insert(chunk);
        if (insErr) throw new Error(`Insert products batch ${i} gagal: ${insErr.message}`);
      }
      console.log(`[Import] Supabase products ditambahkan: ${newProductsToInsert.length} barang baru.`);
    } else {
      console.log('[Import] Semua produk sudah terdaftar di Supabase products.');
    }

    const priceObjects: CustomerProductPrice[] = dedupedPrices.map((r) => ({
      id: toStableUuid('customer_prices', `${r.customerName}||${r.productName}`),
      customerName: r.customerName,
      productId: productIdByNormName.get(r.productName) || '',
      productName: r.productName,
      category: r.category,
      unit: r.unit,
      sellPrice: r.sellPrice,
    }));

    saveOverlayCustomerPrices(priceObjects);

    let supabaseTableSynced = true;
    for (let i = 0; i < priceObjects.length; i += 100) {
      const chunk = priceObjects.slice(i, i + 100).map((p) => ({
        id: p.id,
        customer_id: customerIdByName.get(p.customerName) || null,
        customer_name: p.customerName,
        product_id: p.productId || null,
        product_name: p.productName,
        category: p.category,
        unit: p.unit,
        sell_price: p.sellPrice,
      }));
      const { error: cpErr } = await sb
        .from('customer_product_prices')
        .upsert(chunk, { onConflict: 'customer_name,product_name' });
      if (cpErr) {
        supabaseTableSynced = false;
        console.warn(
          '[Import] Tabel customer_product_prices belum ada di Supabase (fallback overlay aktif — jalankan supabase/upgrade_v3.sql lalu jalankan npm run db:import-pricelist lagi):',
          cpErr.message
        );
        break;
      }
    }
    if (supabaseTableSynced) {
      console.log(`[Import] Supabase customer_product_prices tersinkron: ${priceObjects.length} baris.`);
    }
    invalidateSupabaseCache();
  }

  const localDb = loadDatabase();
  for (const unitName of uniqueUnits) {
    if (!localDb.units.some((u) => u.name.toLowerCase() === unitName.toLowerCase())) {
      localDb.units.push({
        id: toStableUuid('units', unitName),
        name: unitName,
        description: `Satuan ${unitName}`,
      });
    }
  }
  for (const custName of uniqueCustomers) {
    if (!localDb.customers.some((c) => c.name.toUpperCase() === custName)) {
      localDb.customers.push({
        id: toStableUuid('customers', custName),
        name: custName,
        address: '',
        defaultDepartment: 'Kitchen / Dapur Utama',
        departments: ['Kitchen / Dapur Utama'],
      });
    }
  }
  const localProdByName = new Map<string, Product>();
  for (const p of localDb.products) {
    localProdByName.set(normalizeProductName(p.name), p);
  }
  let codeCounter = localDb.products.length + 1;
  for (const prod of uniqueProductMap.values()) {
    if (!localProdByName.has(prod.name)) {
      const created: Product = {
        id: productIdByNormName.get(prod.name) || toStableUuid('products', prod.name),
        code: `${prod.category === 'Sayur' ? 'SYR' : prod.category === 'Buah' ? 'BH' : 'LN'}-${String(codeCounter++).padStart(3, '0')}`,
        name: prod.name,
        category: prod.category,
        unit: prod.unit,
        catalogPrice: prod.price,
        referenceBuyPrice: 0,
        minStock: 0,
      };
      localDb.products.push(created);
      localProdByName.set(prod.name, created);
    }
  }
  const finalPrices: CustomerProductPrice[] = dedupedPrices.map((r) => ({
    id: toStableUuid('customer_prices', `${r.customerName}||${r.productName}`),
    customerName: r.customerName,
    productId: productIdByNormName.get(r.productName) || localProdByName.get(r.productName)?.id || '',
    productName: r.productName,
    category: r.category,
    unit: r.unit,
    sellPrice: r.sellPrice,
  }));
  localDb.customerPrices = finalPrices;
  saveDatabase(localDb);
  saveOverlayCustomerPrices(finalPrices);
  console.log(`[Import] Selesai! Lokal & overlay tersimpan (${finalPrices.length} harga customer).`);
}

main().catch((err) => {
  console.error('[Import] ERROR:', err);
  process.exit(1);
});
