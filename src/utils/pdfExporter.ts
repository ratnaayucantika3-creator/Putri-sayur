import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StoreProfile } from '../../shared/types';
import { formatDateLongID, todayISO } from '../../shared/formatters';

async function loadImageAsPngDataUrl(url: string): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    const size = 160;
    const scale = Math.min(size / img.width, size / img.height);
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface PdfReportConfig {
  title: string;
  subtitle: string;
  filename: string;
  profile: StoreProfile;
  filters: { label: string; value: string }[];
  summaryCards?: { label: string; value: string }[];
  rows: Record<string, string | number>[];
}

/**
 * Generator Laporan PDF Eksekutif (jsPDF + autoTable)
 * Lengkap dengan Logo Toko, Kop Perusahaan, Metadata Filter, Kartu Ringkasan,
 * Tabel Zebra Terformat, Baris Total, dan Footer Halaman + Copyright daysheet.id.
 */
export async function exportReportToPDF(config: PdfReportConfig): Promise<void> {
  const { title, subtitle, filename, profile, filters, summaryCards, rows } = config;
  if (rows.length === 0) return;

  const columns = Object.keys(rows[0]);
  const orientation = columns.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  let y = 14;

  // Header Accent Band (Warm Editorial Dark Ink)
  doc.setFillColor(24, 23, 21);
  doc.rect(0, 0, pageW, 30, 'F');

  // Store Logo (if available)
  const logoSrc = profile.logoUrl || '/store-logo-default.svg';
  const logoPng = await loadImageAsPngDataUrl(logoSrc);
  let textStartX = marginX;
  if (logoPng) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(marginX, 6, 18, 18, 2.5, 2.5, 'F');
    doc.addImage(logoPng, 'PNG', marginX + 1.2, 7.2, 15.6, 15.6);
    textStartX = marginX + 22;
  }

  // Store Info inside header band
  doc.setTextColor(245, 242, 236);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(profile.storeName.toUpperCase(), textStartX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(195, 190, 180);
  doc.text(`${profile.address}  •  Telp: ${profile.phone}`, textStartX, 18.5);
  doc.text(`Dicetak pada: ${formatDateLongID(todayISO())}`, textStartX, 23.5);

  // Right side Report Badge
  doc.setTextColor(163, 217, 177);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('LAPORAN RESMI', pageW - marginX, 12.5, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('segarledger.', pageW - marginX, 18.5, { align: 'right' });

  y = 38;

  // Report Title & Subtitle
  doc.setTextColor(24, 23, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, marginX, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(108, 102, 94);
  doc.text(subtitle, marginX, y);
  y += 5;

  // Filter Pills Strip
  if (filters.length > 0) {
    doc.setFillColor(245, 242, 236);
    doc.setDrawColor(226, 220, 210);
    doc.roundedRect(marginX, y, pageW - marginX * 2, 9, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(24, 23, 21);
    const filterText = filters.map((f) => `${f.label}: ${f.value}`).join('    |    ');
    doc.text(filterText, marginX + 3.5, y + 5.7);
    y += 13;
  }

  // Optional Summary Cards
  if (summaryCards && summaryCards.length > 0) {
    const gap = 3;
    const cardW = (pageW - marginX * 2 - gap * (summaryCards.length - 1)) / summaryCards.length;
    summaryCards.forEach((card, i) => {
      const cx = marginX + i * (cardW + gap);
      doc.setFillColor(252, 251, 249);
      doc.setDrawColor(216, 210, 200);
      doc.roundedRect(cx, y, cardW, 14, 2, 2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(108, 102, 94);
      doc.text(card.label.toUpperCase(), cx + 3.5, y + 5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(24, 23, 21);
      doc.text(card.value, cx + 3.5, y + 10.8);
    });
    y += 18;
  }

  // Detect numeric columns for clean right-alignment
  const numericColIdx = new Set<number>();
  columns.forEach((col, idx) => {
    const sample = rows.find((r) => typeof r[col] === 'number');
    if (sample) numericColIdx.add(idx);
  });

  const head = [columns.map((c) => c.replace(/_/g, ' '))];
  const body = rows.map((r) =>
    columns.map((c) => {
      const val = r[c];
      if (typeof val === 'number') {
        return Math.round(val).toLocaleString('id-ID');
      }
      return String(val ?? '-');
    })
  );

  const columnStyles: Record<number, { halign: 'left' | 'right' | 'center' }> = {};
  numericColIdx.forEach((idx) => {
    columnStyles[idx] = { halign: 'right' };
  });

  autoTable(doc, {
    startY: y,
    head,
    body,
    theme: 'grid',
    margin: { left: marginX, right: marginX, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: columns.length > 9 ? 7 : 8,
      cellPadding: { top: 2.4, right: 2.5, bottom: 2.4, left: 2.5 },
      lineColor: [226, 220, 210],
      lineWidth: 0.2,
      textColor: [24, 23, 21],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [24, 23, 21],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: columns.length > 9 ? 7 : 7.8,
    },
    alternateRowStyles: {
      fillColor: [250, 248, 244],
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (hookData.section === 'body') {
        const rawRow = hookData.row.raw;
        const firstCell = Array.isArray(rawRow) ? String(rawRow[0] || '') : '';
        if (
          firstCell.startsWith('TOTAL') ||
          firstCell.startsWith('Saldo Akhir') ||
          firstCell.startsWith('Subtotal')
        ) {
          hookData.cell.styles.fillColor = [236, 231, 222];
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.textColor = [24, 23, 21];
        }
      }
    },
    didDrawPage: () => {
      const pageNum = doc.getNumberOfPages();
      doc.setDrawColor(226, 220, 210);
      doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
      doc.setFontSize(7.5);
      doc.setTextColor(120, 114, 106);
      doc.text(
        `${profile.storeName}  •  Copyright by daysheet.id`,
        marginX,
        pageH - 7.5
      );
      doc.text(`Halaman ${pageNum}`, pageW - marginX, pageH - 7.5, { align: 'right' });
    },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
