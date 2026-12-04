import { useState } from 'react';
import { CheckCircle2, Clock, Flame } from 'lucide-react';
import { advanceOrderItemStage } from '../../lib/foodService';
import { SlaTimerBadge } from '../SlaTimerBadge';
import {
  formatTimestampTime,
  ORDER_SOURCE_LABELS,
  toTimestampMillis,
  type MenuCategory,
  type Order,
  type OrderItem,
  type Restaurant,
  type Station,
} from '../../types/food';

interface StationKdsViewProps {
  restaurant: Restaurant;
  station: Station;
  categories: MenuCategory[];
  orders: Order[];
}

export function countCompletedItemsToday(orders: Order[], nowMs = Date.now()): number {
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  const startOfTodayMs = start.getTime();
  return orders.reduce((sum, o) => {
    if (o.status === 'cancelled') return sum;
    const fallbackOrderMs =
      o.readyAtMs || toTimestampMillis(o.updatedAt) || toTimestampMillis(o.createdAt);
    return (
      sum +
      o.items.filter((i) => {
        if (!i.done) return false;
        const doneMs = i.completedAt || fallbackOrderMs;
        return doneMs >= startOfTodayMs;
      }).length
    );
  }, 0);
}

interface KdsTask {
  order: Order;
  item: OrderItem;
  itemIndex: number;
  mode: 'work' | 'hold';
  locked: boolean;
}

export function StationKdsView({
  restaurant,
  station,
  categories,
  orders,
}: StationKdsViewProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stationKey = `station:${station.id}`;
  const tasks: KdsTask[] = [];

  orders.forEach((order) => {
    if (order.status === 'cancelled' || order.status === 'completed') return;
    order.items.forEach((item, idx) => {
      if (item.done) return;
      const stages = item.stages || [];
      const current = item.stageIndex || 0;
      const activeStage = stages[current];

      if (activeStage === stationKey) {
        const prior = stages.findIndex(
          (x, i) =>
            i < current &&
            x === stationKey &&
            stages.findIndex((y, j) => j > i && y === stationKey) === current,
        );
        if (prior >= 0) {
          tasks.push({ order, item, itemIndex: idx, mode: 'hold', locked: false });
          return;
        }
        const ret = stages.findIndex((x, i) => i > current && x === stationKey);
        if (ret > current) {
          tasks.push({ order, item, itemIndex: idx, mode: 'hold', locked: true });
          return;
        }
        tasks.push({ order, item, itemIndex: idx, mode: 'work', locked: false });
        return;
      }

      for (let i = 0; i < current; i++) {
        if (stages[i] !== stationKey) continue;
        const ret = stages.findIndex((x, j) => j > i && x === stationKey);
        if (ret > i && current <= ret) {
          tasks.push({
            order,
            item,
            itemIndex: idx,
            mode: 'hold',
            locked: current < ret,
          });
          return;
        }
      }
    });
  });

  const completedTodayCount = countCompletedItemsToday(orders);

  const handleAction = async (task: KdsTask) => {
    const key = `${task.order.id}:${task.itemIndex}`;
    setBusyKey(key);
    setErrorMsg(null);
    try {
      await advanceOrderItemStage({
        restaurant,
        order: task.order,
        itemIndex: task.itemIndex,
        stationId: station.id,
        mode: task.mode === 'hold' ? 'release' : 'work',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Holatni yangilab bo‘lmadi.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{station.name} — ish navbati</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Faqat shu bo‘limga yo‘naltirilgan mahsulotlar real vaqtda ko‘rsatiladi.
          </p>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <div>
            <span className="text-slate-500">Navbatda:</span>{' '}
            <strong className="font-mono-num text-slate-900">{tasks.length}</strong>
          </div>
          <div>
            <span className="text-slate-500">Tayyorlangan:</span>{' '}
            <strong className="font-mono-num text-emerald-700">{completedTodayCount}</strong>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {errorMsg}
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl py-20 text-center text-slate-500">
          <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-600 opacity-80" />
          <p className="text-base font-semibold text-slate-700">Hozircha navbatda taom yo‘q</p>
          <p className="text-xs text-slate-500 mt-1">
            Yangi buyurtmalar kassaga yoki menyuga tushishi bilan shu yerda paydo bo‘ladi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tasks.map((t) => {
            const cat = categories.find((c) => c.id === t.item.categoryId);
            const held = t.mode === 'hold';
            const readyToRelease = held && !t.locked;
            const started = Boolean(t.item.started);
            const key = `${t.order.id}:${t.itemIndex}`;

            const statusLabel = t.locked
              ? 'Oraliq ishlar bajarilmoqda'
              : readyToRelease
                ? 'Qayta qabul qilish mumkin'
                : started
                  ? 'Tayyorlanmoqda'
                  : 'Navbatda';

            return (
              <article
                key={key}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-num text-lg font-extrabold text-slate-900">
                          {t.order.orderNumber}
                        </span>
                        <span className="text-xs text-slate-500">
                          {ORDER_SOURCE_LABELS[t.order.source]}
                          {t.order.tableNumber ? ` · ${t.order.tableNumber}-stol` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {formatTimestampTime(t.order.createdAt)} · {cat?.name || 'Menyu'}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <SlaTimerBadge
                        startedAtMs={t.item.prepStartedAt || toTimestampMillis(t.order.createdAt)}
                        prepMinutes={t.item.prepMinutes || t.order.prepMinutes || 10}
                        completedAtMs={t.item.completedAt}
                        slaStatus={t.item.slaStatus}
                        compact
                      />
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap ${
                          readyToRelease
                            ? 'text-emerald-700'
                            : started
                              ? 'text-amber-700'
                              : t.locked
                                ? 'text-slate-500'
                                : 'text-sky-700'
                        }`}
                      >
                        {started ? <Flame className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        {statusLabel}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <h3 className="text-lg font-bold text-slate-900">
                      <span className="font-mono-num mr-1.5 text-[#254432]">{t.item.qty}×</span>
                      {t.item.name}
                    </h3>
                    {t.item.modifiers.length > 0 && (
                      <p className="text-xs text-slate-600 mt-1">
                        Qo‘shimcha: {t.item.modifiers.map((m) => m.name).join(', ')}
                      </p>
                    )}
                    {t.item.note && (
                      <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Taom izohi: {t.item.note}
                      </p>
                    )}
                    {t.order.note && (
                      <p className="mt-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                        Buyurtma izohi: {t.order.note}
                      </p>
                    )}
                    {held && (
                      <p className="mt-2 text-xs text-slate-500">
                        {t.locked
                          ? 'Oraliq bosqich yakunlanishini kuting.'
                          : 'Oraliq ish yakunlandi — keyingi bosqichga chiqarish mumkin.'}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={t.locked || busyKey === key}
                  onClick={() => handleAction(t)}
                  className={`w-full h-11 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
                    t.locked
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : started || readyToRelease
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'bg-[#254432] text-white hover:bg-[#1B3325]'
                  }`}
                >
                  {held
                    ? t.locked
                      ? 'Kutilmoqda...'
                      : 'Keyingi bosqichga chiqarish'
                    : started
                      ? 'Tayyor — keyingi bosqichga'
                      : 'Ishni boshlash'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
