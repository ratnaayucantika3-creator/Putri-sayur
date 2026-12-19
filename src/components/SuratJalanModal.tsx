import React from 'react';
import { Printer, Truck } from 'lucide-react';
import { Modal } from './ui';
import type { SalesOrder, StoreProfile } from '../../shared/types';
import {
  formatDateLongID,
  formatNumber,
  generateSuratJalanNumber,
  todayISO,
} from '../../shared/formatters';

export function SuratJalanModal({
  open,
  onClose,
  order,
  profile,
  customerAddress,
}: {
  open: boolean;
  onClose: () => void;
  order: SalesOrder | null;
  profile: StoreProfile;
  customerAddress?: string;
}) {
  if (!order) return null;

  const activeItems = order.items.filter((it) => it.fulfillmentStatus !== 'CANCELED');
  const deliveryDate = order.deliveryDate || todayISO();
  const sjNumber =
    order.suratJalanNumber ||
    generateSuratJalanNumber(order.customerName, order.invoiceSeq || 1, deliveryDate);
  const resolvedAddress = order.customerAddress || customerAddress || '-';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Surat Jalan — ${sjNumber}`}
      subtitle={`Pengiriman untuk ${order.customerName} (${order.noPr})`}
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Cetak Surat Jalan
          </button>
        </>
      }
    >
      <div
        id="printable-document"
        className="bg-white text-black p-6 sm:p-8 border border-black/20 rounded-xl space-y-6"
      >
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-4 border-b-2 border-black">
          <div className="flex items-start gap-3">
            {profile.logoUrl && (
              <img
                src={profile.logoUrl}
                alt={profile.storeName}
                className="w-14 h-14 object-contain border border-black/20 rounded p-1"
              />
            )}
            <div>
              <h2 className="text-xl font-extrabold uppercase tracking-tight">
                {profile.storeName || ''}
              </h2>
              {profile.tagline && <p className="text-xs text-black/75">{profile.tagline}</p>}
              {profile.address && <p className="text-xs text-black/75 mt-1">{profile.address}</p>}
              {(profile.phone || profile.email) && (
                <p className="text-xs text-black/75">
                  {[profile.phone, profile.email].filter(Boolean).join(' • ')}
                </p>
              )}
            </div>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 border-2 border-black font-extrabold text-sm tracking-wider uppercase">
              <Truck className="w-4 h-4" /> SURAT JALAN
            </div>
            <p className="font-mono text-sm font-bold mt-2">{sjNumber}</p>
            <p className="text-xs mt-0.5">
              Tanggal Kirim: <strong>{formatDateLongID(deliveryDate)}</strong>
            </p>
            {order.batchLabel && (
              <p className="text-xs font-semibold uppercase mt-0.5">{order.batchLabel}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="border border-black/25 rounded-lg p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-black/60">
              Dikirim Kepada (Customer)
            </p>
            <p className="text-sm font-bold">{order.customerName}</p>
            <p className="text-black/80">Departemen: {order.department}</p>
            <p className="text-black/80">Alamat: {resolvedAddress}</p>
          </div>
          <div className="border border-black/25 rounded-lg p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-black/60">
              Referensi Dokumen
            </p>
            <p>
              No. PO: <strong className="font-mono">{order.noPo}</strong>
            </p>
            <p>
              No. PR: <strong className="font-mono">{order.noPr}</strong>
            </p>
            <p>
              Tanggal Pesan: <strong>{formatDateLongID(order.orderDate)}</strong>
            </p>
            <p>
              PIC Penanggung Jawab: <strong>{order.pic}</strong>
            </p>
          </div>
        </div>

        <table className="w-full text-xs border-collapse border border-black">
          <thead>
            <tr className="bg-black/5">
              <th className="border border-black py-2 px-2.5 text-center w-10">No</th>
              <th className="border border-black py-2 px-3 text-left">Nama Barang</th>
              <th className="border border-black py-2 px-2.5 text-left">Kategori</th>
              <th className="border border-black py-2 px-2.5 text-right w-20">Qty</th>
              <th className="border border-black py-2 px-2.5 text-center w-20">Satuan</th>
              <th className="border border-black py-2 px-2.5 text-left">PIC Pembeli</th>
              <th className="border border-black py-2 px-2.5 text-left">Keterangan</th>
              <th className="border border-black py-2 px-2.5 text-center w-16">Cek Fisik</th>
            </tr>
          </thead>
          <tbody>
            {activeItems.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-black py-2 px-2.5 text-center">{idx + 1}</td>
                <td className="border border-black py-2 px-3 font-semibold">{item.productName}</td>
                <td className="border border-black py-2 px-2.5">{item.category}</td>
                <td className="border border-black py-2 px-2.5 text-right font-mono font-bold">
                  {formatNumber(item.qty)}
                </td>
                <td className="border border-black py-2 px-2.5 text-center">{item.unit}</td>
                <td className="border border-black py-2 px-2.5">{item.buyerPic || order.pic}</td>
                <td className="border border-black py-2 px-2.5">{item.shortfallNote || '-'}</td>
                <td className="border border-black py-2 px-2.5 text-center font-mono">[ &nbsp; ]</td>
              </tr>
            ))}
          </tbody>
        </table>

        {order.notes && (
          <div className="text-xs border border-black/25 rounded-lg p-3">
            <strong>Catatan Pengiriman:</strong> {order.notes}
          </div>
        )}

        <p className="text-[11px] italic text-black/75">
          Mohon periksa jumlah dan kualitas barang saat diterima. Barang yang telah diterima dengan
          baik sesuai Surat Jalan ini menjadi acuan penagihan invoice.
        </p>

        <div className="grid grid-cols-3 gap-6 pt-4 text-center text-xs">
          <div>
            <p className="font-semibold">Bagian Gudang / Pengirim</p>
            <div className="h-16" />
            <p className="border-t border-black pt-1 font-semibold">
              {profile.signerName || order.pic || '( .......................... )'}
            </p>
          </div>
          <div>
            <p className="font-semibold">Kurir / Supir</p>
            <div className="h-16" />
            <p className="border-t border-black pt-1">( .......................... )</p>
          </div>
          <div>
            <p className="font-semibold">Diterima Oleh (Customer)</p>
            <div className="h-16" />
            <p className="border-t border-black pt-1">( .......................... )</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
