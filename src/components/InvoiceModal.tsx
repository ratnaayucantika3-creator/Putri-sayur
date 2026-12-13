import React from 'react';
import { Printer } from 'lucide-react';
import { Modal } from './ui';
import type { OrderPaymentSummary, StoreProfile } from '../../shared/types';
import {
  formatDateLongID,
  formatNumber,
  formatRupiah,
  generateInvoiceNumber,
  terbilangRupiah,
} from '../../shared/formatters';

export function InvoiceModal({
  open,
  onClose,
  summary,
  profile,
  customerAddress,
}: {
  open: boolean;
  onClose: () => void;
  summary: OrderPaymentSummary | null;
  profile: StoreProfile;
  customerAddress?: string;
}) {
  if (!summary) return null;
  const { order, paidAmount, remainingAmount, status } = summary;
  const invoiceNo =
    order.invoiceNumber ||
    generateInvoiceNumber(order.customerName, order.invoiceSeq || 1, order.orderDate);
  const resolvedAddress = order.customerAddress || customerAddress || '';
  const storeLogo = profile.logoUrl || '/store-logo-default.svg';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invoice — ${invoiceNo}`}
      subtitle={`Faktur Tagihan Hitam-Putih • ${order.customerName}`}
      size="xl"
      footer={
        <>
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] hover:bg-[#ECE7DE] cursor-pointer"
          >
            Tutup
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-xl bg-black text-white hover:bg-neutral-800 transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak / Simpan PDF
          </button>
        </>
      }
    >
      {/* Dokumen Invoice 100% Hitam Putih dengan sudut rounded halus & elegan */}
      <div
        id="printable-document"
        className="bg-white border-2 border-black rounded-3xl p-8 sm:p-10 text-black space-y-6"
      >
        {/* Kop Perusahaan & Judul INVOICE */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-5 pb-5 border-b-[3px] border-double border-black">
          <div className="flex items-start gap-4">
            <img
              src={storeLogo}
              alt={profile.storeName}
              className="w-14 h-14 rounded-2xl object-contain grayscale contrast-125 border border-black/25 p-1.5 shrink-0"
            />
            <div>
              <h2 className="text-xl font-extrabold uppercase tracking-tight text-black leading-tight">
                {profile.storeName}
              </h2>
              <p className="text-[11px] font-semibold text-neutral-700 mt-0.5">{profile.tagline}</p>
              <p className="text-[11px] text-neutral-700 mt-1.5 max-w-md leading-snug">
                {profile.address}
              </p>
              <p className="text-[11px] text-neutral-700">
                Telp: {profile.phone} • Email: {profile.email}
              </p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-3xl font-black tracking-[0.22em] text-black leading-none">
              INVOICE
            </p>
            <p className="font-mono text-xs font-bold text-black mt-2 bg-neutral-100 border border-black/30 rounded-full px-3 py-1 inline-block">
              {invoiceNo}
            </p>
            <div className="mt-2">
              <span className="inline-block border-2 border-black rounded-full px-4 py-0.5 text-[10px] font-black tracking-widest uppercase">
                {status === 'LUNAS'
                  ? 'LUNAS'
                  : status === 'SEBAGIAN'
                    ? 'DIBAYAR SEBAGIAN'
                    : 'BELUM LUNAS'}
              </span>
            </div>
          </div>
        </div>

        {/* Grid Informasi Customer & Dokumen (Rounded Soft Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 text-xs">
          <div className="sm:col-span-7 border border-black/80 rounded-2xl p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-600">
              Ditagihkan Kepada (Customer)
            </p>
            <p className="text-sm font-extrabold text-black pt-0.5">{order.customerName}</p>
            <p className="text-neutral-800">
              Departemen: <strong className="text-black">{order.department}</strong>
            </p>
            {resolvedAddress && (
              <p className="text-neutral-700 leading-snug">Alamat: {resolvedAddress}</p>
            )}
            {order.notes && (
              <p className="text-neutral-600 pt-1.5 border-t border-neutral-200 mt-1.5 italic">
                Catatan: {order.notes}
              </p>
            )}
          </div>

          <div className="sm:col-span-5 border border-black/80 rounded-2xl p-4 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-600 pb-1 border-b border-neutral-300">
              Referensi Dokumen
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-600">No. Invoice</span>
              <span className="font-mono font-bold text-black">{invoiceNo}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-600">No. PR</span>
              <span className="font-mono font-bold text-black">{order.noPr}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-600">No. PO</span>
              <span className="font-mono font-bold text-black">{order.noPo}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-600">Tanggal Pesan</span>
              <span className="font-semibold text-black">{formatDateLongID(order.orderDate)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-600">PIC Input</span>
              <span className="font-semibold text-black">{order.pic}</span>
            </div>
          </div>
        </div>

        {/* Tabel Rincian Barang — Rounded Frame */}
        <div className="overflow-hidden border border-black rounded-2xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-black text-white uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3 text-center w-10 border-r border-neutral-700">No</th>
                <th className="py-2.5 px-3 text-left border-r border-neutral-700">Nama Barang</th>
                <th className="py-2.5 px-3 text-center w-20 border-r border-neutral-700">Kategori</th>
                <th className="py-2.5 px-3 text-right w-20 border-r border-neutral-700">Qty</th>
                <th className="py-2.5 px-3 text-center w-20 border-r border-neutral-700">Satuan</th>
                <th className="py-2.5 px-3 text-right w-32 border-r border-neutral-700">
                  Harga Satuan
                </th>
                <th className="py-2.5 px-3 text-right w-36">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-300">
              {order.items.map((item, idx) => (
                <tr key={item.id} className={idx % 2 === 1 ? 'bg-neutral-50' : 'bg-white'}>
                  <td className="py-2 px-3 text-center font-mono text-neutral-700 border-r border-neutral-200">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-3 font-semibold text-black border-r border-neutral-200">
                    {item.productName}
                  </td>
                  <td className="py-2 px-3 text-center uppercase text-[10px] font-bold text-neutral-700 border-r border-neutral-200">
                    {item.category}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-black border-r border-neutral-200">
                    {formatNumber(item.qty)}
                  </td>
                  <td className="py-2 px-3 text-center text-neutral-800 font-medium border-r border-neutral-200">
                    {item.unit}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-800 border-r border-neutral-200">
                    {formatRupiah(item.catalogPrice)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-black">
                    {formatRupiah(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Terbilang Box — Rounded Pill Frame */}
        <div className="border border-black rounded-2xl bg-neutral-100 px-5 py-3 flex flex-wrap items-baseline gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-black">
            Terbilang:
          </span>
          <span className="text-xs font-bold italic text-black">
            # {terbilangRupiah(order.totalAmount)} #
          </span>
        </div>

        {/* Rekening & Ringkasan Total */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 pt-1 items-start">
          <div className="sm:col-span-7 border border-dashed border-black rounded-2xl p-4 text-[11px] space-y-1">
            <p className="font-extrabold uppercase tracking-wider text-black">
              Instruksi Pembayaran
            </p>
            <p className="text-neutral-800 leading-relaxed">{profile.bankInfo}</p>
            <p className="text-neutral-600 pt-1">
              Cantumkan nomor invoice <strong className="font-mono text-black">{invoiceNo}</strong>{' '}
              atau PR <strong className="font-mono text-black">{order.noPr}</strong> pada berita
              transfer.
            </p>
          </div>

          <div className="sm:col-span-5 space-y-1.5 text-xs">
            <div className="flex justify-between py-1.5 px-2 border-b border-neutral-300">
              <span className="font-semibold text-neutral-700">Total Tagihan</span>
              <span className="font-mono font-extrabold text-black tabular-nums text-sm">
                {formatRupiah(order.totalAmount)}
              </span>
            </div>
            <div className="flex justify-between py-1 px-2 border-b border-neutral-300">
              <span className="text-neutral-700">Sudah Dibayar</span>
              <span className="font-mono font-semibold text-black tabular-nums">
                {formatRupiah(paidAmount)}
              </span>
            </div>
            <div className="flex justify-between items-center py-2.5 px-4 bg-black text-white rounded-2xl">
              <span className="font-extrabold uppercase tracking-wider text-[11px]">
                Sisa Tagihan
              </span>
              <span className="font-mono font-black tabular-nums text-sm">
                {formatRupiah(remainingAmount)}
              </span>
            </div>
          </div>
        </div>

        {/* Blok Tanda Tangan */}
        <div className="grid grid-cols-2 gap-10 pt-8 text-xs text-center">
          <div>
            <p className="text-neutral-700">Diterima Oleh,</p>
            <div className="h-16" />
            <p className="font-bold text-black border-t border-black inline-block pt-1 px-10">
              {order.customerName}
            </p>
            <p className="text-[10px] text-neutral-600 mt-0.5">{order.department}</p>
          </div>
          <div>
            <p className="text-neutral-700">Hormat Kami, {profile.storeName}</p>
            <div className="h-16" />
            <p className="font-bold text-black border-t border-black inline-block pt-1 px-10">
              {profile.signerName}
            </p>
            <p className="text-[10px] text-neutral-600 mt-0.5">{profile.signerTitle}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
