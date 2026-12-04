export const DEFAULT_DELIVERY_FEE = 12000;

export interface CatalogModifier {
  id: string;
  name: string;
  price: number;
}

export interface CatalogProduct {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  price: number;
  discountPrice?: number;
  prepMinutes?: number;
  stationId?: string;
  available?: boolean;
  active?: boolean;
  isOrderable?: boolean;
  isOutOfStockByRecipe?: boolean;
  maxProducibleCount?: number | null;
  blockingIngredients?: string[];
  modifiers?: CatalogModifier[];
  recipe?: Array<{
    ingredientId: string;
    ingredientName?: string;
    qty: number;
    unit?: string;
  }>;
}

export interface CatalogCategory {
  id: string;
  restaurantId: string;
  name: string;
  active?: boolean;
}

export interface CatalogTable {
  id: string;
  restaurantId: string;
  number: string;
  name: string;
  active?: boolean;
}

export interface ValidatedOrderItemResult {
  productId: string;
  categoryId: string;
  name: string;
  unitPrice: number;
  qty: number;
  modifiers: CatalogModifier[];
  note?: string;
  prepMinutes: number;
  stationId?: string;
  recipe: Array<{
    ingredientId: string;
    ingredientName: string;
    qty: number;
    unit: string;
  }>;
}

