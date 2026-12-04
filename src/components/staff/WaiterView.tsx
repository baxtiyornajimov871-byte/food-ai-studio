import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, UtensilsCrossed, X } from 'lucide-react';
import {
  makeId,
  submitUnifiedOrder,
  updateTableHallStatus,
  type CartDraftItem,
} from '../../lib/foodService';
import {
  formatTimestampTime,
  formatUzs,
  HALL_STATUS_LABELS,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  type CategoryWorkflow,
  type MenuCategory,
  type Order,
  type Product,
  type Restaurant,
  type RestaurantTable,
  type StaffMember,
  type TableHallStatus,
} from '../../types/food';

interface WaiterViewProps {
  restaurant: Restaurant;
  tables: RestaurantTable[];
  categories: MenuCategory[];
  products: Product[];
  workflows: CategoryWorkflow[];
  orders: Order[];
  activeStaff: StaffMember;
}

export function WaiterView({
  restaurant,
  tables,
  categories,
  products,
  workflows,
  orders,
  activeStaff,
}: WaiterViewProps) {
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);
  const [creatingOrderFor, setCreatingOrderFor] = useState<RestaurantTable | null>(null);
  const [catId, setCatId] = useState<string>('all');
  const [cart, setCart] = useState<CartDraftItem[]>([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [waiterError, setWaiterError] = useState<string | null>(null);

  const activeOrdersByTable = useMemo(() => {
    const map = new Map<string, Order[]>();
    orders.forEach((o) => {
      if (o.status === 'completed' || o.status === 'cancelled') return;
      const key = o.tableNumber ? String(o.tableNumber) : '';
      if (!key) return;
      const list = map.get(key) || [];
      list.push(o);
      map.set(key, list);
    });
    return map;
  }, [orders]);

  const filteredProducts = useMemo(
    () => products.filter((p) => p.active && (catId === 'all' || p.categoryId === catId)),
    [products, catId],
  );

  const isProductOrderable = (p: Product) =>
    p.isOrderable !== undefined ? p.isOrderable : p.available;

  const liveProductMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const addCart = (product: Product) => {
    const live = liveProductMap.get(product.id) || product;
    if (!isProductOrderable(live)) return;
    setWaiterError(null);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product.id === live.id);
      const currentQty = idx >= 0 ? prev[idx].qty : 0;
      if (
        typeof live.maxProducibleCount === 'number' &&
        currentQty + 1 > live.maxProducibleCount
      ) {
        setWaiterError(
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

  const updateQty = (idx: number, delta: number) => {
    setWaiterError(null);
    setCart((prev) => {
      const next = [...prev];
      if (!next[idx]) return prev;
      const live = liveProductMap.get(next[idx].product.id) || next[idx].product;
      const q = next[idx].qty + delta;
      if (delta > 0) {
        if (!isProductOrderable(live)) return prev;
        if (typeof live.maxProducibleCount === 'number' && q > live.maxProducibleCount) {
          setWaiterError(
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

  const handleSubmitWaiterOrder = async () => {
    if (!creatingOrderFor || !cart.length || submitting) return;
    const blocked = cart.find((item) => {
      const live = liveProductMap.get(item.product.id) || item.product;
      return !isProductOrderable(live);
    });
    if (blocked) {
      setWaiterError(
        `"${blocked.product.name}" omborda tugagan. Iltimos, ro‘yxatdan olib tashlang.`,
      );
      return;
    }

    setSubmitting(true);
    setWaiterError(null);
    try {
      await submitUnifiedOrder({
        restaurant,
        source: 'OFITSIANT',
        orderType: 'dine_in',
        table: creatingOrderFor,
        customerName: `${creatingOrderFor.number}-stol mehmoni`,
        note: note.trim() || undefined,
        paymentMethod: 'cash',
        items: cart,
        workflows,
        idempotencyKey: makeId('waiter'),
        staff: activeStaff,
      });
      setCart([]);
      setNote('');
      setCreatingOrderFor(null);
      setSelectedTable(creatingOrderFor);
    } catch (err) {
      setWaiterError(err instanceof Error ? err.message : 'Buyurtma yuborishda xatolik.');
    } finally {
      setSubmitting(false);
    }
  };

  const cartTotal = cart.reduce((s, item) => {
    const unit =
      typeof item.product.discountPrice === 'number' && item.product.discountPrice > 0
        ? item.product.discountPrice
        : item.product.price;
    return s + unit * item.qty;
  }, 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Ofitsiant · Restoran zali va stollar</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            QR va ofitsiant buyurtmalarini stollar kesimida kuzating hamda yangi buyurtma kiriting.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 font-mono-num">
          <span>Jami stollar: {tables.length}</span>
          <span>Faol buyurtmalar: {Array.from(activeOrdersByTable.values()).flat().length}</span>
        </div>
      </div>

      {tables.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl py-16 text-center text-sm text-slate-500">
          Restoran admin panelida hali stollar qo‘shilmagan.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {tables.map((t) => {
            const tableOrders = activeOrdersByTable.get(String(t.number)) || [];
            const hasReady = tableOrders.some((o) => o.status === 'ready');
            const effectiveStatus: TableHallStatus = !t.active
              ? 'closed'
              : tableOrders.length > 0 && t.hallStatus === 'empty'
                ? 'has_order'
                : t.hallStatus;

            return (
              <div
                key={t.id}
                className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  hasReady
                    ? 'border-emerald-400'
                    : tableOrders.length > 0
                      ? 'border-amber-300'
                      : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
                      <p className="text-xs text-slate-500">
                        {t.number}-stol · {t.capacity} kishilik
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold whitespace-nowrap ${
                        effectiveStatus === 'empty'
                          ? 'text-emerald-700'
                          : effectiveStatus === 'closed'
                            ? 'text-slate-400'
                            : 'text-amber-700'
                      }`}
                    >
                      {HALL_STATUS_LABELS[effectiveStatus]}
                    </span>
                  </div>

                  {tableOrders.length > 0 ? (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                      {tableOrders.map((o) => (
                        <div key={o.id} className="flex items-center justify-between text-xs">
                          <span className="font-mono-num font-bold text-slate-800">
                            {o.orderNumber} ({ORDER_SOURCE_LABELS[o.source]})
                          </span>
                          <span
                            className={`font-semibold ${
                              o.status === 'ready' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {ORDER_STATUS_LABELS[o.status]}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">Faol buyurtma yo‘q</p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={!t.active}
                    onClick={() => {
                      setCreatingOrderFor(t);
                      setCart([]);
                      setWaiterError(null);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] disabled:bg-slate-200 disabled:text-slate-400 whitespace-nowrap"
                  >
                    Buyurtma olish
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTable(t)}
                    className="py-2 px-3 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    Batafsil
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Table Detail Drawer/Modal */}
      {selectedTable && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedTable.name} ({selectedTable.number}-stol)
                </h3>
                <p className="text-xs text-slate-500">
                  Holat: {HALL_STATUS_LABELS[selectedTable.hallStatus]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTable(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Stol holatini o‘zgartirish
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['empty', 'occupied', 'bill_requested'] as TableHallStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={async () => {
                      await updateTableHallStatus(restaurant.id, selectedTable.id, st);
                      setSelectedTable({ ...selectedTable, hallStatus: st });
                    }}
                    className={`py-2 px-2 rounded-lg border text-xs font-semibold ${
                      selectedTable.hallStatus === st
                        ? 'border-[#254432] bg-[#EDF4EB] text-[#254432]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {HALL_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-bold text-slate-700">Stolga bog‘langan buyurtmalar</p>
              {(activeOrdersByTable.get(String(selectedTable.number)) || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Hozircha faol buyurtma yo‘q.
                </p>
              ) : (
                (activeOrdersByTable.get(String(selectedTable.number)) || []).map((o) => (
                  <div
                    key={o.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                  >
                    <div className="flex justify-between text-xs font-bold">
                      <span className="font-mono-num">
                        {o.orderNumber} · {ORDER_SOURCE_LABELS[o.source]}
                      </span>
                      <span className="text-emerald-700">{ORDER_STATUS_LABELS[o.status]}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {formatTimestampTime(o.createdAt)} ·{' '}
                      {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </p>
                    <p className="text-xs font-mono-num font-bold text-slate-900">
                      {formatUzs(o.total)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Waiter Order Modal */}
      {creatingOrderFor && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UtensilsCrossed className="w-5 h-5 text-[#254432]" />
                <h3 className="text-lg font-bold text-slate-900">
                  {creatingOrderFor.name} uchun yangi buyurtma
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCreatingOrderFor(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto">
              <div className="md:col-span-7 p-5 border-b md:border-b-0 md:border-r border-slate-200 space-y-4">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setCatId('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                      catId === 'all' ? 'bg-[#254432] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Barchasi
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCatId(c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                        catId === c.id ? 'bg-[#254432] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {filteredProducts.map((p) => {
                    const price =
                      typeof p.discountPrice === 'number' && p.discountPrice > 0
                        ? p.discountPrice
                        : p.price;
                    const orderable = isProductOrderable(p);
                    const blocker =
                      p.isOutOfStockByRecipe && p.blockingIngredients?.length
                        ? p.blockingIngredients[0]
                        : null;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!orderable}
                        onClick={() => addCart(p)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          orderable
                            ? 'border-slate-200 hover:border-[#254432]'
                            : 'border-red-200 bg-red-50/40 opacity-65 cursor-not-allowed'
                        }`}
                      >
                        <p className="text-sm font-bold text-slate-900 line-clamp-1">{p.name}</p>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-xs font-mono-num text-[#254432] font-semibold">
                            {formatUzs(price)}
                          </p>
                          {!orderable ? (
                            <span className="text-[11px] font-bold text-red-700">
                              {blocker ? `Tugagan (${blocker})` : 'Tugagan'}
                            </span>
                          ) : typeof p.maxProducibleCount === 'number' ? (
                            <span
                              className={`text-[11px] font-mono-num ${
                                p.maxProducibleCount <= 5 ? 'text-amber-700' : 'text-slate-500'
                              }`}
                            >
                              {p.maxProducibleCount} ta
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-5 p-5 flex flex-col justify-between gap-4 bg-slate-50/70">
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900">Tanlangan taomlar</h4>
                  {waiterError && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {waiterError}
                    </div>
                  )}
                  {cart.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-xl">
                      Menyudan taom tanlang
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {cart.map((entry, idx) => (
                        <div
                          key={entry.product.id}
                          className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{entry.product.name}</p>
                            <p className="text-xs font-mono-num text-slate-500">
                              {formatUzs((entry.product.discountPrice || entry.product.price) * entry.qty)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateQty(idx, -1)}
                              className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center"
                            >
                              {entry.qty === 1 ? (
                                <Trash2 className="w-3 h-3 text-red-600" />
                              ) : (
                                <Minus className="w-3 h-3" />
                              )}
                            </button>
                            <span className="w-5 text-center text-xs font-mono-num font-bold">
                              {entry.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(idx, 1)}
                              className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Oshxona uchun izoh (ixtiyoriy)"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex justify-between font-bold text-sm">
                    <span>Jami</span>
                    <span className="font-mono-num text-[#254432]">{formatUzs(cartTotal)}</span>
                  </div>
                  <button
                    type="button"
                    disabled={!cart.length || submitting}
                    onClick={handleSubmitWaiterOrder}
                    className="w-full h-11 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:bg-slate-300"
                  >
                    {submitting ? 'Yuborilmoqda...' : 'Kassa va oshxonaga yuborish'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
