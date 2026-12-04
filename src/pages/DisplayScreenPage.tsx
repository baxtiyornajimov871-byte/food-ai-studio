import { useEffect, useState } from 'react';
import { Monitor, CheckCircle2, Clock } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import {
  getRestaurantByStaffCode,
  subscribePublicDisplayTickets,
} from '../lib/foodService';
import {
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  type OrderTicket,
  type Restaurant,
} from '../types/food';

export function DisplayScreenPage({ staffCode }: { staffCode: string }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [tickets, setTickets] = useState<OrderTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getRestaurantByStaffCode(staffCode)
      .then((res) => {
        if (!active) return;
        if (!res) setError('Restoran topilmadi.');
        else setRestaurant(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ekran yuklanmadi.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [staffCode]);

  useEffect(() => {
    if (!restaurant) return;
    return subscribePublicDisplayTickets(restaurant.id, setTickets);
  }, [restaurant?.id]);

  const preparingTickets = tickets.filter((t) =>
    ['new', 'accepted', 'preparing'].includes(t.status),
  );
  const readyTickets = tickets.filter((t) => t.status === 'ready');

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0F172A] text-slate-100 flex items-center justify-center">
        <p className="text-sm text-slate-400">Jonli ekran yuklanmoqda...</p>
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="min-h-screen bg-[#0F172A] text-slate-100 flex items-center justify-center p-6">
        <div className="bg-[#1E293B] border border-slate-700 rounded-2xl p-8 text-center max-w-md space-y-4">
          <p className="text-base font-semibold">{error || 'Restoran topilmadi.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="dark" fallbackHref="#/" />
            <a
              href="#/"
              className="inline-flex px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Bosh sahifa
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 p-5 md:p-8">
      <header className="max-w-7xl mx-auto pb-5 mb-6 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton
            theme="dark"
            fallbackHref={`#/order/${encodeURIComponent(restaurant.staffCode)}`}
          />
          <Monitor className="w-5 h-5 text-emerald-400 shrink-0" />
          <h1 className="text-lg md:text-2xl font-bold tracking-tight truncate">
            FOOD · {restaurant.name}
          </h1>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <a
            href={`#/order/${encodeURIComponent(restaurant.staffCode)}`}
            className="text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
          >
            Onlayn menyu
          </a>
          <span className="text-xs font-medium text-emerald-400 whitespace-nowrap">
            Mijozlar ekrani · Real vaqt
          </span>
        </div>
      </header>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#1E293B] border border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-amber-400" />
              <h2 className="text-2xl font-bold text-amber-300">Tayyorlanmoqda</h2>
            </div>
            <span className="font-mono-num text-sm text-slate-400">
              {preparingTickets.length} ta
            </span>
          </div>

          {preparingTickets.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-sm border border-dashed border-slate-700 rounded-xl">
              Hozir tayyorlanayotgan buyurtmalar yo‘q.
            </div>
          ) : (
            <div className="space-y-3">
              {preparingTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono-num text-2xl font-extrabold text-amber-300">
                        {t.orderNumber}
                      </span>
                      <span className="text-xs text-slate-400">
                        {ORDER_SOURCE_LABELS[t.source]}
                        {t.tableNumber ? ` · ${t.tableNumber}-stol` : ''}
                      </span>
                    </div>
                    <p className="text-sm text-slate-300 mt-1">
                      {t.itemSummaries.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </p>
                  </div>
                  <span className="text-xs font-mono-num font-semibold text-amber-300 whitespace-nowrap">
                    {ORDER_STATUS_LABELS[t.status]} ({t.readyCount}/{t.itemsCount})
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#1E293B] border border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <h2 className="text-2xl font-bold text-emerald-400">Tayyor</h2>
              <span className="text-xs text-emerald-300/80 font-medium hidden sm:inline">
                · Olib ketishingiz mumkin
              </span>
            </div>
            <span className="font-mono-num text-sm text-slate-400">
              {readyTickets.length} ta
            </span>
          </div>

          {readyTickets.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-sm border border-dashed border-slate-700 rounded-xl">
              Tayyor buyurtmalar hozircha yo‘q.
            </div>
          ) : (
            <div className="space-y-3">
              {readyTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-700/50 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono-num text-3xl font-extrabold text-emerald-300">
                        {t.orderNumber}
                      </span>
                      <span className="text-xs text-emerald-200/80">
                        {ORDER_SOURCE_LABELS[t.source]}
                        {t.tableNumber ? ` · ${t.tableNumber}-stol` : ''}
                      </span>
                    </div>
                    <p className="text-sm text-emerald-100 mt-1">
                      {t.itemSummaries.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-emerald-300 whitespace-nowrap">
                    Tayyor
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