export function cleanText(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function isValidIdempotencyKey(key: string): boolean {
  return /^[a-zA-Z0-9_-]{6,128}$/.test(key);
}

export function resolveDeliveryFee(rawFee: unknown): number {
  if (typeof rawFee === 'number' && Number.isFinite(rawFee) && rawFee >= 0) {
    return Math.round(rawFee);
  }
  return DEFAULT_DELIVERY_FEE;
}

export function resolveCatalogBasePrice(product: {
  price: unknown;
  discountPrice?: unknown;
}): number {
  const base = Number(product.price);
  if (!Number.isFinite(base) || base < 0) {
    throw new Error('Mahsulot narxi noto‘g‘ri.');
  }
  const roundedBase = Math.round(base);
  const disc = Number(product.discountPrice);
  if (Number.isFinite(disc) && disc > 0 && disc < roundedBase) {
    return Math.round(disc);
  }
  return roundedBase;
}

export function validateOrderContext(params: {
  allowStaffSource: boolean;
  restaurant: {
    isOpen: boolean;
    paused: boolean;
    deliveryFee?: number;
  };
  body: Record<string, unknown>;
  tables: CatalogTable[];
}): {
  source: 'QR' | 'ONLAYN' | 'OFITSIANT' | 'KASSA';
  orderType: 'dine_in' | 'pickup' | 'delivery';
  tableId?: string;
  tableNumber?: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress?: string;
  paymentMethod: 'cash' | 'card' | 'online';
  note?: string;
  idempotencyKey?: string;
  deliveryFee: number;
} {
  const { allowStaffSource, restaurant, body, tables } = params;

  if (restaurant.paused) {
    throw new Error('Restoran vaqtincha bloklangan.');
  }
  if (!allowStaffSource && !restaurant.isOpen) {
    throw new Error('Restoran hozirda buyurtma qabul qilish uchun yopiq.');
  }

  let idempotencyKey: string | undefined;
  if (body.idempotencyKey !== undefined && body.idempotencyKey !== null) {
    const rawKey = String(body.idempotencyKey).trim();
    if (rawKey.length > 0) {
      if (!isValidIdempotencyKey(rawKey)) {
        throw new Error('Noto‘g‘ri idempotencyKey formati.');
      }
      idempotencyKey = rawKey;
    }
  }

  const rawSource = cleanText(body.source, 20);
  const source: 'QR' | 'ONLAYN' | 'OFITSIANT' | 'KASSA' =
    allowStaffSource && ['QR', 'ONLAYN', 'OFITSIANT', 'KASSA'].includes(rawSource)
      ? (rawSource as 'QR' | 'ONLAYN' | 'OFITSIANT' | 'KASSA')
      : ['QR', 'ONLAYN'].includes(rawSource)
        ? (rawSource as 'QR' | 'ONLAYN')
        : 'ONLAYN';

  const rawOrderType = cleanText(body.orderType, 20);
  if (!['dine_in', 'pickup', 'delivery'].includes(rawOrderType)) {
    throw new Error('Noto‘g‘ri buyurtma turi.');
  }
  const orderType = rawOrderType as 'dine_in' | 'pickup' | 'delivery';

  const rawPayment = cleanText(body.paymentMethod || 'cash', 20);
  if (!['cash', 'card', 'online'].includes(rawPayment)) {
    throw new Error('Noto‘g‘ri to‘lov usuli.');
  }
  const paymentMethod = rawPayment as 'cash' | 'card' | 'online';

  const customerName = cleanText(body.customerName || 'Mehmon', 80) || 'Mehmon';
  const rawPhone = cleanText(body.customerPhone, 30);
  const phoneDigits = rawPhone.replace(/\D/g, '');
  if (rawPhone && (phoneDigits.length < 9 || phoneDigits.length > 12)) {
    throw new Error('Telefon raqamini 9–12 ta raqam bilan kiriting.');
  }

  const rawAddr = cleanText(body.deliveryAddress, 240);
  const note = cleanText(body.note, 300) || undefined;

  let tableId: string | undefined;
  let tableNumber: string | undefined;

  if (orderType === 'dine_in') {
    const tableObj = (body.table as Record<string, unknown> | undefined) || undefined;
    const reqTableId = cleanText(tableObj?.id || body.tableId, 128);
    const reqTableNumber = cleanText(
      tableObj?.number || body.tableNumberFallback || body.tableNumber,
      12,
    );

    if (reqTableId || reqTableNumber) {
      const matched = tables.find(
        (t) =>
          (reqTableId && t.id === reqTableId) ||
          (reqTableNumber && String(t.number) === reqTableNumber),
      );
      if (!matched) {
        throw new Error('Tanlangan stol topilmadi.');
      }
      if (matched.active === false) {
        throw new Error(`${matched.number}-stol hozirda faol emas.`);
      }
      tableId = matched.id;
      tableNumber = String(matched.number);
    } else if (!allowStaffSource) {
      throw new Error('Restoranda buyurtma berish uchun faol stolni tanlang.');
    }
  } else if (orderType === 'delivery') {
    if (phoneDigits.length < 9 || phoneDigits.length > 12) {
      throw new Error('Yetkazib berish uchun telefon raqamini (9–12 raqam) kiriting.');
    }
    if (rawAddr.length < 5) {
      throw new Error('Yetkazib berish manzilini kamida 5 ta belgi bilan kiriting.');
    }
  }

  const deliveryFee = orderType === 'delivery' ? resolveDeliveryFee(restaurant.deliveryFee) : 0;

  return {
    source,
    orderType,
    ...(tableId ? { tableId } : {}),
    ...(tableNumber ? { tableNumber } : {}),
    customerName,
    ...(phoneDigits ? { customerPhone: phoneDigits } : {}),
    ...(orderType === 'delivery' ? { deliveryAddress: rawAddr } : {}),
    paymentMethod,
    ...(note ? { note } : {}),
    ...(idempotencyKey ? { idempotencyKey } : {}),
    deliveryFee,
  };
}

export function validateAndPriceOrderItems(params: {
  rawItems: unknown;
  products: CatalogProduct[];
  categories: CatalogCategory[];
  allowStaffSource: boolean;
}): {
  items: ValidatedOrderItemResult[];
  subtotal: number;
  ingredientDemand: Map<string, { demand: number; name: string; unit: string }>;
} {
  const { rawItems, products, categories, allowStaffSource } = params;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Buyurtma tarkibi bo‘sh.');
  }
  if (rawItems.length > 50) {
    throw new Error('Bir buyurtmada ko‘pi bilan 50 xil pozitsiya bo‘lishi mumkin.');
  }

  const productMap = new Map<string, CatalogProduct>();
  products.forEach((p) => productMap.set(p.id, p));
  const categoryMap = new Map<string, CatalogCategory>();
  categories.forEach((c) => categoryMap.set(c.id, c));

  const productQtyTotals = new Map<string, number>();
  const ingredientDemand = new Map<string, { demand: number; name: string; unit: string }>();
  const validatedItems: ValidatedOrderItemResult[] = [];
  let subtotal = 0;

  for (const rawEntry of rawItems) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      throw new Error('Buyurtma bandi noto‘g‘ri formatda.');
    }
    const entry = rawEntry as Record<string, unknown>;
    const prodObj =
      entry.product && typeof entry.product === 'object'
        ? (entry.product as Record<string, unknown>)
        : entry;

    const productId = cleanText(entry.productId || prodObj.id, 128);
    if (!productId) {
      throw new Error('Mahsulot identifikatori ko‘rsatilmagan.');
    }

    const rawQty = Number(entry.qty);
    if (!Number.isFinite(rawQty) || !Number.isInteger(rawQty) || rawQty < 1 || rawQty > 99) {
      throw new Error('Mahsulot miqdori 1 dan 99 gacha butun son bo‘lishi kerak.');
    }
    const itemQty = rawQty;

    const catalogProd = productMap.get(productId);
    if (!catalogProd) {
      throw new Error('Tanlangan mahsulot menyuda topilmadi.');
    }
    if (catalogProd.active === false) {
      throw new Error(`"${catalogProd.name}" menyuda faol emas.`);
    }

    const cat = categoryMap.get(catalogProd.categoryId);
    if (!allowStaffSource && (!cat || cat.active === false)) {
      throw new Error(`"${catalogProd.name}" turkumi hozirda buyurtma uchun yopiq.`);
    }

    if (catalogProd.isOrderable === false || catalogProd.available === false) {
      const blockers = Array.isArray(catalogProd.blockingIngredients)
        ? catalogProd.blockingIngredients
        : [];
      if (catalogProd.isOutOfStockByRecipe && blockers.length > 0) {
        throw new Error(
          `"${catalogProd.name}" vaqtincha tugagan (omborda yetarli emas: ${blockers.join(', ')}).`,
        );
      }
      throw new Error(`"${catalogProd.name}" hozirda buyurtma uchun mavjud emas.`);
    }

    const nextProdTotal = (productQtyTotals.get(productId) || 0) + itemQty;
    productQtyTotals.set(productId, nextProdTotal);

    if (
      typeof catalogProd.maxProducibleCount === 'number' &&
      nextProdTotal > catalogProd.maxProducibleCount
    ) {
      throw new Error(
        `"${catalogProd.name}" uchun omborda ko‘pi bilan ${catalogProd.maxProducibleCount} dona zaxira qolgan.`,
      );
    }

    // Validate modifiers strictly against catalog modifiers (ignore client prices)
    const catalogMods = Array.isArray(catalogProd.modifiers) ? catalogProd.modifiers : [];
    const catalogModMap = new Map<string, CatalogModifier>();
    catalogMods.forEach((m) => {
      if (m && m.id) catalogModMap.set(String(m.id), m);
    });

    const rawMods = entry.modifiers === undefined ? [] : entry.modifiers;
    if (!Array.isArray(rawMods) || rawMods.length > 20) {
      throw new Error('Qo‘shimchalar ro‘yxati noto‘g‘ri.');
    }

    const verifiedMods: CatalogModifier[] = [];
    const seenModIds = new Set<string>();
    let modsTotal = 0;

    for (const rawMod of rawMods) {
      const modId =
        typeof rawMod === 'string'
          ? cleanText(rawMod, 128)
          : rawMod && typeof rawMod === 'object'
            ? cleanText((rawMod as Record<string, unknown>).id, 128)
            : '';
      if (!modId) {
        throw new Error('Qo‘shimcha identifikatori noto‘g‘ri.');
      }
      const matched = catalogModMap.get(modId);
      if (!matched) {
        throw new Error(`"${catalogProd.name}" uchun tanlangan qo‘shimcha katalogda topilmadi.`);
      }
      if (seenModIds.has(matched.id)) continue;
      seenModIds.add(matched.id);

      const modPrice = Math.max(0, Math.round(Number(matched.price) || 0));
      verifiedMods.push({
        id: matched.id,
        name: cleanText(matched.name, 80),
        price: modPrice,
      });
      modsTotal += modPrice;
    }

    const basePrice = resolveCatalogBasePrice(catalogProd);
    const unitPrice = basePrice + modsTotal;
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error('Mahsulot narxini hisoblashda xatolik.');
    }
    subtotal += unitPrice * itemQty;

    const recipeList = Array.isArray(catalogProd.recipe) ? catalogProd.recipe : [];
    const cleanRecipe: ValidatedOrderItemResult['recipe'] = [];
    for (const rec of recipeList) {
      const reqPerUnit = Number(rec.qty || 0);
      if (!Number.isFinite(reqPerUnit) || reqPerUnit <= 0) continue;
      const ingId = String(rec.ingredientId);
      const ingName = String(rec.ingredientName || 'Masalliq');
      const ingUnit = String(rec.unit || '');
      cleanRecipe.push({
        ingredientId: ingId,
        ingredientName: ingName,
        qty: reqPerUnit,
        unit: ingUnit,
      });
      const prev = ingredientDemand.get(ingId);
      const addDemand = Math.round(reqPerUnit * itemQty * 100) / 100;
      ingredientDemand.set(ingId, {
        demand: Math.round(((prev?.demand || 0) + addDemand) * 100) / 100,
        name: prev?.name || ingName,
        unit: prev?.unit || ingUnit,
      });
    }

    const note = cleanText(entry.note, 160) || undefined;
    const prepMinutes = Math.max(
      1,
      Math.min(240, Math.round(Number(catalogProd.prepMinutes) || 10)),
    );

    validatedItems.push({
      productId: catalogProd.id,
      categoryId: catalogProd.categoryId,
      name: cleanText(catalogProd.name, 120),
      unitPrice,
      qty: itemQty,
      modifiers: verifiedMods,
      ...(note ? { note } : {}),
      prepMinutes,
      ...(catalogProd.stationId ? { stationId: catalogProd.stationId } : {}),
      recipe: cleanRecipe,
    });
  }

  return { items: validatedItems, subtotal, ingredientDemand };
}
