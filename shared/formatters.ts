export function formatRupiah(value: number): string {
  const rounded = Math.round(value || 0);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  return `${sign}Rp ${abs.toLocaleString('id-ID')}`;
}

export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function formatDateID(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const y = parts[0];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (m < 0 || m > 11 || Number.isNaN(d)) return dateStr;
  return `${String(d).padStart(2, '0')} ${months[m]} ${y}`;
}

export function formatDateLongID(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const y = parts[0];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (m < 0 || m > 11 || Number.isNaN(d)) return dateStr;
  return `${d} ${months[m]} ${y}`;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfMonthISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function generateInvoiceNumber(
  customerName: string,
  sequenceNumber: number,
  orderDate: string
): string {
  const cleanedWords = (customerName || 'UMUM')
    .replace(/[.,/\\()-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(PT|CV|UD|PD|TB|FA)$/i.test(w));

  let initials = 'UM';
  if (cleanedWords.length === 1) {
    initials = cleanedWords[0].slice(0, 2).toUpperCase();
  } else if (cleanedWords.length >= 2) {
    initials = cleanedWords
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('');
  }

  const yyyymmdd = (orderDate || todayISO()).replace(/-/g, '').slice(0, 8);
  return `SYR/${initials}/${sequenceNumber}/${yyyymmdd}`;
}

export function generateSuratJalanNumber(
  customerName: string,
  sequenceNumber: number,
  deliveryDate: string
): string {
  const cleanedWords = (customerName || 'UMUM')
    .replace(/[.,/\\()-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(PT|CV|UD|PD|TB|FA)$/i.test(w));

  let initials = 'UM';
  if (cleanedWords.length === 1) {
    initials = cleanedWords[0].slice(0, 2).toUpperCase();
  } else if (cleanedWords.length >= 2) {
    initials = cleanedWords
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('');
  }

  const yyyymmdd = (deliveryDate || todayISO()).replace(/-/g, '').slice(0, 8);
  return `SJ/${initials}/${sequenceNumber}/${yyyymmdd}`;
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function terbilangCore(n: number): string {
  const satuan = [
    '', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima',
    'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas',
  ];
  if (n < 12) return satuan[n];
  if (n < 20) return `${terbilangCore(n - 10)} Belas`;
  if (n < 100) {
    const puluh = Math.floor(n / 10);
    const sisa = n % 10;
    return `${satuan[puluh]} Puluh${sisa ? ' ' + terbilangCore(sisa) : ''}`;
  }
  if (n < 200) return `Seratus${n - 100 ? ' ' + terbilangCore(n - 100) : ''}`;
  if (n < 1000) {
    const ratus = Math.floor(n / 100);
    const sisa = n % 100;
    return `${satuan[ratus]} Ratus${sisa ? ' ' + terbilangCore(sisa) : ''}`;
  }
  if (n < 2000) return `Seribu${n - 1000 ? ' ' + terbilangCore(n - 1000) : ''}`;
  if (n < 1000000) {
    const ribu = Math.floor(n / 1000);
    const sisa = n % 1000;
    return `${terbilangCore(ribu)} Ribu${sisa ? ' ' + terbilangCore(sisa) : ''}`;
  }
  if (n < 1000000000) {
    const juta = Math.floor(n / 1000000);
    const sisa = n % 1000000;
    return `${terbilangCore(juta)} Juta${sisa ? ' ' + terbilangCore(sisa) : ''}`;
  }
  if (n < 1000000000000) {
    const miliar = Math.floor(n / 1000000000);
    const sisa = n % 1000000000;
    return `${terbilangCore(miliar)} Miliar${sisa ? ' ' + terbilangCore(sisa) : ''}`;
  }
  return String(n);
}

export function terbilangRupiah(amount: number): string {
  const rounded = Math.round(Math.abs(amount || 0));
  if (rounded === 0) return 'Nol Rupiah';
  return `${terbilangCore(rounded).replace(/\s+/g, ' ').trim()} Rupiah`;
}
