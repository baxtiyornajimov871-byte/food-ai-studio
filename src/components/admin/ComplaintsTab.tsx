import { useMemo, useState } from 'react';
import { Copy, Download, ExternalLink, MessageSquareWarning, Star } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { updateComplaintStatus } from '../../lib/foodService';
import {
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_STATUS_LABELS,
  formatTimestampDateTime,
  type ComplaintStatus,
  type CustomerComplaint,
  type Restaurant,
  type RestaurantTable,
} from '../../types/food';

interface ComplaintsTabProps {
  restaurant: Restaurant;
  actorName: string;
  complaints: CustomerComplaint[];
  tables: RestaurantTable[];
  originBase: string;
  onCopyLink: (url: string) => void;
  onDownloadQrSvg: (elementId: string, filename: string) => void;
  onNotice: (msg: string) => void;
}

export function ComplaintsTab({
  restaurant,
  actorName,
  complaints,
  tables,
  originBase,
  onCopyLink,
  onDownloadQrSvg,
  onNotice,
}: ComplaintsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [selectedTableNum, setSelectedTableNum] = useState<string>('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const qrUrl = selectedTableNum
    ? `${originBase}/#/complaint/${encodeURIComponent(restaurant.staffCode)}/${encodeURIComponent(selectedTableNum)}`
    : `${originBase}/#/complaint/${encodeURIComponent(restaurant.staffCode)}`;

  const filteredComplaints = useMemo(() => {
    if (statusFilter === 'all') return complaints;
    return complaints.filter((c) => c.status === statusFilter);
  }, [complaints, statusFilter]);

  const counts = useMemo(() => {
    return {
      new: complaints.filter((c) => c.status === 'new').length,
      in_review: complaints.filter((c) => c.status === 'in_review').length,
      resolved: complaints.filter((c) => c.status === 'resolved').length,
    };
  }, [complaints]);

  const handleStatusUpdate = async (c: CustomerComplaint, nextStatus: ComplaintStatus) => {
    setBusyId(c.id);
    try {
      const note =
        noteDrafts[c.id] !== undefined ? noteDrafts[c.id] : c.adminNote || '';
      await updateComplaintStatus(restaurant.id, c.id, {
        status: nextStatus,
        adminNote: note,
        resolvedBy: actorName,
      });
      onNotice(`Murojaat holati yangilandi: ${COMPLAINT_STATUS_LABELS[nextStatus]}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dedicated Complaints QR Code Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-8 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Mijozlar shikoyati va takliflari uchun maxsus QR-kod
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Ushbu QR-kodni kassaga, chiqish eshigiga yoki har bir stolga joylashtiring. Mijozlar
              skanerlab bevosita fikr va shikoyat qoldirishlari mumkin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                QR-kod turi
              </label>
              <select
                value={selectedTableNum}
                onChange={(e) => setSelectedTableNum(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white min-w-[200px]"
              >
                <option value="">Umumiy restoran shikoyat QR-kodi</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.number}>
                    {t.name} ({t.number}-stol uchun)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-700">Shikoyat formasi havolasi</p>
              <p className="text-xs font-mono-num text-slate-500 truncate">{qrUrl}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onCopyLink(qrUrl)}
                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                title="Nusxalash"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <a
                href={qrUrl.replace(originBase, '')}
                className="p-2 rounded-lg border border-slate-200 bg-white text-[#254432] hover:bg-slate-100"
                title="Ochish"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        <div className="md:col-span-4 flex flex-col items-center p-4 rounded-xl bg-slate-50 border border-slate-200">
          <QRCodeSVG id="qr-complaint-code" value={qrUrl} size={156} includeMargin />
          <p className="text-xs font-semibold text-slate-700 mt-2 text-center">
            {selectedTableNum ? `${selectedTableNum}-stol shikoyat QR` : 'Shikoyatlar QR-kodi'}
          </p>
          <button
            type="button"
            onClick={() =>
              onDownloadQrSvg(
                'qr-complaint-code',
                `shikoyat-qr-${restaurant.staffCode}${selectedTableNum ? `-stol-${selectedTableNum}` : ''}.svg`,
              )
            }
            className="mt-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> SVG yuklab olish
          </button>
        </div>
      </section>

      {/* Complaints List */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Kelib tushgan murojaatlar ({complaints.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Yangi: {counts.new} · Ko‘rib chiqilmoqda: {counts.in_review} · Hal qilindi:{' '}
              {counts.resolved}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Barchasi'],
                ['new', 'Yangi'],
                ['in_review', 'Ko‘rib chiqilmoqda'],
                ['resolved', 'Hal qilindi'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  statusFilter === k
                    ? 'bg-[#254432] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {filteredComplaints.length === 0 ? (
          <div className="py-14 text-center border border-dashed border-slate-200 rounded-xl text-slate-500 space-y-2">
            <MessageSquareWarning className="w-8 h-8 mx-auto opacity-50" />
            <p className="text-sm font-semibold text-slate-700">Murojaatlar topilmadi</p>
            <p className="text-xs">
              Mijozlar QR-kod orqali murojaat yuborishi bilan shu yerda ko‘rinadi.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredComplaints.map((c) => {
              const draftNote =
                noteDrafts[c.id] !== undefined ? noteDrafts[c.id] : c.adminNote || '';
              return (
                <article
                  key={c.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900">
                          {COMPLAINT_CATEGORY_LABELS[c.category]}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="inline-flex items-center gap-0.5 font-mono-num font-semibold text-amber-700">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          {c.rating}/5
                        </span>
                        {c.tableNumber && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-700">{c.tableNumber}-stol</span>
                          </>
                        )}
                        {c.orderNumber && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono-num text-slate-700">{c.orderNumber}</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {c.customerName || 'Anonim mijoz'}
                        {c.customerPhone ? ` · ${c.customerPhone}` : ''} ·{' '}
                        <span className="font-mono-num">{formatTimestampDateTime(c.createdAt)}</span>
                      </p>
                    </div>

                    <span
                      className={`text-xs font-bold whitespace-nowrap ${
                        c.status === 'resolved'
                          ? 'text-emerald-700'
                          : c.status === 'in_review'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {COMPLAINT_STATUS_LABELS[c.status]}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 bg-white border border-slate-200 rounded-lg p-3 leading-relaxed">
                    {c.message}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={draftNote}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Admin izohi / ko‘rilgan chora..."
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleStatusUpdate(c, 'in_review')}
                      className="h-9 px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 whitespace-nowrap"
                    >
                      Ko‘rib chiqilmoqda
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleStatusUpdate(c, 'resolved')}
                      className="h-9 px-3 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] whitespace-nowrap"
                    >
                      Hal qilindi
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
