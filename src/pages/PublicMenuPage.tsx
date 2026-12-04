import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { FoodImage } from '../components/FoodImage';
import {
  getRestaurantByStaffCode,
  makeId,
  subscribeOrderTicket,
  subscribePublicRestaurantStorefront,
  submitUnifiedOrder,
  type CartDraftItem,
} from '../lib/foodService';
import { canGoBackInApp } from '../lib/navigation';
import { FOOD_IMAGES } from '../lib/images';
import {
  formatUzs,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type CategoryWorkflow,
  type MenuCategory,
  type OrderSource,
  type OrderTicket,
  type OrderType,
  type PaymentMethod,
  type Product,
  type ProductModifier,
  type Restaurant,
  type RestaurantTable,
} from '../types/food';

interface PublicMenuPageProps {
  staffCode: string;
  mode: 'online' | 'qr' | 'table';
  lockedTableNumber?: string;
}

export function PublicMenuPage({ staffCode, mode, lockedTableNumber }: PublicMenuPageProps) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [workflows, setWorkflows] = useState<CategoryWorkflow[]>([]);

  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalQty, setModalQty] = useState(1);
  const [modalMods, setModalMods] = useState<ProductModifier[]>([]);
  const [modalNote, setModalNote] = useState('');

  const [cart, setCart] = useState<CartDraftItem[]>([]);
  const [orderType, setOrderType] = useState<OrderType>(mode === 'table' ? 'dine_in' : 'dine_in');
  const [selectedTableNumber, setSelectedTableNumber] = useState<string>(lockedTableNumber || '');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeId('idem'));

  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);
  const [submittedOrderNumber, setSubmittedOrderNumber] = useState<string | null>(null);
  const [liveTicket, setLiveTicket] = useState<OrderTicket | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    getRestaurantByStaffCode(staffCode)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setLoadError('Restoran topilmadi yoki vaqtincha to‘xtatilgan.');
          setRestaurant(null);
        } else {
          setRestaurant(res);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Menyu yuklanmadi.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [staffCode]);

  useEffect(() => {
    if (!restaurant) return;
    const unsub = subscribePublicRestaurantStorefront(restaurant.id, {
      onCategories: setCategories,
      onProducts: setProducts,
      onTables: setTables,
      onWorkflows: setWorkflows,
    });
    return () => unsub();
  }, [restaurant?.id]);

  useEffect(() => {
    if (!restaurant || !submittedOrderId) return;
    const unsub = subscribeOrderTicket(restaurant.id, submittedOrderId, setLiveTicket);
    return () => unsub();
  }, [restaurant?.id, submittedOrderId]);

  const matchedLockedTable = useMemo(() => {
    if (mode !== 'table' || !lockedTableNumber) return null;
    return tables.find((t) => String(t.number) === String(lockedTableNumber)) || null;
  }, [mode, lockedTableNumber, tables]);

  const isLockedTableInvalid = mode === 'table' && !loading && !matchedLockedTable;

  const selectedOnlineTable = useMemo(() => {
    if (mode === 'table') return matchedLockedTable;
    if (!selectedTableNumber) return null;
    return tables.find((t) => String(t.number) === String(selectedTableNumber)) || null;
  }, [mode, matchedLockedTable, selectedTableNumber, tables]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCatId !== 'all' && p.categoryId !== activeCatId) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, activeCatId, searchQuery]);

  const isProductOrderable = (p: Product) =>
    p.isOrderable !== undefined ? p.isOrderable : p.available;

  const liveProductMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((entry) => {
      map.set(entry.product.id, (map.get(entry.product.id) || 0) + entry.qty);
    });
    return map;
  }, [cart]);

  const unavailableCartItems = useMemo(() => {
    return cart.filter((entry) => {
      const live = liveProductMap.get(entry.product.id) || entry.product;
      return !isProductOrderable(live);
    });
  }, [cart, liveProductMap]);

  const popularProducts = useMemo(
    () => products.filter((p) => p.popular && isProductOrderable(p)).slice(0, 4),
    [products],
  );

  const subtotal = useMemo(() => {
    return cart.reduce((sum, entry) => {
      const base =
        typeof entry.product.discountPrice === 'number' && entry.product.discountPrice > 0
          ? entry.product.discountPrice
          : entry.product.price;
      const mods = entry.modifiers.reduce((mSum, m) => mSum + (Number(m.price) || 0), 0);
      return sum + (base + mods) * entry.qty;
    }, 0);
  }, [cart]);

  const configuredDeliveryFee =
    typeof restaurant?.deliveryFee === 'number' && restaurant.deliveryFee >= 0
      ? restaurant.deliveryFee
      : 12000;
  const deliveryFee = orderType === 'delivery' && cart.length > 0 ? configuredDeliveryFee : 0;
  const totalAmount = subtotal + deliveryFee;
  const totalItemsCount = cart.reduce((sum, item) => sum + item.qty, 0);

  const quickAddToCart = (product: Product) => {
    if (!isProductOrderable(product)) return;
    const currentInCart = cartQtyByProductId.get(product.id) || 0;
    if (
      typeof product.maxProducibleCount === 'number' &&
      currentInCart + 1 > product.maxProducibleCount
    ) {
      setFormError(
        `"${product.name}" uchun omborda ko‘pi bilan ${product.maxProducibleCount} ta porsiya qolgan.`,
      );
      return;
    }
    setFormError(null);
    setCart((prev) => {
      const idx = prev.findIndex(
        (x) => x.product.id === product.id && x.modifiers.length === 0 && !x.note,
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { product, qty: 1, modifiers: [] }];
    });
  };

  const openProductDetail = (product: Product) => {
    setSelectedProduct(product);
    setModalQty(1);
    setModalMods([]);
    setModalNote('');
  };

  const confirmModalAdd = () => {
    if (!selectedProduct) return;
    const liveSelected = liveProductMap.get(selectedProduct.id) || selectedProduct;
    if (!isProductOrderable(liveSelected)) return;
    const currentInCart = cartQtyByProductId.get(liveSelected.id) || 0;
    if (
      typeof liveSelected.maxProducibleCount === 'number' &&
      currentInCart + modalQty > liveSelected.maxProducibleCount
    ) {
      setFormError(
        `"${liveSelected.name}" uchun omborda ko‘pi bilan ${liveSelected.maxProducibleCount} ta porsiya qolgan.`,
      );
      setSelectedProduct(null);
      return;
    }
    setFormError(null);
    const sortedMods = [...modalMods].sort((a, b) => a.id.localeCompare(b.id));
    const modKey = sortedMods.map((m) => m.id).join(',');
    const trimmedNote = modalNote.trim();

    setCart((prev) => {
      const idx = prev.findIndex(
        (x) =>
          x.product.id === liveSelected.id &&
          x.modifiers.map((m) => m.id).sort().join(',') === modKey &&
          (x.note || '') === trimmedNote,
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + modalQty };
        return next;
      }
      return [
        ...prev,
        {
          product: liveSelected,
          qty: modalQty,
          modifiers: sortedMods,
          note: trimmedNote || undefined,
        },
      ];
    });
    setSelectedProduct(null);
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) => {
      const next = [...prev];
      const item = next[idx];
      if (!item) return prev;
      const liveProd = liveProductMap.get(item.product.id) || item.product;
      if (delta > 0) {
        if (!isProductOrderable(liveProd)) return prev;
        const totalForProd = prev
          .filter((x) => x.product.id === item.product.id)
          .reduce((s, x) => s + x.qty, 0);
        if (
          typeof liveProd.maxProducibleCount === 'number' &&
          totalForProd + delta > liveProd.maxProducibleCount
        ) {
          setFormError(
            `"${liveProd.name}" uchun omborda ko‘pi bilan ${liveProd.maxProducibleCount} ta porsiya qolgan.`,
          );
          return prev;
        }
      }
      const newQty = item.qty + delta;
      if (newQty <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...item, qty: newQty };
      }
      return next;
    });
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurant || submitting) return;
    setFormError(null);

    if (!restaurant.isOpen) {
      setFormError('Restoran hozirda yopiq. Iltimos, ish vaqtida qayta urinib ko‘ring.');
      return;
    }
    if (isLockedTableInvalid) {
      setFormError('Ushbu stol QR-kodi faol emas yoki yopilgan.');
      return;
    }
    if (cart.length === 0) {
      setFormError('Savat bo‘sh. Iltimos, avval taom tanlang.');
      return;
    }
    if (unavailableCartItems.length > 0) {
      setFormError(
        `Savatdagi "${unavailableCartItems.map((x) => x.product.name).join(', ')}" hozirda tugagan. Iltimos, savatdan olib tashlang.`,
      );
      return;
    }

    const cleanName = customerName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setFormError('Iltimos, ismingizni kiriting.');
      return;
    }
    const effectiveOrderType = mode === 'table' ? 'dine_in' : orderType;
    if (effectiveOrderType === 'dine_in' && !selectedOnlineTable) {
      setFormError('Restoranda buyurtma berish uchun faol stolni tanlang.');
      return;
    }
    const digitsPhone = customerPhone.replace(/\D/g, '');
    if (effectiveOrderType === 'delivery' && (digitsPhone.length < 9 || digitsPhone.length > 12)) {
      setFormError('Yetkazib berish uchun telefon raqamini (9–12 ta raqam) kiriting.');
      return;
    }
    if (customerPhone.trim() && (digitsPhone.length < 9 || digitsPhone.length > 12)) {
      setFormError('Telefon raqamini 9–12 ta raqam bilan kiriting.');
      return;
    }
    if (effectiveOrderType === 'delivery' && deliveryAddress.trim().length < 5) {
      setFormError('Yetkazib berish manzilini to‘liq kiriting.');
      return;
    }

    setSubmitting(true);
    try {
      const source: OrderSource = mode === 'table' || mode === 'qr' ? 'QR' : 'ONLAYN';
      const result = await submitUnifiedOrder({
        restaurant,
        source,
        orderType: mode === 'table' ? 'dine_in' : orderType,
        table: selectedOnlineTable,
        tableNumberFallback:
          mode === 'table' ? lockedTableNumber : orderType === 'dine_in' ? selectedTableNumber : undefined,
        customerName: cleanName,
        customerPhone: digitsPhone || undefined,
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        note: orderNote.trim() || undefined,
        paymentMethod,
        items: cart,
        workflows,
        idempotencyKey,
      });

      setSubmittedOrderId(result.orderId);
      setSubmittedOrderNumber(result.orderNumber);
      setCart([]);
      setOrderNote('');
      setMobileCartOpen(false);
      setIdempotencyKey(makeId('idem'));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Buyurtma yuborishda xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F1E9] text-[#26352B] p-6 md:p-10">
        <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
          <div className="h-14 bg-[#E7E0D5] rounded-xl" />
          <div className="h-64 bg-[#E7E0D5] rounded-2xl" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 h-96 bg-[#E7E0D5] rounded-2xl" />
            <div className="h-96 bg-[#E7E0D5] rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !restaurant) {
    return (
      <div className="min-h-screen bg-[#F5F1E9] text-[#26352B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-8 text-center">
          <AlertCircle className="w-10 h-10 text-[#9A3A32] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Menyu ochilmadi</h1>
          <p className="text-sm text-[#5B685E] mb-6">{loadError || 'Restoran topilmadi.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="cream" fallbackHref="#/" />
            <a
              href="#/"
              className="inline-flex items-center justify-center px-4 py-1.5 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1C3526] transition-colors whitespace-nowrap"
            >
              Bosh sahifaga qaytish
            </a>
          </div>
        </div>
      </div>
    );
  }

  const cartPanel = (
    <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-5 md:p-6">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E7E0D5]">
        <div>
          <span className="text-xs font-semibold text-[#68756A]">Buyurtmangiz</span>
          <h2 className="text-xl font-bold text-[#26352B]">Savat</h2>
        </div>
        <span className="font-mono-num text-sm font-semibold text-[#254432]">
          {totalItemsCount} ta
        </span>
      </div>

      {isLockedTableInvalid && (
        <div className="mt-4 p-3.5 rounded-xl bg-[#FDF0EE] border border-[#E8C5C0] text-[#9A3A32] text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {lockedTableNumber}-stol hozirda mavjud emas yoki vaqtincha yopilgan. Iltimos, ofitsiantga murojaat qiling.
          </span>
        </div>
      )}

      {mode === 'table' && matchedLockedTable && (
        <div className="mt-4 p-3.5 rounded-xl bg-[#EDF4EB] border border-[#D4E3D0] text-[#254432] flex items-center gap-3">
          <QrCode className="w-5 h-5 shrink-0" />
          <div className="text-sm">
            <p className="font-bold">{matchedLockedTable.name} ({matchedLockedTable.number}-stol)</p>
            <p className="text-xs text-[#4C6A54]">Stol raqami QR-kod orqali avtomatik biriktirildi</p>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-2.5 max-h-72 overflow-y-auto pr-1">
        {cart.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-[#DFD8CC] rounded-xl text-sm text-[#68756A]">
            Hali mahsulot tanlanmagan.
          </div>
        ) : (
          cart.map((entry, idx) => {
            const liveProd = liveProductMap.get(entry.product.id) || entry.product;
            const liveOrderable = isProductOrderable(liveProd);
            const totalForProd = cartQtyByProductId.get(entry.product.id) || entry.qty;
            const atMaxCap =
              typeof liveProd.maxProducibleCount === 'number' &&
              totalForProd >= liveProd.maxProducibleCount;
            const base =
              typeof entry.product.discountPrice === 'number' && entry.product.discountPrice > 0
                ? entry.product.discountPrice
                : entry.product.price;
            const modsTotal = entry.modifiers.reduce((s, m) => s + m.price, 0);
            const lineTotal = (base + modsTotal) * entry.qty;
            return (
              <div
                key={`${entry.product.id}-${idx}`}
                className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                  liveOrderable
                    ? 'bg-[#F8F6F0] border-[#EAE4D9]'
                    : 'bg-[#FDF0EE] border-[#E8C5C0]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#26352B] truncate">{entry.product.name}</p>
                  {!liveOrderable && (
                    <p className="text-[11px] font-bold text-[#9A3A32] mt-0.5">
                      Tugagan / Mavjud emas — savatdan olib tashlang
                    </p>
                  )}
                  {entry.modifiers.length > 0 && (
                    <p className="text-xs text-[#5B685E] mt-0.5">
                      {entry.modifiers.map((m) => m.name).join(', ')}
                    </p>
                  )}
                  {entry.note && (
                    <p className="text-xs text-[#7B523E] mt-0.5">Izoh: {entry.note}</p>
                  )}
                  <p className="text-xs font-mono-num font-semibold text-[#254432] mt-1">
                    {formatUzs(lineTotal)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Kamaytirish"
                    onClick={() => updateCartQty(idx, -1)}
                    className="w-8 h-8 rounded-lg bg-[#E9EFE6] text-[#254432] flex items-center justify-center hover:bg-[#DCE7D8] transition-colors"
                  >
                    {entry.qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                  </button>
                  <span className="w-6 text-center text-sm font-mono-num font-bold">
                    {entry.qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Oshirish"
                    disabled={!liveOrderable || atMaxCap}
                    onClick={() => updateCartQty(idx, 1)}
                    className="w-8 h-8 rounded-lg bg-[#E9EFE6] text-[#254432] flex items-center justify-center hover:bg-[#DCE7D8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-[#E7E0D5] space-y-1.5 text-sm">
        <div className="flex justify-between text-[#5B685E]">
          <span>Mahsulotlar</span>
          <span className="font-mono-num">{formatUzs(subtotal)}</span>
        </div>
        {deliveryFee > 0 && (
          <div className="flex justify-between text-[#5B685E]">
            <span>Yetkazib berish</span>
            <span className="font-mono-num">{formatUzs(deliveryFee)}</span>
          </div>
        )}
        <div className="flex justify-between items-baseline pt-2 text-base font-bold text-[#26352B]">
          <span>Jami to‘lov</span>
          <span className="font-mono-num text-xl text-[#254432]">{formatUzs(totalAmount)}</span>
        </div>
      </div>

      <form onSubmit={handleOrderSubmit} className="mt-5 space-y-3.5">
        {mode !== 'table' && (
          <div>
            <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
              Buyurtma turi
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F2EFE7] rounded-xl">
              {(['dine_in', 'pickup', 'delivery'] as OrderType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setOrderType(type)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                    orderType === type
                      ? 'bg-[#254432] text-white'
                      : 'text-[#4E5C50] hover:text-[#26352B]'
                  }`}
                >
                  {type === 'dine_in' ? 'Restoranda' : type === 'pickup' ? 'Olib ketish' : 'Yetkazish'}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode !== 'table' && orderType === 'dine_in' && (
          <div>
            <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
              Stol raqami *
            </label>
            {tables.length > 0 ? (
              <select
                required
                value={selectedTableNumber}
                onChange={(e) => setSelectedTableNumber(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
              >
                <option value="">Stolni tanlang</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.number}>
                    {t.name} ({t.number}-stol)
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-xs text-[#9A3A32] bg-[#FDF0EE] border border-[#E8C5C0] rounded-xl px-3 py-2.5">
                Hozircha faol stollar mavjud emas. “Olib ketish” yoki “Yetkazish” turini tanlang.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
            Ismingiz
          </label>
          <input
            type="text"
            required
            maxLength={60}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Masalan: Jasur"
            className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
            Telefon raqami {orderType === 'delivery' ? '*' : '(ixtiyoriy)'}
          </label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={12}
            required={orderType === 'delivery'}
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="998901234567"
            className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] font-mono-num focus:outline-none focus:border-[#BD7655]"
          />
        </div>

        {orderType === 'delivery' && mode !== 'table' && (
          <div>
            <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
              Yetkazib berish manzili *
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Ko‘cha, uy va mo‘ljal"
              className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
            To‘lov usuli
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
          >
            {(['cash', 'card', 'online'] as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
            Buyurtma izohi <span className="font-normal text-[#7B867C]">(ixtiyoriy)</span>
          </label>
          <input
            type="text"
            maxLength={200}
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder="Masalan: Piyozsiz, qo‘shimcha salfetka"
            className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
          />
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-[#FDF0EE] border border-[#E8C5C0] text-[#9A3A32] text-xs font-medium">
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={cart.length === 0 || submitting || !restaurant.isOpen || isLockedTableInvalid}
          className="w-full h-12 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:bg-[#B0B9B0] transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {submitting ? 'Yuborilmoqda...' : 'Buyurtmani tasdiqlash'}
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F1E9] text-[#26352B] pb-24 lg:pb-14">
      {/* Clean 3-zone top bar */}
      <header className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {(mode !== 'table' || canGoBackInApp()) && (
            <BackButton theme="cream" fallbackHref="#/" />
          )}
          <a href="#/" className="font-display text-lg font-extrabold tracking-tight text-[#254432] whitespace-nowrap truncate">
            FOOD · {restaurant.name}
          </a>
        </div>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#526055]">
          <button
            type="button"
            onClick={() => document.getElementById('popular')?.scrollIntoView({ behavior: 'smooth' })}
            className="hover:text-[#254432] transition-colors whitespace-nowrap shrink-0"
          >
            Mashhurlar
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' })}
            className="hover:text-[#254432] transition-colors whitespace-nowrap shrink-0"
          >
            Menyu
          </button>
          <a
            href={`#/display/${encodeURIComponent(restaurant.staffCode)}`}
            className="hover:text-[#254432] transition-colors whitespace-nowrap shrink-0"
          >
            Jonli ekran
          </a>
          <a
            href={`#/complaint/${encodeURIComponent(restaurant.staffCode)}${
              mode === 'table' && lockedTableNumber
                ? `/${encodeURIComponent(lockedTableNumber)}`
                : ''
            }`}
            className="hover:text-[#254432] transition-colors whitespace-nowrap shrink-0"
          >
            Shikoyat / Taklif
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <a
            href={`#/display/${encodeURIComponent(restaurant.staffCode)}`}
            className="md:hidden text-xs font-semibold text-[#526055] hover:text-[#254432] whitespace-nowrap"
          >
            Ekran
          </a>
          <a
            href={`#/complaint/${encodeURIComponent(restaurant.staffCode)}${
              mode === 'table' && lockedTableNumber
                ? `/${encodeURIComponent(lockedTableNumber)}`
                : ''
            }`}
            className="md:hidden text-xs font-semibold text-[#9A3A32] hover:underline whitespace-nowrap"
          >
            Shikoyat
          </a>
          <span className="text-xs font-semibold text-[#315B3B] whitespace-nowrap">
            {restaurant.isOpen ? 'Ochiq' : 'Yopiq'}
            {mode === 'table' && lockedTableNumber ? ` · ${lockedTableNumber}-stol` : ''}
          </span>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* Live Post-Order Tracking Card */}
        {submittedOrderId && (
          <section className="bg-[#FFFEFA] border border-[#C9DEC6] rounded-2xl p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EDF4EB] text-[#254432] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#4C6A54]">
                    Buyurtma qabul qilindi · Jonli holat
                  </p>
                  <h2 className="text-lg font-bold text-[#26352B]">
                    Buyurtma {liveTicket?.orderNumber || submittedOrderNumber} —{' '}
                    {liveTicket ? ORDER_STATUS_LABELS[liveTicket.status] : 'Yangi'}
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <span className="font-mono-num font-semibold text-[#254432]">
                  {liveTicket ? `${liveTicket.readyCount}/${liveTicket.itemsCount} tayyor` : 'Kutilmoqda'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedOrderId(null);
                    setLiveTicket(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#D8D1C4] text-xs font-semibold text-[#4E5C50] hover:bg-[#F5F1E9] whitespace-nowrap"
                >
                  Yopish
                </button>
              </div>
            </div>
            {liveTicket && (
              <div className="mt-4 pt-3 border-t border-[#E7E0D5] flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#526055]">
                {liveTicket.itemSummaries.map((item, i) => (
                  <span key={i} className="font-medium">
                    {item.qty}× {item.name} —{' '}
                    <strong className={item.done ? 'text-[#254432]' : 'text-[#A06224]'}>
                      {item.done ? 'Tayyor' : 'Jarayonda'}
                    </strong>
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Editorial Hero Section */}
        <section className="relative rounded-2xl overflow-hidden bg-[#1D3526] text-white">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between gap-6">
              <div>
                <p className="text-xs font-semibold text-[#BDD1B9] mb-3">
                  {restaurant.restaurantType} · {restaurant.address}
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.08] max-w-xl">
                  Bugun nima tanovul qilamiz?
                </h1>
                <p className="mt-3 text-sm sm:text-base text-[#DCE6DA] max-w-lg leading-relaxed">
                  {mode === 'table' && matchedLockedTable
                    ? `${matchedLockedTable.name} uchun bevosita stol buyurtmasi. Tanlang va oshxonaga yuboring.`
                    : 'Sevimli taomlaringizni tanlang — buyurtmangiz to‘g‘ridan-to‘g‘ri kassa va oshxonaga tushadi.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#D5E2D3]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Tezkor tayyorlash (10–18 daq)
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4" /> {ORDER_TYPE_LABELS[orderType]}
                </span>
              </div>
            </div>
            <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[300px]">
              <FoodImage
                src={FOOD_IMAGES.hero}
                alt={`${restaurant.name} taomlari`}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#1D3526]/70 via-transparent to-transparent pointer-events-none" />
            </div>
          </div>
        </section>

        {/* Main 2-Column Ordering Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <div className="lg:col-span-8 space-y-8">
            {/* Popular Section */}
            {popularProducts.length > 0 && (
              <section id="popular">
                <div className="flex items-baseline justify-between mb-4">
                  <h2 className="text-xl font-bold text-[#26352B]">Mashhur taomlar</h2>
                  <span className="text-xs text-[#68756A]">Eng ko‘p buyurtma qilinganlar</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  {popularProducts.map((p) => {
                    const price =
                      typeof p.discountPrice === 'number' && p.discountPrice > 0
                        ? p.discountPrice
                        : p.price;
                    return (
                      <div
                        key={p.id}
                        className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl overflow-hidden flex flex-col hover:border-[#A8C1A5] transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => openProductDetail(p)}
                          className="text-left flex-1 flex flex-col"
                        >
                          <div className="aspect-[4/3] w-full overflow-hidden bg-[#F0EDE4]">
                            <FoodImage
                              src={p.imageUrl}
                              alt={p.name}
                              fallbackLabel={p.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                            <p className="text-sm font-bold text-[#26352B] line-clamp-2">{p.name}</p>
                            <p className="text-xs font-mono-num font-bold text-[#254432]">
                              {formatUzs(price)}
                            </p>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Menu Section */}
            <section id="menu" className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-5 md:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-xl font-bold text-[#26352B]">Menyu</h2>
                  <p className="text-xs text-[#68756A] mt-0.5">
                    {filteredProducts.length} ta mahsulot · Batafsil ko‘rish uchun taom ustiga bosing
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#748075] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Taom qidirish..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F8F6F0] border border-[#E1DBD0] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
                  />
                </div>
              </div>

              {/* Interactive Category Filter Buttons */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5">
                <button
                  type="button"
                  onClick={() => setActiveCatId('all')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeCatId === 'all'
                      ? 'bg-[#254432] text-white'
                      : 'bg-[#F5F1E9] text-[#4E5C50] hover:bg-[#EAE4D8]'
                  }`}
                >
                  Barchasi
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCatId(cat.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      activeCatId === cat.id
                        ? 'bg-[#254432] text-white'
                        : 'bg-[#F5F1E9] text-[#4E5C50] hover:bg-[#EAE4D8]'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {filteredProducts.length === 0 ? (
                <div className="py-14 text-center border border-dashed border-[#DFD8CC] rounded-xl text-sm text-[#68756A]">
                  Mos mahsulotlar topilmadi.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredProducts.map((p) => {
                    const hasDiscount =
                      typeof p.discountPrice === 'number' &&
                      p.discountPrice > 0 &&
                      p.discountPrice < p.price;
                    const finalPrice = hasDiscount ? p.discountPrice! : p.price;
                    const catName = categories.find((c) => c.id === p.categoryId)?.name;
                    const orderable = isProductOrderable(p);
                    const inCartQty = cartQtyByProductId.get(p.id) || 0;
                    const maxReached =
                      typeof p.maxProducibleCount === 'number' && inCartQty >= p.maxProducibleCount;

                    return (
                      <article
                        key={p.id}
                        className={`rounded-2xl border border-[#E7E0D5] bg-[#FFFEFA] overflow-hidden flex flex-col justify-between transition-all ${
                          orderable ? 'hover:border-[#A8C1A5]' : 'opacity-65'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => openProductDetail(p)}
                          className="text-left flex-1 flex flex-col"
                        >
                          <div className="aspect-[4/3] w-full overflow-hidden bg-[#F0EDE4]">
                            <FoodImage
                              src={p.imageUrl}
                              alt={p.name}
                              fallbackLabel={p.name}
                              className={`w-full h-full object-cover ${orderable ? '' : 'grayscale-[40%]'}`}
                            />
                          </div>
                          <div className="p-4 flex-1 flex flex-col gap-1.5">
                            <p className="text-xs text-[#68756A]">
                              {catName || 'Taom'} · {p.prepMinutes} daq
                            </p>
                            <h3 className="text-base font-bold text-[#26352B] leading-snug">
                              {p.name}
                            </h3>
                            {p.description && (
                              <p className="text-xs text-[#5B685E] line-clamp-2 leading-relaxed">
                                {p.description}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="px-4 pb-4 pt-2 border-t border-[#F0ECE3] flex items-center justify-between gap-3">
                          <div>
                            <span className="font-mono-num text-sm font-bold text-[#254432]">
                              {formatUzs(finalPrice)}
                            </span>
                            {hasDiscount && (
                              <span className="block font-mono-num text-xs text-[#8A948B] line-through">
                                {formatUzs(p.price)}
                              </span>
                            )}
                          </div>
                          {orderable ? (
                            <button
                              type="button"
                              disabled={maxReached}
                              onClick={() => quickAddToCart(p)}
                              className="h-9 px-3.5 rounded-xl bg-[#E8F0E6] text-[#254432] text-xs font-bold hover:bg-[#254432] hover:text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />{' '}
                              {maxReached ? 'Limit to‘ldi' : 'Qo‘shish'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="h-9 px-3 rounded-xl bg-[#FDF0EE] border border-[#E8C5C0] text-[#9A3A32] text-xs font-semibold cursor-not-allowed whitespace-nowrap shrink-0"
                            >
                              Tugagan / Mavjud emas
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Desktop Sticky Cart */}
          <aside className="hidden lg:block lg:col-span-4 sticky top-5">{cartPanel}</aside>
        </div>
      </main>

      {/* Mobile Compact Bottom Cart Bar (<= 15% height) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFEFA] border-t border-[#E0D9CC] px-4 py-3">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full h-11 rounded-xl bg-[#254432] text-white px-4 flex items-center justify-between text-sm font-bold"
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingBag className="w-4 h-4" /> Savat ({totalItemsCount})
          </span>
          <span className="font-mono-num">{formatUzs(totalAmount)}</span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/50 flex items-end">
          <div className="w-full max-h-[90vh] overflow-y-auto bg-[#F5F1E9] rounded-t-2xl p-4">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="p-2 rounded-xl bg-[#FFFEFA] border border-[#E7E0D5] text-[#26352B]"
                aria-label="Yopish"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {cartPanel}
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {selectedProduct && (() => {
        const liveSelected = liveProductMap.get(selectedProduct.id) || selectedProduct;
        const selectedOrderable = isProductOrderable(liveSelected);
        const alreadyInCart = cartQtyByProductId.get(liveSelected.id) || 0;
        const remainingLimit =
          typeof liveSelected.maxProducibleCount === 'number'
            ? Math.max(0, liveSelected.maxProducibleCount - alreadyInCart)
            : 99;
        return (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
              <div className="relative aspect-[4/3] bg-[#F0EDE4]">
                <FoodImage
                  src={liveSelected.imageUrl}
                  alt={liveSelected.name}
                  fallbackLabel={liveSelected.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label="Yopish"
                  className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-[#FFFEFA]/95 text-[#26352B] flex items-center justify-center border border-[#E7E0D5]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                <div>
                  <p className="text-xs text-[#68756A]">
                    Tayyorlash vaqti: ~{liveSelected.prepMinutes} daqiqa
                  </p>
                  <h2 className="text-2xl font-bold text-[#26352B] mt-1">{liveSelected.name}</h2>
                  {liveSelected.description && (
                    <p className="text-sm text-[#5B685E] mt-2 leading-relaxed">
                      {liveSelected.description}
                    </p>
                  )}
                  {!selectedOrderable && (
                    <p className="mt-2 text-xs font-bold text-[#9A3A32]">
                      Tugagan / Mavjud emas
                    </p>
                  )}
                  {selectedOrderable &&
                    typeof liveSelected.maxProducibleCount === 'number' &&
                    liveSelected.maxProducibleCount > 0 &&
                    liveSelected.maxProducibleCount <= 5 && (
                      <p className="mt-2 text-xs font-mono-num text-amber-800">
                        Omborda {liveSelected.maxProducibleCount} porsiyalik zaxira qolgan
                      </p>
                    )}
                </div>

                {liveSelected.modifiers.length > 0 && (
                  <div className="pt-3 border-t border-[#E7E0D5] space-y-2">
                    <p className="text-xs font-bold text-[#4E5C50]">Qo‘shimcha tanlovlar</p>
                    {liveSelected.modifiers.map((mod) => {
                      const checked = modalMods.some((m) => m.id === mod.id);
                      return (
                        <label
                          key={mod.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#F8F6F0] border border-[#EAE4D9] cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 text-sm font-medium text-[#26352B]">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setModalMods((prev) => [...prev, mod]);
                                else setModalMods((prev) => prev.filter((m) => m.id !== mod.id));
                              }}
                              className="w-4 h-4 accent-[#254432]"
                            />
                            {mod.name}
                          </span>
                          <span className="text-xs font-mono-num font-semibold text-[#254432]">
                            +{formatUzs(mod.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                    Taom uchun maxsus izoh
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="Masalan: Achchiq soussiz"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F8F6F0] border border-[#E1DBD0] text-sm text-[#26352B] focus:outline-none focus:border-[#BD7655]"
                  />
                </div>

                <div className="pt-3 border-t border-[#E7E0D5] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      className="w-10 h-10 rounded-xl bg-[#F2EFE7] text-[#26352B] flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-mono-num font-bold text-base">
                      {modalQty}
                    </span>
                    <button
                      type="button"
                      disabled={!selectedOrderable || modalQty >= Math.max(1, remainingLimit)}
                      onClick={() =>
                        setModalQty((q) => Math.min(Math.max(1, remainingLimit), q + 1))
                      }
                      className="w-10 h-10 rounded-xl bg-[#F2EFE7] text-[#26352B] flex items-center justify-center disabled:opacity-40"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!selectedOrderable || remainingLimit <= 0}
                    onClick={confirmModalAdd}
                    className="flex-1 h-11 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:bg-[#B0B9B0] transition-colors whitespace-nowrap"
                  >
                    {!selectedOrderable || remainingLimit <= 0
                      ? 'Tugagan / Mavjud emas'
                      : `Savatga · ${formatUzs(
                          ((liveSelected.discountPrice || liveSelected.price) +
                            modalMods.reduce((s, m) => s + m.price, 0)) *
                            modalQty,
                        )}`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
