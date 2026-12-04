import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  MinusCircle,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteIngredient,
  saveIngredient,
  saveProduct,
  stockInIngredient,
  stockOutIngredient,
} from '../../lib/foodService';
import { ConfirmDialog } from '../ConfirmDialog';
import {
  formatTimestampDateTime,
  formatUzs,
  INGREDIENT_UNIT_LABELS,
  toTimestampMillis,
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

type StockFilter = 'all' | 'low' | 'out' | 'ok';
type RecipeFilter = 'all' | 'with' | 'without' | 'shortage';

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
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilter>('all');
  const [movementFilter, setMovementFilter] = useState<'all' | 'in' | 'out' | 'restore' | 'adjust'>('all');

  const [ingModal, setIngModal] = useState<Partial<Ingredient> | null>(null);
  const [stockInTarget, setStockInTarget] = useState<Ingredient | null>(null);
  const [stockInQty, setStockInQty] = useState<number>(50);
  const [stockInSupplier, setStockInSupplier] = useState('');
  const [stockInCost, setStockInCost] = useState<string>('');
  const [stockInNote, setStockInNote] = useState('');

  const [stockOutTarget, setStockOutTarget] = useState<Ingredient | null>(null);
  const [stockOutQty, setStockOutQty] = useState<number>(1);
  const [stockOutNote, setStockOutNote] = useState('');

  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<ProductIngredientItem[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null);
  const [busy, setBusy] = useState(false);

  const ingredientById = useMemo(() => {
    const map = new Map<string, Ingredient>();
    ingredients.forEach((i) => map.set(i.id, i));
    return map;
  }, [ingredients]);

  const ingredientYieldsMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{ productId: string; productName: string; qtyPerUnit: number; maxPortions: number }>
    >();
    for (const ing of ingredients) {
      if (Array.isArray(ing.yields) && ing.yields.length > 0) {
        map.set(ing.id, ing.yields);
        continue;
      }
      const list: Array<{
        productId: string;
        productName: string;
        qtyPerUnit: number;
        maxPortions: number;
      }> = [];
      for (const p of products) {
        const match = (p.recipe || []).find((r) => r.ingredientId === ing.id && r.qty > 0);
        if (match) {
          list.push({
            productId: p.id,
            productName: p.name,
            qtyPerUnit: match.qty,
            maxPortions: Math.floor((Math.max(0, ing.stockQty) + 1e-9) / match.qty),
          });
        }
      }
      map.set(ing.id, list);
    }
    return map;
  }, [ingredients, products]);

  const getIngStatus = (ing: Ingredient): 'ok' | 'low' | 'out' => {
    if (ing.status === 'ok' || ing.status === 'low' || ing.status === 'out') {
      return ing.status;
    }
    const yields = ingredientYieldsMap.get(ing.id) || [];
    if (ing.stockQty <= 0 || yields.some((y) => y.maxPortions <= 0)) {
      return 'out';
    }
    if (ing.stockQty <= ing.minStockQty) {
      return 'low';
    }
    return 'ok';
  };

  const stockStats = useMemo(() => {
    let outCount = 0;
    let lowOnlyCount = 0;
    let okCount = 0;
    let totalValue = 0;
    const lowOrOutList: Ingredient[] = [];

    for (const ing of ingredients) {
      if (ing.costPerUnit && ing.stockQty > 0) {
        totalValue += ing.costPerUnit * ing.stockQty;
      }
      const st = getIngStatus(ing);
      if (st === 'out') {
        outCount += 1;
        lowOrOutList.push(ing);
      } else if (st === 'low') {
        lowOnlyCount += 1;
        lowOrOutList.push(ing);
      } else {
        okCount += 1;
      }
    }

    lowOrOutList.sort((a, b) => {
      const sa = getIngStatus(a) === 'out' ? 0 : 1;
      const sb = getIngStatus(b) === 'out' ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a.stockQty - b.stockQty;
    });

    return {
      outCount,
      lowOnlyCount,
      lowOrOutCount: outCount + lowOnlyCount,
      okCount,
      totalValue: Math.round(totalValue),
      lowOrOutList,
    };
  }, [ingredients, ingredientYieldsMap]);

  const todayStats = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    let inCount = 0;
    let outCount = 0;
    stockMovements.forEach((m) => {
      const ts = toTimestampMillis(m.createdAt);
      if (ts >= startMs) {
        if (m.type === 'in' || m.type === 'restore') inCount += 1;
        if (m.type === 'out') outCount += 1;
      }
    });
    return { inCount, outCount };
  }, [stockMovements]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((i) => {
      const st = getIngStatus(i);
      if (stockFilter === 'out' && st !== 'out') return false;
      if (stockFilter === 'low' && st !== 'low') return false;
      if (stockFilter === 'ok' && st !== 'ok') return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) || (i.supplierName || '').toLowerCase().includes(q)
      );
    });
  }, [ingredients, search, stockFilter, ingredientYieldsMap]);

  const productCapacityRows = useMemo(() => {
    return products.map((p) => {
      const recipe = p.recipe || [];
      let maxPortions: number | null = null;
      let limitingIngredient: { name: string; stockQty: number; unit: string } | null = null;
      let hasLowIngredient = false;

      if (recipe.length > 0) {
        let minPossible = Infinity;
        for (const rec of recipe) {
          const ing = ingredientById.get(rec.ingredientId);
          const available = ing ? Math.max(0, ing.stockQty) : 0;
          const possible = rec.qty > 0 ? Math.floor(available / rec.qty) : 0;
          if (ing && ing.stockQty <= ing.minStockQty) {
            hasLowIngredient = true;
          }
          if (possible < minPossible) {
            minPossible = possible;
            limitingIngredient = {
              name: ing?.name || rec.ingredientName,
              stockQty: available,
              unit: ing?.unit || rec.unit,
            };
          }
        }
        maxPortions = minPossible === Infinity ? 0 : minPossible;
      }

      return {
        product: p,
        recipe,
        maxPortions,
        limitingIngredient,
        hasShortage: recipe.length > 0 && (maxPortions === 0 || hasLowIngredient),
      };
    });
  }, [products, ingredientById]);

  const recipeCounts = useMemo(() => {
    const withCount = productCapacityRows.filter((r) => r.recipe.length > 0).length;
    const withoutCount = productCapacityRows.length - withCount;
    const shortageCount = productCapacityRows.filter((r) => r.hasShortage).length;
    return { withCount, withoutCount, shortageCount };
  }, [productCapacityRows]);

  const filteredRecipeRows = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return productCapacityRows.filter((row) => {
      if (recipeFilter === 'with' && row.recipe.length === 0) return false;
      if (recipeFilter === 'without' && row.recipe.length > 0) return false;
      if (recipeFilter === 'shortage' && !row.hasShortage) return false;
      if (!q) return true;
      return (
        row.product.name.toLowerCase().includes(q) ||
        row.recipe.some((r) => r.ingredientName.toLowerCase().includes(q))
      );
    });
  }, [productCapacityRows, recipeFilter, recipeSearch]);

  const filteredMovements = useMemo(() => {
    if (movementFilter === 'all') return stockMovements;
    return stockMovements.filter((m) => m.type === movementFilter);
  }, [stockMovements, movementFilter]);

  const openStockInModal = (ing: Ingredient, suggestedQty?: number) => {
    const fallbackQty = ing.unit === 'g' || ing.unit === 'ml' ? 1000 : 50;
    const deficit = Math.max(0, Math.ceil((ing.minStockQty * 2 - ing.stockQty) * 100) / 100);
    setStockInTarget(ing);
    setStockInQty(
      suggestedQty ?? (deficit > 0 ? deficit : fallbackQty),
    );
    setStockInSupplier(ing.supplierName || '');
    setStockInCost(ing.costPerUnit ? String(ing.costPerUnit) : '');
    setStockInNote('');
  };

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

  const handleStockOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockOutTarget || busy || stockOutQty <= 0) return;
    setBusy(true);
    try {
      await stockOutIngredient(restaurant, stockOutTarget.id, {
        qty: stockOutQty,
        note: stockOutNote.trim() || undefined,
        actorName,
      });
      onNotice(`${stockOutTarget.name}: -${stockOutQty} ${stockOutTarget.unit} hisobdan chiqarildi`);
      setStockOutTarget(null);
      setStockOutNote('');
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
        isManualAvailable:
          recipeProduct.isManualAvailable !== undefined
            ? recipeProduct.isManualAvailable
            : recipeProduct.available,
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

  const liveRecipeMaxPortions = useMemo(() => {
    const valid = recipeDraft.filter((r) => r.ingredientId && r.qty > 0);
    if (!valid.length) return null;
    let min = Infinity;
    valid.forEach((r) => {
      const ing = ingredientById.get(r.ingredientId);
      const avail = ing ? Math.max(0, ing.stockQty) : 0;
      const p = Math.floor(avail / r.qty);
      if (p < min) min = p;
    });
    return min === Infinity ? 0 : min;
  }, [recipeDraft, ingredientById]);

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Ombordagi masalliqlar</p>
          <p className="font-mono-num text-2xl font-bold mt-1">{ingredients.length} xil</p>
          <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {stockStats.totalValue > 0
              ? `Qiymat: ${formatUzs(stockStats.totalValue)}`
              : `${stockStats.okCount} ta yetarli`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Kam qolgan / Tugagan</p>
          <p
            className={`font-mono-num text-2xl font-bold mt-1 ${
              stockStats.outCount > 0
                ? 'text-red-700'
                : stockStats.lowOnlyCount > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {stockStats.lowOrOutCount} ta
          </p>
          <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {stockStats.outCount} tugagan · {stockStats.lowOnlyCount} kam qoldi
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Bugungi kirimlar</p>
          <p className="font-mono-num text-2xl font-bold text-[#254432] mt-1">
            {todayStats.inCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Do‘kon va yetkazmalar</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Buyurtma sarflari (bugun)</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {todayStats.outCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Avtomatik ayirilgan</p>
        </div>
      </div>

      {/* Low Stock & Out-of-Stock Alert Section */}
      {ingredients.length > 0 && (
        <section
          className={`rounded-xl border p-5 space-y-3 ${
            stockStats.lowOrOutCount > 0
              ? 'bg-amber-50/60 border-amber-300'
              : 'bg-emerald-50/50 border-emerald-200'
          }`}
        >
          {stockStats.lowOrOutCount === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-sm font-bold">
                    Ombordagi barcha masalliqlar yetarli darajada
                  </p>
                  <p className="text-xs text-emerald-800">
                    Hozircha minimal me’yordan past yoki tugagan masalliqlar yo‘q.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono-num font-bold text-emerald-800">
                {ingredients.length} / {ingredients.length} me’yorda
              </span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-slate-900">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                  <div>
                    <h2 className="text-sm font-bold">
                      Nimadan kam qoldi va zudlik bilan olish kerak ({stockStats.lowOrOutCount} ta)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Quyidagi masalliqlar tugagan yoki minimal me’yorga tushib qolgan — 1 bosishda
                      kirim qiling.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {stockStats.lowOrOutList.map((ing) => {
                  const st = getIngStatus(ing);
                  const isOut = st === 'out';
                  const unitLabel = INGREDIENT_UNIT_LABELS[ing.unit];
                  const yields = ingredientYieldsMap.get(ing.id) || [];
                  const blockedProducts = yields.filter((y) => y.maxPortions <= 0).map((y) => y.productName);
                  const recommended = Math.max(
                    ing.unit === 'g' || ing.unit === 'ml' ? 500 : 10,
                    Math.ceil((ing.minStockQty * 2 - ing.stockQty) * 100) / 100,
                  );

                  return (
                    <div
                      key={ing.id}
                      className={`p-3.5 rounded-xl bg-white border flex items-center justify-between gap-3 ${
                        isOut ? 'border-red-300' : 'border-amber-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {ing.name}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              isOut ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {isOut
                              ? ing.stockQty <= 0
                                ? 'Tugagan'
                                : '1 porsiyaga yetmaydi'
                              : 'Kam qoldi'}
                          </span>
                        </div>
                        <p className="text-xs font-mono-num text-slate-600 mt-0.5">
                          Qoldi:{' '}
                          <strong className={isOut ? 'text-red-700' : 'text-amber-800'}>
                            {ing.stockQty} {unitLabel}
                          </strong>{' '}
                          · Me’yor: {ing.minStockQty} {unitLabel}
                        </p>
                        {blockedProducts.length > 0 && (
                          <p className="text-[11px] font-semibold text-red-700 mt-0.5 truncate">
                            To‘xtatilgan taomlar: {blockedProducts.join(', ')}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => openStockInModal(ing, recommended)}
                        className="px-3 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <PackagePlus className="w-3.5 h-3.5" /> +{recommended} {unitLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Warehouse Stock Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Omborda nimalar bor va qancha qoldi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Barcha masalliqlar qoldig‘i, minimal me’yor chegarasi va buyurtmadan avtomatik sarf
              nazorati.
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

        {/* Stock Status Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', `Barchasi (${ingredients.length})`],
              ['low', `Kam qolgan (${stockStats.lowOnlyCount})`],
              ['out', `Tugagan (${stockStats.outCount})`],
              ['ok', `Yetarli (${stockStats.okCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStockFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                stockFilter === key
                  ? 'bg-[#254432] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredIngredients.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
            {ingredients.length === 0
              ? 'Hali omborda masalliqlar yo‘q. Masalliq qo‘shib kirimni qayd eting.'
              : 'Tanlangan filtr yoki qidiruv bo‘yicha masalliq topilmadi.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Masalliq nomi</th>
                  <th className="py-3 px-4 font-semibold">Holat</th>
                  <th className="py-3 px-4 font-semibold">Qoldiq darajasi</th>
                  <th className="py-3 px-4 font-semibold text-right">Joriy qoldiq</th>
                  <th className="py-3 px-4 font-semibold">Nechta tayyorlashga yetadi</th>
                  <th className="py-3 px-4 font-semibold text-right">Min. me’yor</th>
                  <th className="py-3 px-4 font-semibold text-right">Narx / Qiymat</th>
                  <th className="py-3 px-4 font-semibold text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredIngredients.map((ing) => {
                  const st = getIngStatus(ing);
                  const isOut = st === 'out';
                  const isLow = st === 'low';
                  const yields = ingredientYieldsMap.get(ing.id) || [];
                  const scaleBase = Math.max(ing.minStockQty * 2, ing.stockQty, 1);
                  const fillPct = Math.max(0, Math.min(100, Math.round((ing.stockQty / scaleBase) * 100)));
                  const totalWorth =
                    ing.costPerUnit && ing.stockQty > 0 ? ing.costPerUnit * ing.stockQty : 0;

                  return (
                    <tr
                      key={ing.id}
                      className={
                        isOut
                          ? 'bg-red-50/40 hover:bg-red-50/70'
                          : isLow
                            ? 'bg-amber-50/40 hover:bg-amber-50/70'
                            : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{ing.name}</p>
                        <p className="text-xs text-slate-500">{ing.supplierName || '—'}</p>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold ${
                            isOut
                              ? 'text-red-700'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                          }`}
                        >
                          {isOut
                            ? ing.stockQty <= 0
                              ? 'Tugagan'
                              : 'Yetmaydi'
                            : isLow
                              ? 'Kam qoldi'
                              : 'Yetarli'}
                        </span>
                      </td>

                      <td className="py-3 px-4 min-w-[120px]">
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isOut
                                ? 'bg-red-600'
                                : isLow
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-600'
                            }`}
                            style={{ width: `${Math.max(ing.stockQty <= 0 ? 0 : 6, fillPct)}%` }}
                          />
                        </div>
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                          isOut
                            ? 'text-red-700'
                            : isLow
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {ing.stockQty} {INGREDIENT_UNIT_LABELS[ing.unit]}
                      </td>

                      <td className="py-3 px-4 text-xs font-mono-num min-w-[180px]">
                        {yields.length === 0 ? (
                          <span className="text-slate-400">Retseptga biriktirilmagan</span>
                        ) : (
                          <div className="space-y-0.5">
                            {yields.slice(0, 3).map((y) => (
                              <p
                                key={y.productId}
                                className={
                                  y.maxPortions <= 0
                                    ? 'text-red-700 font-bold'
                                    : y.maxPortions <= 10
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-slate-700'
                                }
                              >
                                {y.maxPortions <= 0
                                  ? `0 ta ${y.productName} (yetmaydi)`
                                  : `~${y.maxPortions} ta ${y.productName}`}
                              </p>
                            ))}
                            {yields.length > 3 && (
                              <p className="text-[11px] text-slate-400">
                                +{yields.length - 3} ta boshqa taom
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-500 whitespace-nowrap">
                        {ing.minStockQty} {INGREDIENT_UNIT_LABELS[ing.unit]}
                      </td>

                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        {ing.costPerUnit ? (
                          <div>
                            <p>{formatUzs(ing.costPerUnit)}</p>
                            {totalWorth > 0 && (
                              <p className="text-[11px] text-slate-400">
                                Jami: {formatUzs(totalWorth)}
                              </p>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openStockInModal(ing)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EDF4EB] border border-[#C9DEC6] text-[#254432] text-xs font-semibold hover:bg-[#DCE9D8] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <PackagePlus className="w-3.5 h-3.5" /> + Kirim
                          </button>
                          <button
                            type="button"
                            disabled={ing.stockQty <= 0}
                            onClick={() => {
                              setStockOutTarget(ing);
                              setStockOutQty(ing.unit === 'g' || ing.unit === 'ml' ? 50 : 1);
                              setStockOutNote('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                            title="Ombordan chiqim / hisobdan chiqarish"
                          >
                            <MinusCircle className="w-3.5 h-3.5" /> Sarf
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
                            onClick={() => setDeleteTarget(ing)}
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

      {/* Product Recipes & Production Capacity Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Mahsulot tarkibi (Retseptlar) va tayyorlash imkoniyati
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Har bir taomga (lavash, hot-dog va h.k.) tarkibiy masalliqlarni biriktiring —
              buyurtma tushganda ombordan avtomatik kamayadi.
            </p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={recipeSearch}
              onChange={(e) => setRecipeSearch(e.target.value)}
              placeholder="Taom yoki masalliq..."
              className="h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs w-52"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', `Barchasi (${products.length})`],
              ['with', `Retseptli (${recipeCounts.withCount})`],
              ['without', `Retseptsiz (${recipeCounts.withoutCount})`],
              ['shortage', `Masalliq yetishmaydi (${recipeCounts.shortageCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRecipeFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                recipeFilter === key
                  ? 'bg-[#254432] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredRecipeRows.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-xl">
            {products.length === 0
              ? 'Hali menyuda mahsulotlar mavjud emas.'
              : 'Tanlangan filtr bo‘yicha mahsulotlar topilmadi.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredRecipeRows.map(({ product: p, recipe, maxPortions, limitingIngredient }) => {
              const cat = categories.find((c) => c.id === p.categoryId);
              return (
                <div
                  key={p.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="text-sm font-bold text-slate-900">{p.name}</span>
                      <span className="text-xs text-slate-400">
                        {cat?.name || 'Turkum'} · {p.prepMinutes} daq
                      </span>
                      {maxPortions !== null && (
                        <span
                          className={`text-xs font-mono-num font-bold ${
                            maxPortions === 0
                              ? 'text-red-700'
                              : maxPortions <= 10
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {maxPortions === 0
                            ? `Tayyorlab bo‘lmaydi (${limitingIngredient?.name || 'masalliq'} tugagan)`
                            : `~${maxPortions} porsiyaga yetadi`}
                        </span>
                      )}
                    </div>

                    {recipe.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Masalliq tarkibi biriktirilmagan (buyurtmada ombordan ayirilmaydi)
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-mono-num">
                        {recipe.map((r, i) => {
                          const liveIng = ingredientById.get(r.ingredientId);
                          const isOut = !liveIng || liveIng.stockQty <= 0;
                          const isLow = liveIng && liveIng.stockQty > 0 && liveIng.stockQty <= liveIng.minStockQty;
                          return (
                            <span
                              key={`${r.ingredientId}-${i}`}
                              className={
                                isOut
                                  ? 'text-red-700 font-semibold'
                                  : isLow
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-slate-600'
                              }
                            >
                              {r.ingredientName}: {r.qty} {r.unit}
                              {liveIng ? ` (omborda ${liveIng.stockQty} ${liveIng.unit})` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (ingredients.length === 0) {
                        setIngModal({
                          name: '',
                          unit: 'dona',
                          stockQty: 100,
                          minStockQty: 20,
                          supplierName: '',
                        });
                        onNotice('Avval omborga masalliq qo‘shing');
                        return;
                      }
                      openRecipeModal(p);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {recipe.length > 0 ? 'Retseptni tahrirlash' : '+ Tarkib biriktirish'}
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
              Do‘konga kirimlar, buyurtma berilganda avtomatik ayirilishlar va bekor qilingan
              qaytarmalar tarixi
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Barchasi'],
                ['in', 'Kirimlar'],
                ['out', 'Sarflar'],
                ['restore', 'Qaytarilganlar'],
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
                      ) : m.type === 'restore' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#254432]">
                          <ArrowDownLeft className="w-3.5 h-3.5" /> Qaytarildi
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
                        m.type === 'in' || m.type === 'restore'
                          ? 'text-emerald-700'
                          : m.type === 'out'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {m.type === 'in' || m.type === 'restore' ? '+' : m.type === 'out' ? '-' : ''}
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
                  placeholder="Masalan: Lavash xamiri, Sosiska, Bodring, Sous"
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
                    min={0}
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
              Hozirgi qoldiq: {stockInTarget.stockQty} {stockInTarget.unit} · Min. me’yor:{' '}
              {stockInTarget.minStockQty} {stockInTarget.unit}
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

      {/* Manual Stock-Out / Wastage Modal */}
      {stockOutTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                Ombordan chiqim · {stockOutTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setStockOutTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 font-mono-num">
              Mavjud qoldiq: {stockOutTarget.stockQty} {stockOutTarget.unit}
            </p>
            <form onSubmit={handleStockOutSubmit} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Chiqim miqdori ({stockOutTarget.unit}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={Math.max(0.01, stockOutTarget.stockQty)}
                  required
                  value={stockOutQty}
                  onChange={(e) => setStockOutQty(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sabab / Izoh</label>
                <input
                  value={stockOutNote}
                  onChange={(e) => setStockOutNote(e.target.value)}
                  placeholder="Masalan: Yaroqsiz holatga keldi yoki oshxonaga berildi"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-red-700 text-white font-bold hover:bg-red-800"
              >
                {busy ? 'Saqlanmoqda...' : 'Ombordan kamaytirish'}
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                1 porsiya {recipeProduct.name} tayyorlanganda ombordan avtomatik ayiriladigan
                masalliqlar:
              </span>
              {liveRecipeMaxPortions !== null && (
                <span className="font-mono-num font-bold text-[#254432]">
                  Qoldiq ~{liveRecipeMaxPortions} ta porsiyaga yetadi
                </span>
              )}
            </div>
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
                        {ing.name} (omborda: {ing.stockQty} {ing.unit})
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
                  const unused =
                    ingredients.find(
                      (i) => !recipeDraft.some((d) => d.ingredientId === i.id),
                    ) || ingredients[0];
                  if (!unused) return;
                  setRecipeDraft([
                    ...recipeDraft,
                    {
                      ingredientId: unused.id,
                      ingredientName: unused.name,
                      qty: 1,
                      unit: unused.unit,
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Masalliqni o‘chirish"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” masallig‘i ombordan butunlay o‘chiriladi. Agar retseptlarda ishlatilgan bo‘lsa, ularni ham tekshiring.`
            : ''
        }
        confirmLabel="Ha, o‘chirish"
        busyLabel="O‘chirilmoqda..."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          await deleteIngredient(restaurant.id, target.id);
          setDeleteTarget(null);
          onNotice(`“${target.name}” ombordan o‘chirildi`);
        }}
      />
    </div>
  );
}
