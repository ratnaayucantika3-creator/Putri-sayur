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

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 30, 'F');

  const logoSrc = profile.logoUrl || '/store-logo-default.svg';
  const logoPng = await loadImageAsPngDataUrl(logoSrc);
  let textStartX = marginX;
  if (logoPng) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(marginX, 6, 18, 18, 2.5, 2.5, 'F');
    doc.addImage(logoPng, 'PNG', marginX + 1.2, 7.2, 15.6, 15.6);
    textStartX = marginX + 22;
  }

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(profile.storeName.toUpperCase(), textStartX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`${profile.address}  •  Telp: ${profile.phone}`, textStartX, 18.5);
  doc.text(`Dicetak pada: ${formatDateLongID(todayISO())}`, textStartX, 23.5);

  doc.setTextColor(52, 211, 153);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('LAPORAN RESMI', pageW - marginX, 12.5, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('segarledger.', pageW - marginX, 18.5, { align: 'right' });

  y = 38;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, marginX, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, marginX, y);
  y += 5;

  if (filters.length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, pageW - marginX * 2, 9, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const filterText = filters.map((f) => `${f.label}: ${f.value}`).join('    |    ');
    doc.text(filterText, marginX + 3.5, y + 5.7);
    y += 13;
  }

  if (summaryCards && summaryCards.length > 0) {
    const gap = 3;
    const cardW = (pageW - marginX * 2 - gap * (summaryCards.length - 1)) / summaryCards.length;
    summaryCards.forEach((card, i) => {
      const cx = marginX + i * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, 14, 2, 2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(card.label.toUpperCase(), cx + 3.5, y + 5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(card.value, cx + 3.5, y + 10.8);
    });
    y += 18;
  }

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
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: columns.length > 9 ? 7 : 7.8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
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
          hookData.cell.styles.fillColor = [236, 253, 245];
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.textColor = [4, 120, 87];
        }
      }
    },
    didDrawPage: () => {
      const pageNum = doc.getNumberOfPages();
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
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
