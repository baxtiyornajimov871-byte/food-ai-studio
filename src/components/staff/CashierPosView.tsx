import { useMemo, useState } from 'react';
import { Banknote, Check, CreditCard, Minus, Plus, Receipt, Trash2, X } from 'lucide-react';
import {
  makeId,
  submitUnifiedOrder,
  updateOrderStatusAndPayment,
  type CartDraftItem,
} from '../../lib/foodService';
import { SlaTimerBadge } from '../SlaTimerBadge';
import {
  formatTimestampTime,
  formatUzs,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  toTimestampMillis,
  type CategoryWorkflow,
  type MenuCategory,
  type Order,
  type OrderSource,
  type OrderStatus,
  type OrderType,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentStatus,
  type Product,
  type Restaurant,
  type RestaurantTable,
  type StaffMember,
  type Station,
} from '../../types/food';

interface CashierPosViewProps {
  restaurant: Restaurant;
  station: Station;
  stations: Station[];
  categories: MenuCategory[];
  products: Product[];
  workflows: CategoryWorkflow[];
  tables: RestaurantTable[];
  orders: Order[];
  payments: PaymentRecord[];
  activeStaff: StaffMember;
}

export function CashierPosView({
  restaurant,
  station,
  stations,
  categories,
  products,
  workflows,
  tables,
  orders,
  payments,
  activeStaff,
}: CashierPosViewProps) {
  const [tab, setTab] = useState<'queue' | 'pos' | 'payments'>('queue');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | OrderStatus>('active');
  const [sourceFilter, setSourceFilter] = useState<'all' | OrderSource>('all');

  // POS terminal state
  const [posCategoryId, setPosCategoryId] = useState<string>('all');
  const [posCart, setPosCart] = useState<CartDraftItem[]>([]);
  const [posOrderType, setPosOrderType] = useState<OrderType>('dine_in');
  const [posTableId, setPosTableId] = useState<string>('');
  const [posCustomerName, setPosCustomerName] = useState('Zal mijozi');
  const [posPayMethod, setPosPayMethod] = useState<PaymentMethod>('cash');
  const [posMarkPaid, setPosMarkPaid] = useState(true);
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [posNotice, setPosNotice] = useState<string | null>(null);
  const [posError, setPosError] = useState<string | null>(null);

  // Payment modal state
  const [payModalOrder, setPayModalOrder] = useState<Order | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payStatus, setPayStatus] = useState<PaymentStatus>('paid');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payModalError, setPayModalError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (sourceFilter !== 'all' && o.source !== sourceFilter) return false;
      if (statusFilter === 'active') {
        return !['completed', 'cancelled'].includes(o.status);
      }
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });
  }, [orders, statusFilter, sourceFilter]);

  const posProducts = useMemo(() => {
    return products.filter(
      (p) => p.active && (posCategoryId === 'all' || p.categoryId === posCategoryId),
    );
  }, [products, posCategoryId]);

  const configuredDeliveryFee =
    typeof restaurant.deliveryFee === 'number' && restaurant.deliveryFee >= 0
      ? restaurant.deliveryFee
      : 12000;

  const posTotal = useMemo(() => {
    const sub = posCart.reduce((s, item) => {
      const price =
        typeof item.product.discountPrice === 'number' && item.product.discountPrice > 0
          ? item.product.discountPrice
          : item.product.price;
      return s + price * item.qty;
    }, 0);
    return sub + (posOrderType === 'delivery' && posCart.length > 0 ? configuredDeliveryFee : 0);
  }, [posCart, posOrderType, configuredDeliveryFee]);

  const isProductOrderable = (p: Product) =>
    p.isOrderable !== undefined ? p.isOrderable : p.available;

  const liveProductMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const addToPosCart = (product: Product) => {
    const live = liveProductMap.get(product.id) || product;
    if (!isProductOrderable(live)) return;
    setPosError(null);
    setPosCart((prev) => {
      const idx = prev.findIndex((x) => x.product.id === live.id);
      const currentQty = idx >= 0 ? prev[idx].qty : 0;
      if (
        typeof live.maxProducibleCount === 'number' &&
        currentQty + 1 > live.maxProducibleCount
      ) {
        setPosError(
          `"${live.name}" uchun omborda ko‘pi bilan ${live.maxProducibleCount} dona zaxira qolgan.`,
        );
        return prev;
      }
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { product: live, qty: 1, modifiers: [] }];
    });
  };

  const updatePosQty = (idx: number, delta: number) => {
    setPosError(null);
    setPosCart((prev) => {
      const next = [...prev];
      if (!next[idx]) return prev;
      const live = liveProductMap.get(next[idx].product.id) || next[idx].product;
      const q = next[idx].qty + delta;
      if (delta > 0) {
        if (!isProductOrderable(live)) return prev;
        if (typeof live.maxProducibleCount === 'number' && q > live.maxProducibleCount) {
          setPosError(
            `"${live.name}" uchun omborda ko‘pi bilan ${live.maxProducibleCount} dona zaxira qolgan.`,
          );
          return prev;
        }
      }
      if (q <= 0) next.splice(idx, 1);
      else next[idx] = { ...next[idx], qty: q };
      return next;
    });
  };

  const handlePosSubmit = async () => {
    if (!posCart.length || posSubmitting) return;
    const blocked = posCart.find((item) => {
      const live = liveProductMap.get(item.product.id) || item.product;
      return !isProductOrderable(live);
    });
    if (blocked) {
      setPosError(
        `"${blocked.product.name}" omborda tugagan. Iltimos, savatdan olib tashlang.`,
      );
      return;
    }

    setPosSubmitting(true);
    setPosNotice(null);
    setPosError(null);
    try {
      const tbl = tables.find((t) => t.id === posTableId) || null;
      const res = await submitUnifiedOrder({
        restaurant,
        source: 'KASSA',
        orderType: posOrderType,
        table: tbl,
        customerName: posCustomerName.trim() || 'Kassa mijozi',
        paymentMethod: posPayMethod,
        markPaidImmediately: posMarkPaid,
        items: posCart,
        workflows,
        idempotencyKey: makeId('kassa'),
        staff: activeStaff,
        kassaStationId: station.id,
      });
      setPosCart([]);
      setPosNotice(`Buyurtma ${res.orderNumber} yaratildi va ish bo‘limlariga yuborildi.`);
    } catch (err) {
      setPosError(err instanceof Error ? err.message : 'Buyurtmani saqlashda xatolik.');
    } finally {
      setPosSubmitting(false);
    }
  };

  const handleQuickStatus = async (order: Order, nextStatus: OrderStatus) => {
    setBusyOrderId(order.id);
    setQueueError(null);
    try {
      await updateOrderStatusAndPayment({
        restaurant,
        order,
        status: nextStatus,
        recordedBy: activeStaff.name,
        actorRole: activeStaff.role,
      });
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Buyurtma holatini yangilab bo‘lmadi.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const openPaymentModal = (order: Order) => {
    setPayModalOrder(order);
    setPayMethod(order.paymentMethod || 'cash');
    setPayStatus('paid');
    setPayAmount(order.total);
    setPayModalError(null);
  };

  const submitPaymentUpdate = async () => {
    if (!payModalOrder) return;
    setBusyOrderId(payModalOrder.id);
    setPayModalError(null);
    try {
      await updateOrderStatusAndPayment({
        restaurant,
        order: payModalOrder,
        paymentMethod: payMethod,
        paymentStatus: payStatus,
        paidAmount: payAmount,
        status:
          payStatus === 'paid' && payModalOrder.status === 'served'
            ? 'completed'
            : payModalOrder.status,
        recordedBy: activeStaff.name,
        actorRole: activeStaff.role,
      });
      setPayModalOrder(null);
    } catch (err) {
      setPayModalError(err instanceof Error ? err.message : 'To‘lovni qayd etib bo‘lmadi.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const stationNameByKey = (stageKey: string) => {
    const sid = stageKey.startsWith('station:') ? stageKey.slice(8) : stageKey;
    return stations.find((s) => s.id === sid)?.name || 'Bo‘lim';
  };

  return (
    <div className="space-y-6">
      {/* Segmented Workspace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              tab === 'queue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Buyurtmalar oqimi ({orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length})
          </button>
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              tab === 'pos'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Yangi savdo (POS)
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              tab === 'payments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            To‘lovlar tarixi ({payments.length})
          </button>
        </div>

        <div className="text-sm text-slate-600 font-mono-num">
          Faol buyurtmalar:{' '}
          <strong className="text-slate-900">
            {orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length}
          </strong>
        </div>
      </div>

      {tab === 'queue' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['active', 'Faol'],
                  ['new', 'Yangi'],
                  ['preparing', 'Tayyorlanmoqda'],
                  ['ready', 'Tayyor'],
                  ['completed', 'Yakunlangan'],
                  ['all', 'Barchasi'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === k
                      ? 'bg-[#254432] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Manba:</span>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | OrderSource)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 bg-white"
              >
                <option value="all">Barcha manbalar</option>
                <option value="QR">QR-kod</option>
                <option value="ONLAYN">Onlayn menyu</option>
                <option value="OFITSIANT">Ofitsiant</option>
                <option value="KASSA">Kassa</option>
              </select>
            </div>
          </div>

          {queueError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {queueError}
            </div>
          )}

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl py-16 text-center text-slate-500 text-sm">
              Tanlangan filtr bo‘yicha buyurtmalar yo‘q.
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredOrders.map((order) => {
                const readyCount = order.items.filter((i) => i.done).length;
                const isClosed = order.status === 'completed' || order.status === 'cancelled';

                return (
                  <article
                    key={order.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono-num text-lg font-extrabold text-slate-900">
                              {order.orderNumber}
                            </span>
                            <span className="text-xs font-semibold text-[#254432]">
                              {ORDER_SOURCE_LABELS[order.source]}
                            </span>
                            {order.tableNumber && (
                              <span className="text-xs font-semibold text-slate-700">
                                · {order.tableNumber}-stol
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatTimestampTime(order.createdAt)} · {order.customerName}
                            {order.customerPhone ? ` · ${order.customerPhone}` : ''} ·{' '}
                            {ORDER_TYPE_LABELS[order.orderType]}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          {order.status !== 'cancelled' && (
                            <SlaTimerBadge
                              startedAtMs={order.prepStartedAt || toTimestampMillis(order.createdAt)}
                              prepMinutes={order.prepMinutes || 10}
                              completedAtMs={order.readyAtMs}
                              slaStatus={order.slaStatus}
                              compact
                            />
                          )}
                          <span
                            className={`text-xs font-bold ${
                              order.status === 'ready' || order.status === 'completed'
                                ? 'text-emerald-700'
                                : order.status === 'cancelled'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                          <p className="font-mono-num text-base font-bold text-slate-900">
                            {formatUzs(order.total)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5">
                        {order.items.map((item, idx) => {
                          const stageLabel = item.done
                            ? 'Tayyor'
                            : item.stages[item.stageIndex]
                              ? stationNameByKey(item.stages[item.stageIndex])
                              : 'Jarayonda';
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-sm py-1 border-b border-slate-50 last:border-0"
                            >
                              <span className="text-slate-800 font-medium">
                                <span className="font-mono-num font-bold mr-1.5">{item.qty}×</span>
                                {item.name}
                                {item.modifiers.length > 0 && (
                                  <span className="text-xs text-slate-500 ml-1">
                                    ({item.modifiers.map((m) => m.name).join(', ')})
                                  </span>
                                )}
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  item.done ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {stageLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {order.note && (
                        <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                          Izoh: {order.note}
                        </p>
                      )}
                      {order.deliveryAddress && (
                        <p className="mt-2 text-xs text-slate-700">
                          Manzil: {order.deliveryAddress}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-600">
                        To‘lov:{' '}
                        <strong
                          className={
                            order.paymentStatus === 'paid'
                              ? 'text-emerald-700'
                              : order.paymentStatus === 'refunded'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }
                        >
                          {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                        </strong>{' '}
                        ({PAYMENT_METHOD_LABELS[order.paymentMethod]}) · Tayyor:{' '}
                        <span className="font-mono-num">
                          {readyCount}/{order.items.length}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {order.status === 'new' && (
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => handleQuickStatus(order, 'accepted')}
                            className="px-3 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] whitespace-nowrap"
                          >
                            Qabul qilish
                          </button>
                        )}
                        {!isClosed && (
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => openPaymentModal(order)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                          >
                            To‘lov
                          </button>
                        )}
                        {order.status === 'ready' && (
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => handleQuickStatus(order, 'served')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap"
                          >
                            Topshirildi
                          </button>
                        )}
                        {(order.status === 'served' || order.status === 'ready') &&
                          order.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              disabled={busyOrderId === order.id}
                              onClick={() => handleQuickStatus(order, 'completed')}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                            >
                              Yakunlash
                            </button>
                          )}
                        {!isClosed && order.status !== 'served' && (
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => handleQuickStatus(order, 'cancelled')}
                            className="px-3 py-1.5 rounded-lg text-red-700 border border-red-200 text-xs font-semibold hover:bg-red-50 whitespace-nowrap"
                          >
                            Bekor qilish
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setPosCategoryId('all')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  posCategoryId === 'all'
                    ? 'bg-[#254432] text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Barcha mahsulotlar
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPosCategoryId(cat.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    posCategoryId === cat.id
                      ? 'bg-[#254432] text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {posProducts.map((p) => {
                const price =
                  typeof p.discountPrice === 'number' && p.discountPrice > 0
                    ? p.discountPrice
                    : p.price;
                const orderable = isProductOrderable(p);
                const blockerText =
                  p.isOutOfStockByRecipe && p.blockingIngredients?.length
                    ? p.blockingIngredients[0]
                    : null;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!orderable}
                    onClick={() => addToPosCart(p)}
                    className={`p-3.5 rounded-xl border text-left flex flex-col justify-between min-h-[104px] transition-colors ${
                      orderable
                        ? 'border-slate-200 bg-slate-50/70 hover:border-[#254432] hover:bg-[#EDF4EB]/50'
                        : 'border-red-200 bg-red-50/40 opacity-65 cursor-not-allowed'
                    }`}
                  >
                    <div>
                      <span className="text-sm font-bold text-slate-900 line-clamp-2">{p.name}</span>
                      {!orderable && blockerText && (
                        <p className="text-[11px] text-red-700 mt-1 line-clamp-1">
                          Tugagan: {blockerText}
                        </p>
                      )}
                      {orderable && typeof p.maxProducibleCount === 'number' && (
                        <p
                          className={`text-[11px] font-mono-num mt-1 ${
                            p.maxProducibleCount <= 5 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          Zaxira: {p.maxProducibleCount} ta
                        </p>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-bold text-[#254432]">
                        {formatUzs(price)}
                      </span>
                      {!orderable && (
                        <span className="text-[11px] font-bold text-red-700">Tugagan</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 sticky top-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Kassa buyurtmasi</h2>
              <span className="font-mono-num text-xs text-slate-500">
                {posCart.reduce((s, x) => s + x.qty, 0)} ta
              </span>
            </div>

            {posNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {posNotice}
              </div>
            )}
            {posError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {posError}
              </div>
            )}

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {posCart.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Menyudan mahsulot tanlang.
                </p>
              ) : (
                posCart.map((entry, idx) => {
                  const unit =
                    typeof entry.product.discountPrice === 'number' &&
                    entry.product.discountPrice > 0
                      ? entry.product.discountPrice
                      : entry.product.price;
                  return (
                    <div
                      key={entry.product.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {entry.product.name}
                        </p>
                        <p className="text-xs font-mono-num text-slate-600">
                          {formatUzs(unit * entry.qty)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updatePosQty(idx, -1)}
                          className="w-7 h-7 rounded bg-white border border-slate-200 flex items-center justify-center"
                        >
                          {entry.qty === 1 ? (
                            <Trash2 className="w-3 h-3 text-red-600" />
                          ) : (
                            <Minus className="w-3 h-3" />
                          )}
                        </button>
                        <span className="w-6 text-center font-mono-num text-xs font-bold">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updatePosQty(idx, 1)}
                          className="w-7 h-7 rounded bg-white border border-slate-200 flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['dine_in', 'pickup', 'delivery'] as OrderType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPosOrderType(t)}
                    className={`py-1.5 rounded text-xs font-semibold ${
                      posOrderType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t === 'dine_in' ? 'Zal' : t === 'pickup' ? 'Olib ketish' : 'Yetkazish'}
                  </button>
                ))}
              </div>

              {posOrderType === 'dine_in' && tables.length > 0 && (
                <select
                  value={posTableId}
                  onChange={(e) => setPosTableId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                >
                  <option value="">Stol tanlanmagan</option>
                  {tables
                    .filter((t) => t.active)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.number}-stol)
                      </option>
                    ))}
                </select>
              )}

              <input
                type="text"
                value={posCustomerName}
                onChange={(e) => setPosCustomerName(e.target.value)}
                placeholder="Mijoz ismi"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
              />

              <div className="grid grid-cols-3 gap-1.5">
                {(['cash', 'card', 'online'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPosPayMethod(m)}
                    className={`py-2 px-2 rounded-lg border text-xs font-semibold ${
                      posPayMethod === m
                        ? 'border-[#254432] bg-[#EDF4EB] text-[#254432]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {m === 'cash' ? 'Naqd' : m === 'card' ? 'Karta' : 'Onlayn'}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={posMarkPaid}
                  onChange={(e) => setPosMarkPaid(e.target.checked)}
                  className="accent-[#254432]"
                />
                To‘lov qabul qilindi deb belgilash
              </label>

              <div className="flex justify-between items-baseline pt-2 border-t border-slate-100">
                <span className="font-semibold text-slate-700">Jami summa</span>
                <span className="font-mono-num text-lg font-extrabold text-slate-900">
                  {formatUzs(posTotal)}
                </span>
              </div>

              <button
                type="button"
                disabled={!posCart.length || posSubmitting}
                onClick={handlePosSubmit}
                className="w-full h-11 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:bg-slate-300 transition-colors"
              >
                {posSubmitting ? 'Saqlanmoqda...' : 'Buyurtmani yuborish'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">To‘lovlar registri</h2>
            <span className="font-mono-num text-sm font-bold text-[#254432]">
              Jami:{' '}
              {formatUzs(
                payments
                  .filter((p) => p.status !== 'refunded')
                  .reduce((s, p) => s + p.amount, 0),
              )}
            </span>
          </div>
          {payments.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Hozircha to‘lovlar qayd etilmagan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Buyurtma</th>
                    <th className="py-3 px-4 font-semibold">Vaqt</th>
                    <th className="py-3 px-4 font-semibold">Usul</th>
                    <th className="py-3 px-4 font-semibold">Holat</th>
                    <th className="py-3 px-4 font-semibold">Kassir</th>
                    <th className="py-3 px-4 font-semibold text-right">Summa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono-num font-bold text-slate-900">
                        {p.orderNumber}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-500">
                        {formatTimestampTime(p.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {PAYMENT_METHOD_LABELS[p.method]}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            p.status === 'paid'
                              ? 'text-emerald-700'
                              : p.status === 'refunded'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {PAYMENT_STATUS_LABELS[p.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{p.recordedBy}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        {formatUzs(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payment Confirmation Modal */}
      {payModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                To‘lovni qayd etish · {payModalOrder.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayModalOrder(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  To‘lov usuli
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['cash', 'card', 'online'] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        payMethod === m
                          ? 'border-[#254432] bg-[#EDF4EB] text-[#254432]'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {m === 'cash' ? (
                        <Banknote className="w-3.5 h-3.5" />
                      ) : m === 'card' ? (
                        <CreditCard className="w-3.5 h-3.5" />
                      ) : (
                        <Receipt className="w-3.5 h-3.5" />
                      )}
                      {m === 'cash' ? 'Naqd' : m === 'card' ? 'Karta' : 'Onlayn'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  To‘lov holati
                </label>
                <select
                  value={payStatus}
                  onChange={(e) => {
                    const next = e.target.value as PaymentStatus;
                    setPayStatus(next);
                    if (next === 'paid') setPayAmount(payModalOrder.total);
                    else if (next === 'refunded' || next === 'unpaid') setPayAmount(0);
                    else if (next === 'partial' && payAmount >= payModalOrder.total) {
                      setPayAmount(Math.max(0, Math.round(payModalOrder.total / 2)));
                    }
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                >
                  <option value="paid">To‘langan</option>
                  <option value="partial">Qisman to‘langan</option>
                  <option value="refunded">Qaytarilgan</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Summa (so‘m)
                </label>
                <input
                  type="number"
                  min={0}
                  max={payModalOrder.total}
                  disabled={payStatus === 'refunded'}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono-num text-sm disabled:bg-slate-50"
                />
              </div>

              {payModalError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {payModalError}
                </p>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModalOrder(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={submitPaymentUpdate}
                className="px-4 py-2 rounded-xl bg-[#254432] text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
