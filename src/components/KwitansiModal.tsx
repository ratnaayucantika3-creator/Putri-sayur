import React from 'react';
import { Printer } from 'lucide-react';
import { Modal } from './ui';
import type { OrderPaymentSummary, PaymentRecord, StoreProfile } from '../../shared/types';
import {
  formatDateLongID,
  formatRupiah,
  generateInvoiceNumber,
  terbilangRupiah,
} from '../../shared/formatters';

export function KwitansiModal({
  open,
  onClose,
  payment,
  orderSummary,
  profile,
}: {
  open: boolean;
  onClose: () => void;
  payment: PaymentRecord | null;
  orderSummary?: OrderPaymentSummary | null;
  profile: StoreProfile;
}) {
  if (!payment) return null;
  const storeLogo = profile.logoUrl || '/store-logo-default.svg';
  const invoiceNo = orderSummary
    ? orderSummary.order.invoiceNumber ||
      generateInvoiceNumber(
        orderSummary.order.customerName,
        orderSummary.order.invoiceSeq || 1,
        orderSummary.order.orderDate
      )
    : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Kwitansi — ${payment.receiptNumber}`}
      subtitle={`Bukti Tanda Terima Hitam-Putih • ${payment.noPr}`}
      size="lg"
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
      {/* Dokumen Kwitansi 100% Hitam-Putih — Bingkai Ganda Rounded Elegan */}
      <div
        id="printable-document"
        className="bg-white border-2 border-black rounded-3xl p-2 text-black"
      >
        <div className="border border-black rounded-[20px] p-6 sm:p-8 space-y-5">
          {/* Header Kwitansi */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-4 border-b-2 border-black">
            <div className="flex items-start gap-3.5">
              <img
                src={storeLogo}
                alt={profile.storeName}
                className="w-12 h-12 rounded-2xl object-contain grayscale contrast-125 border border-black/25 p-1 shrink-0"
              />
              <div>
                <h2 className="text-lg font-extrabold uppercase tracking-tight text-black leading-tight">
                  {profile.storeName}
                </h2>
                <p className="text-[11px] text-neutral-700 mt-0.5 max-w-sm leading-snug">
                  {profile.address}
                </p>
                <p className="text-[11px] text-neutral-700">Telp: {profile.phone}</p>
              </div>
            </div>
            <div className="sm:text-right shrink-0">
              <div className="inline-block bg-black text-white rounded-full px-5 py-1 text-xs font-black tracking-[0.2em] uppercase">
                KWITANSI
              </div>
              <p className="font-mono text-xs font-bold text-black mt-2">
                No: {payment.receiptNumber}
              </p>
              <p className="text-[11px] text-neutral-700">
                Tanggal: {formatDateLongID(payment.paymentDate)}
              </p>
            </div>
          </div>

          {/* Baris Resmi Kwitansi */}
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 border-b border-neutral-300 pb-2.5">
              <span className="sm:col-span-4 font-semibold uppercase tracking-wider text-neutral-600">
                Telah Terima Dari
              </span>
              <span className="sm:col-span-8 font-bold text-sm text-black">
                {payment.customerName}
                {orderSummary ? ` — Dept. ${orderSummary.order.department}` : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 border-b border-neutral-300 pb-3 items-center">
              <span className="sm:col-span-4 font-semibold uppercase tracking-wider text-neutral-600">
                Uang Sejumlah
              </span>
              <div className="sm:col-span-8 border border-black rounded-2xl bg-neutral-100 px-4 py-2 font-bold italic text-black text-xs">
                # {terbilangRupiah(payment.amount)} #
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 border-b border-neutral-300 pb-2.5">
              <span className="sm:col-span-4 font-semibold uppercase tracking-wider text-neutral-600">
                Untuk Pembayaran
              </span>
              <div className="sm:col-span-8 text-black">
                <p className="font-bold">
                  Tagihan Sayur & Buah — No. PR:{' '}
                  <span className="font-mono">{payment.noPr}</span>
                  {invoiceNo ? (
                    <>
                      {' '}
                      • Inv: <span className="font-mono">{invoiceNo}</span>
                    </>
                  ) : null}
                </p>
                <p className="text-[11px] text-neutral-700 mt-0.5">
                  No. PO: <span className="font-mono">{payment.noPo}</span>
                  {payment.notes ? ` • ${payment.notes}` : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 border-b border-neutral-300 pb-2.5">
              <span className="sm:col-span-4 font-semibold uppercase tracking-wider text-neutral-600">
                Metode Pembayaran
              </span>
              <span className="sm:col-span-8 font-bold text-black">
                {payment.paymentMethod}
                {payment.referenceNo ? ` (Ref: ${payment.referenceNo})` : ''}
              </span>
            </div>
          </div>

          {/* Box Nominal & Ringkasan Sisa (Rounded) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
            <div className="border-2 border-black rounded-2xl bg-neutral-100 px-6 py-3.5 min-w-[230px]">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-600">
                Jumlah Diterima
              </p>
              <p className="text-2xl font-mono font-black tabular-nums text-black mt-0.5">
                {formatRupiah(payment.amount)}
              </p>
            </div>

            {orderSummary && (
              <div className="border border-black rounded-2xl px-4 py-3 text-[11px] space-y-1 min-w-[240px]">
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-700">Total Tagihan PR</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatRupiah(orderSummary.order.totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-700">Total Sudah Dibayar</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatRupiah(orderSummary.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between gap-4 pt-1.5 border-t border-black font-extrabold">
                  <span>SISA TAGIHAN</span>
                  <span className="font-mono tabular-nums">
                    {orderSummary.remainingAmount === 0
                      ? 'Rp 0 (LUNAS)'
                      : formatRupiah(orderSummary.remainingAmount)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Tanda Tangan */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 pt-6 text-xs">
            <div className="text-[11px] text-neutral-700 space-y-0.5">
              <p>
                PIC Input: <strong className="text-black">{payment.pic}</strong>
              </p>
              <p className="italic">Kwitansi ini sah sebagai bukti tanda terima pembayaran resmi.</p>
            </div>
            <div className="text-center min-w-[190px] sm:ml-auto">
              <p className="text-neutral-700">{formatDateLongID(payment.paymentDate)}</p>
              <p className="text-neutral-700">Yang Menerima,</p>
              <div className="h-14" />
              <p className="font-bold text-black border-t border-black pt-1">
                {payment.pic || profile.signerName}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
