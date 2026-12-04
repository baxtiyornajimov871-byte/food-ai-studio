import { useState } from 'react';
import { CheckCircle2, PackageCheck } from 'lucide-react';
import { advanceOrderItemStage, updateOrderStatusAndPayment } from '../../lib/foodService';
import { SlaTimerBadge } from '../SlaTimerBadge';
import {
  formatTimestampTime,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  toTimestampMillis,
  type Order,
  type Restaurant,
  type StaffMember,
  type Station,
} from '../../types/food';

interface RazdashaViewProps {
  restaurant: Restaurant;
  razdashaStation: Station;
  stations: Station[];
  orders: Order[];
  activeStaff: StaffMember;
}

export function RazdashaView({
  restaurant,
  razdashaStation,
  stations,
  orders,
  activeStaff,
}: RazdashaViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeOrders = orders.filter(
    (o) => !['completed', 'cancelled', 'served'].includes(o.status),
  );

  const stationName = (stageKey?: string) => {
    if (!stageKey) return 'Bo‘lim';
    const sid = stageKey.startsWith('station:') ? stageKey.slice(8) : stageKey;
    return stations.find((s) => s.id === sid)?.name || 'Bo‘lim';
  };

  const handleConfirmRazdashaItem = async (order: Order, itemIndex: number) => {
    setBusyId(`${order.id}:${itemIndex}`);
    try {
      await advanceOrderItemStage({
        restaurant,
        order,
        itemIndex,
        stationId: razdashaStation.id,
        mode: 'work',
      });
      // Advance directly to done if it only needed starting
      const current = order.items[itemIndex];
      if (current && !current.started) {
        await advanceOrderItemStage({
          restaurant,
          order: {
            ...order,
            items: order.items.map((x, idx) => (idx === itemIndex ? { ...x, started: true } : x)),
          },
          itemIndex,
          stationId: razdashaStation.id,
          mode: 'work',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleServeOrder = async (order: Order) => {
    setBusyId(order.id);
    try {
      await updateOrderStatusAndPayment({
        restaurant,
        order,
        status: 'served',
        recordedBy: activeStaff.name,
        actorRole: activeStaff.role,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Razdasha — tayyor buyurtmalarni yig‘ish</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Oshxona va bar tayyorlagan barcha mahsulotlarni jamlash va mijozga/ofitsiantga topshirish.
          </p>
        </div>
        <span className="font-mono-num text-sm font-bold text-[#254432]">
          Faol buyurtmalar: {activeOrders.length}
        </span>
      </div>

      {activeOrders.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl py-16 text-center text-slate-500">
          <PackageCheck className="w-8 h-8 mx-auto mb-2 text-emerald-600 opacity-80" />
          <p className="text-base font-semibold text-slate-700">Topshirish uchun faol buyurtmalar yo‘q</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeOrders.map((order) => {
            const razdashaKey = `station:${razdashaStation.id}`;
            const readyCount = order.items.filter((i) => i.done).length;
            const allItemsDone = order.items.length > 0 && readyCount === order.items.length;

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-num text-lg font-extrabold text-slate-900">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {ORDER_SOURCE_LABELS[order.source]}
                          {order.tableNumber ? ` · ${order.tableNumber}-stol` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatTimestampTime(order.createdAt)} · {order.customerName}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <SlaTimerBadge
                        startedAtMs={order.prepStartedAt || toTimestampMillis(order.createdAt)}
                        prepMinutes={order.prepMinutes || 10}
                        completedAtMs={order.readyAtMs}
                        slaStatus={order.slaStatus}
                        compact
                      />
                      <span
                        className={`text-xs font-bold whitespace-nowrap ${
                          allItemsDone ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {allItemsDone ? 'To‘liq tayyor' : ORDER_STATUS_LABELS[order.status]} ({readyCount}/
                        {order.items.length})
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {order.items.map((item, idx) => {
                      const atRazdasha =
                        !item.done && item.stages[item.stageIndex] === razdashaKey;
                      const currentStageName = item.done
                        ? 'Tayyor'
                        : stationName(item.stages[item.stageIndex]);

                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-sm py-1.5 border-b border-slate-50 last:border-0"
                        >
                          <span className="font-medium text-slate-800">
                            <span className="font-mono-num font-bold mr-1">{item.qty}×</span>
                            {item.name}
                          </span>
                          {atRazdasha ? (
                            <button
                              type="button"
                              disabled={busyId === `${order.id}:${idx}`}
                              onClick={() => handleConfirmRazdashaItem(order, idx)}
                              className="px-2.5 py-1 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] whitespace-nowrap"
                            >
                              Yig‘ildi
                            </button>
                          ) : item.done && item.completedAt ? (
                            <SlaTimerBadge
                              startedAtMs={item.prepStartedAt || toTimestampMillis(order.createdAt)}
                              prepMinutes={item.prepMinutes || order.prepMinutes || 10}
                              completedAtMs={item.completedAt}
                              slaStatus={item.slaStatus}
                              compact
                            />
                          ) : (
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${
                                item.done ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {currentStageName}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!allItemsDone || busyId === order.id}
                  onClick={() => handleServeOrder(order)}
                  className={`w-full h-11 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    allItemsDone
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {allItemsDone ? 'Mijozga topshirildi' : 'Barcha qismlar tayyor bo‘lishini kuting'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
