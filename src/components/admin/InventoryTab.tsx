import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, PackagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import {
  deleteIngredient,
  saveIngredient,
  saveProduct,
  stockInIngredient,
} from '../../lib/foodService';
import {
  formatTimestampDateTime,
  formatUzs,
  INGREDIENT_UNIT_LABELS,
  type Ingredient,
  type IngredientUnit,
  type MenuCategory,
  type Product,
  type ProductIngredientItem,
  type Restaurant,
  type StockMovement,
} from '../../types/food';

interface InventoryTabProps {
  restaurant: Restaurant;
  actorName: string;
  ingredients: Ingredient[];
  stockMovements: StockMovement[];
  products: Product[];
  categories: MenuCategory[];
  onNotice: (msg: string) => void;
}

const UNITS: IngredientUnit[] = ['dona', 'g', 'kg', 'ml', 'l', 'porsiya'];

export function InventoryTab({
  restaurant,
  actorName,
  ingredients,
  stockMovements,
  products,
  categories,
  onNotice,
}: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [movementFilter, setMovementFilter] = useState<'all' | 'in' | 'out' | 'adjust'>('all');

  const [ingModal, setIngModal] = useState<Partial<Ingredient> | null>(null);
  const [stockInTarget, setStockInTarget] = useState<Ingredient | null>(null);
  const [stockInQty, setStockInQty] = useState<number>(50);
  const [stockInSupplier, setStockInSupplier] = useState('');
  const [stockInCost, setStockInCost] = useState<string>('');
  const [stockInNote, setStockInNote] = useState('');

  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<ProductIngredientItem[]>([]);
  const [busy, setBusy] = useState(false);

  const lowStockCount = useMemo(
    () => ingredients.filter((i) => i.stockQty <= i.minStockQty).length,
    [ingredients],
  );

  const todayStats = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    let inCount = 0;
    let outCount = 0;
    stockMovements.forEach((m) => {
      const ts =
        typeof m.createdAt === 'number'
          ? m.createdAt
          : typeof m.createdAt === 'object' && m.createdAt && 'toMillis' in m.createdAt
            ? m.createdAt.toMillis()
            : 0;
      if (ts >= startMs) {
        if (m.type === 'in') inCount += 1;
        if (m.type === 'out') outCount += 1;
      }
    });
    return { inCount, outCount };
  }, [stockMovements]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter(
      (i) =>
        i.name.toLowerCase().includes(q) || (i.supplierName || '').toLowerCase().includes(q),
    );
  }, [ingredients, search]);

  const filteredMovements = useMemo(() => {
    if (movementFilter === 'all') return stockMovements;
    return stockMovements.filter((m) => m.type === movementFilter);
  }, [stockMovements, movementFilter]);

  const openRecipeModal = (product: Product) => {
    setRecipeProduct(product);
    setRecipeDraft(product.recipe ? product.recipe.map((r) => ({ ...r })) : []);
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingModal || busy) return;
    setBusy(true);
    try {
      await saveIngredient(restaurant, {
        id: ingModal.id,
        name: ingModal.name || 'Masalliq',
        unit: (ingModal.unit || 'dona') as IngredientUnit,
        stockQty: Number(ingModal.stockQty) || 0,
        minStockQty: Number(ingModal.minStockQty) || 0,
        costPerUnit:
          typeof ingModal.costPerUnit === 'number' && ingModal.costPerUnit >= 0
            ? ingModal.costPerUnit
            : undefined,
        supplierName: ingModal.supplierName || undefined,
        actorName,
      });
      setIngModal(null);
      onNotice('Masalliq saqlandi');
    } finally {
      setBusy(false);
    }
  };

  const handleStockInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInTarget || busy || stockInQty <= 0) return;
    setBusy(true);
    try {
      await stockInIngredient(restaurant, stockInTarget.id, {
        qty: stockInQty,
        supplierName: stockInSupplier.trim() || stockInTarget.supplierName,
        costPerUnit: stockInCost ? Number(stockInCost) : undefined,
        note: stockInNote.trim() || undefined,
        actorName,
      });
      onNotice(`${stockInTarget.name}: +${stockInQty} ${stockInTarget.unit} kirim qilindi`);
      setStockInTarget(null);
      setStockInNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeProduct || busy) return;
    setBusy(true);
    try {
      await saveProduct(restaurant, {
        id: recipeProduct.id,
        categoryId: recipeProduct.categoryId,
        name: recipeProduct.name,
        description: recipeProduct.description,
        price: recipeProduct.price,
        discountPrice: recipeProduct.discountPrice,
        imageUrl: recipeProduct.imageUrl,
        prepMinutes: recipeProduct.prepMinutes,
        stationId: recipeProduct.stationId,
        available: recipeProduct.available,
        active: recipeProduct.active,
        popular: recipeProduct.popular,
        modifiers: recipeProduct.modifiers || [],
        recipe: recipeDraft.filter((r) => r.ingredientId && r.qty > 0),
      });
      onNotice(`${recipeProduct.name} retsepti saqlandi`);
      setRecipeProduct(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Jami masalliqlar</p>
          <p className="font-mono-num text-2xl font-bold mt-1">{ingredients.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Kam qolganlar</p>
          <p
            className={`font-mono-num text-2xl font-bold mt-1 ${
              lowStockCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {lowStockCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Bugungi kirimlar</p>
          <p className="font-mono-num text-2xl font-bold text-[#254432] mt-1">
            {todayStats.inCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Buyurtma sarflari (bugun)</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {todayStats.outCount}
          </p>
        </div>
      </div>

      {/* Warehouse Stock Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Do‘konga kirgan masalliqlar va ombor qoldig‘i
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Masalliqlar kirimi qayd etiladi va buyurtma tushganda retsept bo‘yicha avtomatik
              kamayadi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Masalliq qidirish..."
                className="h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs w-52"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setIngModal({
                  name: '',
                  unit: 'dona',
                  stockQty: 100,
                  minStockQty: 20,
                  supplierName: '',
                })
              }
              className="h-9 px-3.5 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Masalliq qo‘shish
            </button>
          </div>
        </div>

        {filteredIngredients.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
            Hali masalliqlar ro‘yxati bo‘sh. Masalliq qo‘shib kirimni qayd eting.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Masalliq nomi</th>
                  <th className="py-3 px-4 font-semibold">Yetkazib beruvchi</th>
                  <th className="py-3 px-4 font-semibold text-right">Joriy qoldiq</th>
                  <th className="py-3 px-4 font-semibold text-right">Min. me’yor</th>
                  <th className="py-3 px-4 font-semibold text-right">1 birlik narxi</th>
                  <th className="py-3 px-4 font-semibold text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredIngredients.map((ing) => {
                  const isLow = ing.stockQty <= ing.minStockQty;
                  return (
                    <tr key={ing.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{ing.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {ing.supplierName || '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold ${
                          ing.stockQty <= 0
                            ? 'text-red-700'
                            : isLow
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {ing.stockQty} {INGREDIENT_UNIT_LABELS[ing.unit]}
                        {isLow && (
                          <span className="block text-[11px] font-medium">
                            {ing.stockQty <= 0 ? 'Tugagan' : 'Kam qoldi'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-500">
                        {ing.minStockQty} {INGREDIENT_UNIT_LABELS[ing.unit]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600">
                        {ing.costPerUnit ? formatUzs(ing.costPerUnit) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setStockInTarget(ing);
                              setStockInQty(ing.unit === 'g' || ing.unit === 'ml' ? 1000 : 50);
                              setStockInSupplier(ing.supplierName || '');
                              setStockInCost(ing.costPerUnit ? String(ing.costPerUnit) : '');
                              setStockInNote('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EDF4EB] border border-[#C9DEC6] text-[#254432] text-xs font-semibold hover:bg-[#DCE9D8] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <PackagePlus className="w-3.5 h-3.5" /> + Kirim
                          </button>
                          <button
                            type="button"
                            onClick={() => setIngModal(ing)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Tahrir
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteIngredient(restaurant.id, ing.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            O‘chirish
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Product Recipes Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Mahsulot masalliqlari (Retseptlar)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Har bir taomga ishlatiladigan masalliqlarni belgilang — masalan, Hot-dog uchun 2 dona
            sosiska, 5 g bodring.
          </p>
        </div>

        {products.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Hali menyuda mahsulotlar mavjud emas.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {products.map((p) => {
              const cat = categories.find((c) => c.id === p.categoryId);
              const recipe = p.recipe || [];
              return (
                <div
                  key={p.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-bold text-slate-900">{p.name}</span>
                      <span className="text-xs text-slate-400">
                        {cat?.name || 'Turkum'} · {p.prepMinutes} daq
                      </span>
                    </div>
                    {recipe.length === 0 ? (
                      <p className="text-xs text-slate-400 mt-0.5">
                        Masalliq tarkibi biriktirilmagan
                      </p>
                    ) : (
                      <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                        {recipe
                          .map((r) => `${r.ingredientName}: ${r.qty} ${r.unit}`)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={ingredients.length === 0}
                    onClick={() => openRecipeModal(p)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                  >
                    Retseptni sozlash
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Stock Movement Log */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Kirim va sarf jurnali</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Do‘konga kirim qilingan partiyalar va buyurtmalarga ketgan sarflar tarixi
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Barchasi'],
                ['in', 'Kirimlar'],
                ['out', 'Buyurtma sarflari'],
                ['adjust', 'Tahrirlar'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMovementFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  movementFilter === k
                    ? 'bg-[#254432] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {filteredMovements.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            Tanlangan filtr bo‘yicha harakatlar yo‘q.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Vaqt</th>
                  <th className="py-2.5 px-3 font-semibold">Masalliq</th>
                  <th className="py-2.5 px-3 font-semibold">Turi</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Miqdor</th>
                  <th className="py-2.5 px-3 font-semibold">Izoh / Buyurtma</th>
                  <th className="py-2.5 px-3 font-semibold">Mas’ul</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                      {formatTimestampDateTime(m.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">{m.ingredientName}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {m.type === 'in' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <ArrowDownLeft className="w-3.5 h-3.5" /> Kirim
                        </span>
                      ) : m.type === 'out' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <ArrowUpRight className="w-3.5 h-3.5" /> Sarf
                        </span>
                      ) : (
                        <span className="font-semibold text-amber-700">Tahrir</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-num font-bold whitespace-nowrap ${
                        m.type === 'in'
                          ? 'text-emerald-700'
                          : m.type === 'out'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {m.type === 'in' ? '+' : m.type === 'out' ? '-' : ''}
                      {m.qty} {m.unit}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {m.orderNumber ? `${m.orderNumber} · ` : ''}
                      {m.note || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{m.actorName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Ingredient Create/Edit Modal */}
      {ingModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                {ingModal.id ? 'Masalliqni tahrirlash' : 'Yangi masalliq qo‘shish'}
              </h3>
              <button
                type="button"
                onClick={() => setIngModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveIngredient} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Masalliq nomi
                </label>
                <input
                  required
                  value={ingModal.name || ''}
                  onChange={(e) => setIngModal({ ...ingModal, name: e.target.value })}
                  placeholder="Masalan: Lavash xamiri, Sosiska, Bodring"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    O‘lchov birligi
                  </label>
                  <select
                    value={ingModal.unit || 'dona'}
                    onChange={(e) =>
                      setIngModal({ ...ingModal, unit: e.target.value as IngredientUnit })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {INGREDIENT_UNIT_LABELS[u]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Qoldiq miqdori
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={ingModal.stockQty ?? 0}
                    onChange={(e) =>
                      setIngModal({ ...ingModal, stockQty: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Minimal ogohlantirish
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={ingModal.minStockQty ?? 10}
                    onChange={(e) =>
                      setIngModal({ ...ingModal, minStockQty: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    1 birlik narxi (so‘m)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={ingModal.costPerUnit ?? ''}
                    onChange={(e) =>
                      setIngModal({
                        ...ingModal,
                        costPerUnit: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="Ixtiyoriy"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Yetkazib beruvchi / Do‘kon
                </label>
                <input
                  value={ingModal.supplierName || ''}
                  onChange={(e) => setIngModal({ ...ingModal, supplierName: e.target.value })}
                  placeholder="Masalan: Toshkent Non"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
              >
                {busy ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Stock-In Modal */}
      {stockInTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                Do‘konga kirim · {stockInTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setStockInTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 font-mono-num">
              Hozirgi qoldiq: {stockInTarget.stockQty} {stockInTarget.unit}
            </p>
            <form onSubmit={handleStockInSubmit} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kirim miqdori ({stockInTarget.unit}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={stockInQty}
                  onChange={(e) => setStockInQty(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Yetkazib beruvchi
                </label>
                <input
                  value={stockInSupplier}
                  onChange={(e) => setStockInSupplier(e.target.value)}
                  placeholder="Masalan: Fermer Go‘sht"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Yangilangan narx (1 {stockInTarget.unit}, ixtiyoriy)
                </label>
                <input
                  type="number"
                  min={0}
                  value={stockInCost}
                  onChange={(e) => setStockInCost(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Izoh</label>
                <input
                  value={stockInNote}
                  onChange={(e) => setStockInNote(e.target.value)}
                  placeholder="Masalan: Ertalabki yetkazma #12"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
              >
                {busy ? 'Saqlanmoqda...' : 'Kirimni tasdiqlash'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Recipe Builder Modal */}
      {recipeProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                Retsept · {recipeProduct.name}
              </h3>
              <button
                type="button"
                onClick={() => setRecipeProduct(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              1 porsiya {recipeProduct.name} tayyorlanganda ombordan avtomatik ayiriladigan
              masalliqlarni kiriting.
            </p>
            <form onSubmit={handleSaveRecipe} className="space-y-3">
              {recipeDraft.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={row.ingredientId}
                    onChange={(e) => {
                      const ing = ingredients.find((x) => x.id === e.target.value);
                      if (!ing) return;
                      const next = [...recipeDraft];
                      next[idx] = {
                        ...row,
                        ingredientId: ing.id,
                        ingredientName: ing.name,
                        unit: ing.unit,
                      };
                      setRecipeDraft(next);
                    }}
                    className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    {ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={row.qty}
                    onChange={(e) => {
                      const next = [...recipeDraft];
                      next[idx] = { ...row, qty: Number(e.target.value) };
                      setRecipeDraft(next);
                    }}
                    className="w-24 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono-num"
                  />
                  <span className="text-xs text-slate-500 w-12 shrink-0">{row.unit}</span>
                  <button
                    type="button"
                    onClick={() => setRecipeDraft(recipeDraft.filter((_, i) => i !== idx))}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() => {
                  const first = ingredients[0];
                  if (!first) return;
                  setRecipeDraft([
                    ...recipeDraft,
                    {
                      ingredientId: first.id,
                      ingredientName: first.name,
                      qty: 1,
                      unit: first.unit,
                    },
                  ]);
                }}
                className="w-full h-9 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-[#254432] hover:bg-slate-50"
              >
                + Masalliq qo‘shish
              </button>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#254432] text-white text-sm font-bold"
              >
                {busy ? 'Saqlanmoqda...' : 'Retseptni saqlash'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
