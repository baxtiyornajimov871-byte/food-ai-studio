import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR =
  path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;

const DATA_DIR = process.env.FOOD_DATA_DIR
  ? path.resolve(process.env.FOOD_DATA_DIR)
  : path.resolve(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'food-store.json');
const SECRET_PATH = path.join(DATA_DIR, '.session-secret');

const SUPER_ADMIN_UID = 'super_admin_root';
const SUPER_ADMIN_LOGIN = 'admin';
const SUPER_ADMIN_EMAIL = 'baxtiyornajimov871@gmail.com';

const FOOD_IMAGES = {
  hero: '/src/assets/images/hero_restaurant_feast_1796367722822.jpg',
  burgers: '/src/assets/images/cat_burgers_1796367723707.jpg',
  pizzas: '/src/assets/images/cat_pizzas_1796367725361.jpg',
  lavash: '/src/assets/images/cat_lavash_doner_1796367724503.jpg',
  drinks: '/src/assets/images/cat_drinks_1796367724849.jpg',
  sides: '/src/assets/images/cat_sides_salads_1796367724797.jpg',
};

interface StoredAdmin {
  id: string;
  name: string;
  login: string;
  email: string;
  phone?: string;
  passwordHash: string;
  restaurantLimit: number;
  stationLimit: number;
  staffLimit: number;
  plan: string;
  paused: boolean;
  ownerUid: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredRestaurant {
  id: string;
  adminId: string;
  ownerUid: string;
  staffUids: string[];
  name: string;
  restaurantType: string;
  address: string;
  staffCode: string;
  isOpen: boolean;
  paused: boolean;
  staffLimit: number;
  stationLimit: number;
  plan: string;
  nextOrderSeq: number;
  createdAt: number;
  updatedAt: number;
}

interface StoredRecord {
  id: string;
  restaurantId: string;
  [key: string]: unknown;
}

interface FoodStore {
  superAdminPasswordHash: string;
  admins: StoredAdmin[];
  restaurants: StoredRestaurant[];
  stations: StoredRecord[];
  categories: StoredRecord[];
  products: StoredRecord[];
  workflows: StoredRecord[];
  tables: StoredRecord[];
  staff: StoredRecord[];
  orders: StoredRecord[];
  orderTickets: StoredRecord[];
  customers: StoredRecord[];
  payments: StoredRecord[];
  auditLogs: StoredRecord[];
  ingredients: StoredRecord[];
  stockMovements: StoredRecord[];
  complaints: StoredRecord[];
}

interface SessionUser {
  uid: string;
  login: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'restaurant_admin';
}

interface AuthenticatedRequest extends Request {
  sessionUser?: SessionUser;
  adminRecord?: StoredAdmin | null;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_PATH)) {
    const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const SESSION_SECRET = getSessionSecret();

function signSessionToken(user: SessionUser): string {
  const payload = {
    ...user,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14, // 14 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionUser | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionUser & {
      exp?: number;
    };
    if (!parsed.uid || !parsed.role || (parsed.exp && Date.now() > parsed.exp)) {
      return null;
    }
    return {
      uid: parsed.uid,
      login: parsed.login,
      email: parsed.email,
      displayName: parsed.displayName,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

function defaultStore(): FoodStore {
  const testSuperPass = process.env.SUPER_ADMIN_PASSWORD || 'FOODLOYIHA';
  return {
    superAdminPasswordHash: hashPassword(testSuperPass),
    admins: [],
    restaurants: [],
    stations: [],
    categories: [],
    products: [],
    workflows: [],
    tables: [],
    staff: [],
    orders: [],
    orderTickets: [],
    customers: [],
    payments: [],
    auditLogs: [],
    ingredients: [],
    stockMovements: [],
    complaints: [],
  };
}

function loadStore(): FoodStore {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FoodStore>;
    const testSuperPass = process.env.SUPER_ADMIN_PASSWORD || 'FOODLOYIHA';
    return {
      superAdminPasswordHash: parsed.superAdminPasswordHash || hashPassword(testSuperPass),
      admins: Array.isArray(parsed.admins) ? parsed.admins : [],
      restaurants: Array.isArray(parsed.restaurants) ? parsed.restaurants : [],
      stations: Array.isArray(parsed.stations) ? parsed.stations : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : [],
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
      staff: Array.isArray(parsed.staff) ? parsed.staff : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      orderTickets: Array.isArray(parsed.orderTickets) ? parsed.orderTickets : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
    };
  } catch {
    return defaultStore();
  }
}

const store: FoodStore = loadStore();

function recomputeRestaurantInventoryState(rid: string): void {
  const restIngredients = store.ingredients.filter((i) => i.restaurantId === rid);
  const restProducts = store.products.filter((p) => p.restaurantId === rid);

  const ingMap = new Map<string, StoredRecord>();
  for (const ing of restIngredients) {
    ingMap.set(ing.id, ing);
  }

  for (const prod of restProducts) {
    const isManualAvailable =
      typeof prod.isManualAvailable === 'boolean'
        ? prod.isManualAvailable
        : prod.available !== false;
    prod.isManualAvailable = isManualAvailable;

    const recipe = Array.isArray(prod.recipe)
      ? (prod.recipe as Array<Record<string, unknown>>).filter(
          (r) => r && r.ingredientId && Number(r.qty) > 0,
        )
      : [];

    if (recipe.length === 0) {
      prod.maxProducibleCount = null;
      prod.blockingIngredients = [];
      prod.isOutOfStockByRecipe = false;
      prod.isOrderable = isManualAvailable;
      prod.available = isManualAvailable;
    } else {
      let minPossible = Infinity;
      const blocking: string[] = [];

      for (const rec of recipe) {
        const ingId = String(rec.ingredientId);
        const ing = ingMap.get(ingId);
        const reqQty = Number(rec.qty || 0);
        const stockQty = ing ? Math.max(0, Number(ing.stockQty || 0)) : 0;
        const possible = reqQty > 0 ? Math.floor((stockQty + 1e-9) / reqQty) : 0;

        if (!ing || stockQty + 1e-9 < reqQty || possible <= 0) {
          const ingLabel = String(ing?.name || rec.ingredientName || 'Masalliq');
          if (!blocking.includes(ingLabel)) {
            blocking.push(ingLabel);
          }
        }
        if (possible < minPossible) {
          minPossible = possible;
        }
      }

      const maxProducible = minPossible === Infinity ? 0 : Math.max(0, minPossible);
      const isOutByRecipe = maxProducible <= 0 || blocking.length > 0;
      const isOrderable = isManualAvailable && !isOutByRecipe;

      prod.maxProducibleCount = maxProducible;
      prod.blockingIngredients = blocking;
      prod.isOutOfStockByRecipe = isOutByRecipe;
      prod.isOrderable = isOrderable;
      prod.available = isOrderable;
    }
  }

  for (const ing of restIngredients) {
    const stockQty = Math.max(0, Math.round(Number(ing.stockQty || 0) * 100) / 100);
    const minStockQty = Math.max(0, Math.round(Number(ing.minStockQty || 0) * 100) / 100);
    ing.stockQty = stockQty;
    ing.minStockQty = minStockQty;
    ing.currentStock = stockQty;
    ing.minStock = minStockQty;

    const yields: Array<{
      productId: string;
      productName: string;
      qtyPerUnit: number;
      maxPortions: number;
    }> = [];

    for (const prod of restProducts) {
      const recipe = Array.isArray(prod.recipe)
        ? (prod.recipe as Array<Record<string, unknown>>)
        : [];
      const match = recipe.find((r) => String(r.ingredientId) === ing.id && Number(r.qty) > 0);
      if (match) {
        const qtyPerUnit = Number(match.qty);
        yields.push({
          productId: prod.id,
          productName: String(prod.name || 'Mahsulot'),
          qtyPerUnit,
          maxPortions: Math.floor((stockQty + 1e-9) / qtyPerUnit),
        });
      }
    }

    const insufficientForRecipe = yields.some((y) => y.maxPortions <= 0);
    let status: 'ok' | 'low' | 'out' = 'ok';
    if (stockQty <= 0 || insufficientForRecipe) {
      status = 'out';
    } else if (stockQty <= minStockQty) {
      status = 'low';
    }

    ing.status = status;
    ing.yields = yields;
  }
}

function recomputeAllRestaurantsInventoryState(): void {
  for (const rest of store.restaurants) {
    recomputeRestaurantInventoryState(rest.id);
  }
}

recomputeAllRestaurantsInventoryState();

function saveStore(): void {
  ensureDataDir();
  const tmp = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_PATH);
}

// --- Real-Time SSE Hub ---
const sseClients = new Set<Response>();

function broadcastChange(restaurantId?: string): void {
  const data = JSON.stringify({ type: 'sync', restaurantId: restaurantId || null, ts: Date.now() });
  for (const res of sseClients) {
    try {
      res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function cleanStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function computeSlaStatusServer(
  startedAtMs: number,
  prepMinutes: number,
  completedAtMs: number,
): 'on_time' | 'late_5' | 'late_5_plus' {
  const prepMin = Math.max(1, Number(prepMinutes) || 10);
  const elapsedMs = Math.max(0, completedAtMs - (startedAtMs || completedAtMs));
  const overdueMs = elapsedMs - prepMin * 60_000;
  if (overdueMs > 5 * 60_000) return 'late_5_plus';
  if (overdueMs > 0) return 'late_5';
  return 'on_time';
}

function makeId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  return `${cleanPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeStaffCode(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${slug || 'food'}-${rand}`;
}

function sanitizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits ? `cust_${digits}` : '';
}

function sanitizeAdmin(admin: StoredAdmin): Omit<StoredAdmin, 'passwordHash'> {
  const { passwordHash: _ignored, ...safe } = admin;
  return safe;
}

function normalizeLogin(input: string): string {
  return input.trim().toLowerCase();
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

function extractSession(req: Request): SessionUser | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const user = verifySessionToken(token);
    if (user) return user;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.food_session) {
    return verifySessionToken(cookies.food_session);
  }
  return null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractSession(req);
  if (!user) {
    res.status(401).json({ error: 'Tizimga kirish talab qilinadi.' });
    return;
  }
  if (user.role === 'restaurant_admin') {
    const adm = store.admins.find((a) => a.ownerUid === user.uid) || null;
    if (!adm) {
      res.status(403).json({ error: 'Sizga Super Admin tomonidan kirish ruxsati berilmagan.' });
      return;
    }
    if (adm.paused) {
      res.status(403).json({ error: 'Sizning administrator hisobingiz vaqtincha to‘xtatilgan.' });
      return;
    }
    req.adminRecord = adm;
  }
  req.sessionUser = user;
  next();
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.sessionUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Ushbu amal faqat Super Admin uchun.' });
      return;
    }
    next();
  });
}

function requireRestaurantAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, () => {
    const restaurantId = String(req.params.restaurantId || '');
    const rest = store.restaurants.find((r) => r.id === restaurantId);
    if (!rest) {
      res.status(404).json({ error: 'Restoran topilmadi.' });
      return;
    }
    const user = req.sessionUser!;
    if (user.role === 'super_admin') {
      next();
      return;
    }
    if (rest.paused) {
      res.status(403).json({ error: 'Restoran vaqtincha bloklangan.' });
      return;
    }
    if (rest.ownerUid !== user.uid) {
      res.status(403).json({ error: 'Bu restoranni boshqarish huquqingiz yo‘q.' });
      return;
    }
    next();
  });
}

function createCoreRestaurantRecords(params: {
  adminId: string;
  ownerUid: string;
  name: string;
  restaurantType: string;
  address: string;
  stationLimit: number;
  staffLimit: number;
  plan: string;
  actorName: string;
}): StoredRestaurant {
  const now = Date.now();
  const restaurantId = makeId('rest');
  const staffCode = makeStaffCode(params.name);
  const kassaId = `${restaurantId}_kassa`;
  const razdashaId = `${restaurantId}_razdasha`;

  const rest: StoredRestaurant = {
    id: restaurantId,
    adminId: params.adminId,
    ownerUid: params.ownerUid,
    staffUids: [],
    name: cleanStr(params.name, 120),
    restaurantType: cleanStr(params.restaurantType || 'Restoran / Fast-food', 80),
    address: cleanStr(params.address || 'Toshkent sh.', 240),
    staffCode,
    isOpen: true,
    paused: false,
    staffLimit: Math.max(1, Math.min(500, Number(params.staffLimit) || 20)),
    stationLimit: Math.max(2, Math.min(100, Number(params.stationLimit) || 8)),
    plan: cleanStr(params.plan || 'Standart', 60),
    nextOrderSeq: 1,
    createdAt: now,
    updatedAt: now,
  };

  store.restaurants.unshift(rest);
  store.stations.push(
    {
      id: kassaId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Kassa',
      description: 'Barcha buyurtmalar va to‘lovlar birlashadigan markaziy kassa',
      stationType: 'kassa',
      isCore: true,
      active: true,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: razdashaId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Razdasha',
      description: 'Tayyor mahsulotlarni jamlash va mijozga topshirish bo‘limi',
      stationType: 'razdasha',
      isCore: true,
      active: true,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
  );

  store.auditLogs.unshift({
    id: makeId('log'),
    restaurantId,
    ownerUid: params.ownerUid,
    staffUids: [],
    actorName: cleanStr(params.actorName, 120) || 'Admin',
    actorRole: 'admin',
    action: 'Restoran yaratildi',
    details: `${rest.name} (Kassa va Razdasha avtomatik qo‘shildi)`,
    createdAt: now,
  });

  return rest;
}

function seedDemoRestaurant(params: {
  adminId: string;
  ownerUid: string;
  actorName: string;
  stationLimit: number;
  staffLimit: number;
  plan: string;
}): string {
  const now = Date.now();
  const restaurantId = makeId('demo');
  const staffCode = makeStaffCode('food-burger-grill');

  const kassaId = `${restaurantId}_kassa`;
  const oshxonaId = `${restaurantId}_oshxona`;
  const barId = `${restaurantId}_bar`;
  const razdashaId = `${restaurantId}_razdasha`;

  const catBurgers = makeId('cat');
  const catLavash = makeId('cat');
  const catPizzas = makeId('cat');
  const catSides = makeId('cat');
  const catDrinks = makeId('cat');

  store.restaurants.unshift({
    id: restaurantId,
    adminId: params.adminId,
    ownerUid: params.ownerUid,
    staffUids: [],
    name: 'FOOD Burger & Grill',
    restaurantType: 'Burger, Lavash, Pitsa & Ichimliklar',
    address: 'Toshkent sh., Amir Temur ko‘chasi 42',
    staffCode,
    isOpen: true,
    paused: false,
    staffLimit: Math.max(1, Math.min(500, params.staffLimit)),
    stationLimit: Math.max(2, Math.min(100, params.stationLimit)),
    plan: cleanStr(params.plan || 'Pro', 60),
    nextOrderSeq: 1,
    createdAt: now,
    updatedAt: now,
  });

  store.stations.push(
    {
      id: kassaId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Kassa',
      description: 'QR, onlayn va ofitsiant buyurtmalarini birlashtiruvchi markaziy kassa',
      stationType: 'kassa',
      isCore: true,
      active: true,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: oshxonaId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Oshxona',
      description: 'Burger, lavash, pitsa va issiq taomlar tayyorlash bo‘limi',
      stationType: 'oshxona',
      isCore: false,
      active: true,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: barId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Bar',
      description: 'Salqin ichimliklar, limonad va qahva bo‘limi',
      stationType: 'bar',
      isCore: false,
      active: true,
      sortOrder: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: razdashaId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: 'Razdasha',
      description: 'Tayyor buyurtmalarni jamlash va topshirish punkti',
      stationType: 'razdasha',
      isCore: true,
      active: true,
      sortOrder: 4,
      createdAt: now,
      updatedAt: now,
    },
  );

  const cats = [
    { id: catBurgers, name: 'Burgerlar', sortOrder: 1 },
    { id: catLavash, name: 'Lavashlar', sortOrder: 2 },
    { id: catPizzas, name: 'Pizzalar', sortOrder: 3 },
    { id: catSides, name: 'Garnir va Salatlar', sortOrder: 4 },
    { id: catDrinks, name: 'Ichimliklar', sortOrder: 5 },
  ];
  cats.forEach((c) => {
    store.categories.push({
      id: c.id,
      restaurantId,
      ownerUid: params.ownerUid,
      name: c.name,
      sortOrder: c.sortOrder,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  const demoProducts = [
    {
      id: makeId('prod'),
      categoryId: catBurgers,
      name: 'Double Cheeseburger',
      description: 'Ikki qavat mol go‘shtidan kotlet, eritilgan chedder pishlog‘i va maxsus sous.',
      price: 46000,
      discountPrice: 42000,
      imageUrl: FOOD_IMAGES.burgers,
      prepMinutes: 12,
      stationId: oshxonaId,
      popular: true,
      modifiers: [
        { id: 'mod_cheese', name: 'Qo‘shimcha pishloq', price: 6000 },
        { id: 'mod_jalapeno', name: 'Xalapenyo', price: 4000 },
        { id: 'mod_combo', name: 'Fri + Cola to‘plam', price: 18000 },
      ],
    },
    {
      id: makeId('prod'),
      categoryId: catBurgers,
      name: 'FOOD Klassik Burger',
      description: 'Yumshoq briosh bulochka, shirali mol go‘shti, yangi pomidor va kornishon.',
      price: 36000,
      imageUrl: FOOD_IMAGES.burgers,
      prepMinutes: 10,
      stationId: oshxonaId,
      popular: false,
      modifiers: [
        { id: 'mod_cheese', name: 'Qo‘shimcha pishloq', price: 6000 },
        { id: 'mod_sauce', name: 'Sarimsoqli sous', price: 3000 },
      ],
    },
    {
      id: makeId('prod'),
      categoryId: catLavash,
      name: 'Tandir Mol Go‘shtli Lavash',
      description: 'Qovurilgan mol go‘shti, yangi sabzavotlar va qaymoqli sarimsoq sousi bilan.',
      price: 38000,
      imageUrl: FOOD_IMAGES.lavash,
      prepMinutes: 9,
      stationId: oshxonaId,
      popular: true,
      modifiers: [
        { id: 'mod_cheese', name: 'Pishloqli', price: 5000 },
        { id: 'mod_spicy', name: 'Achchiq sous', price: 3000 },
      ],
    },
    {
      id: makeId('prod'),
      categoryId: catLavash,
      name: 'Pishloqli Doner Lavash',
      description: 'Qarsildoq lavash, shirali go‘sht, fri va qo‘sh pishloq.',
      price: 41000,
      imageUrl: FOOD_IMAGES.lavash,
      prepMinutes: 10,
      stationId: oshxonaId,
      popular: false,
      modifiers: [{ id: 'mod_sauce', name: 'Qo‘shimcha sous', price: 3000 }],
    },
    {
      id: makeId('prod'),
      categoryId: catPizzas,
      name: 'Pepperoni Pitsa 32 sm',
      description: 'Tosh pechda pishirilgan xamir, motsarella pishlog‘i va pepperoni kolbasasi.',
      price: 78000,
      discountPrice: 69000,
      imageUrl: FOOD_IMAGES.pizzas,
      prepMinutes: 16,
      stationId: oshxonaId,
      popular: true,
      modifiers: [
        { id: 'mod_mox', name: 'Qo‘shimcha motsarella', price: 10000 },
        { id: 'mod_border', name: 'Pishloqli chet', price: 12000 },
      ],
    },
    {
      id: makeId('prod'),
      categoryId: catPizzas,
      name: 'Margarita Klassik 32 sm',
      description: 'Italiya tomat sousi, yangi motsarella va rayhon barglari.',
      price: 62000,
      imageUrl: FOOD_IMAGES.pizzas,
      prepMinutes: 14,
      stationId: oshxonaId,
      popular: false,
      modifiers: [{ id: 'mod_mox', name: 'Qo‘shimcha motsarella', price: 10000 }],
    },
    {
      id: makeId('prod'),
      categoryId: catSides,
      name: 'Qarsildoq Kartoshka Fri',
      description: 'Oltinrang qovurilgan kartoshka fri va ketchup sousi.',
      price: 18000,
      imageUrl: FOOD_IMAGES.sides,
      prepMinutes: 6,
      stationId: oshxonaId,
      popular: true,
      modifiers: [{ id: 'mod_cheese_dip', name: 'Pishloqli sous', price: 4000 }],
    },
    {
      id: makeId('prod'),
      categoryId: catSides,
      name: 'Sezar Salati',
      description: 'Yangi aysberg salati, tovuq filesi, parmezan va qarsildoq suxariklar.',
      price: 39000,
      imageUrl: FOOD_IMAGES.sides,
      prepMinutes: 8,
      stationId: oshxonaId,
      popular: false,
      modifiers: [],
    },
    {
      id: makeId('prod'),
      categoryId: catDrinks,
      name: 'Mevali Limonad 0.4L',
      description: 'Malina, rayhon va limon bilan muzdek uyda tayyorlangan limonad.',
      price: 19000,
      imageUrl: FOOD_IMAGES.drinks,
      prepMinutes: 3,
      stationId: barId,
      popular: true,
      modifiers: [{ id: 'mod_mint', name: 'Qo‘shimcha yalpiz', price: 2000 }],
    },
    {
      id: makeId('prod'),
      categoryId: catDrinks,
      name: 'Muzdek Cola + Laym',
      description: 'Muz bo‘laklari va yangi laym bilan salqin ichimlik.',
      price: 14000,
      imageUrl: FOOD_IMAGES.drinks,
      prepMinutes: 2,
      stationId: barId,
      popular: false,
      modifiers: [],
      recipe: [],
    },
    {
      id: makeId('prod'),
      categoryId: catLavash,
      name: 'Hot-dog Klassik',
      description: '2 ta sosiska, tuzlangan bodring, yumshoq bulochka va maxsus xantal sousi.',
      price: 24000,
      imageUrl: FOOD_IMAGES.lavash,
      prepMinutes: 7,
      stationId: oshxonaId,
      popular: true,
      modifiers: [{ id: 'mod_cheese', name: 'Qo‘shimcha pishloq', price: 4000 }],
      recipe: [],
    },
  ];

  // Seed initial warehouse ingredients ("Do‘konga kirgan masalliqlar")
  const ingLavash = makeId('ing');
  const ingMeat = makeId('ing');
  const ingSausage = makeId('ing');
  const ingCucumber = makeId('ing');
  const ingCheese = makeId('ing');
  const ingBun = makeId('ing');
  const ingFries = makeId('ing');
  const ingSyrup = makeId('ing');

  const demoIngredients = [
    { id: ingLavash, name: 'Lavash xamiri', unit: 'dona', stockQty: 100, minStockQty: 20, supplierName: 'Toshkent Non' },
    { id: ingMeat, name: 'Mol go‘shti', unit: 'g', stockQty: 25000, minStockQty: 4000, supplierName: 'Fermer Go‘sht' },
    { id: ingSausage, name: 'Sosiska', unit: 'dona', stockQty: 120, minStockQty: 25, supplierName: 'Sherin' },
    { id: ingCucumber, name: 'Bodring', unit: 'g', stockQty: 3000, minStockQty: 500, supplierName: 'Dehqon Bozor' },
    { id: ingCheese, name: 'Pishloq (Chedder)', unit: 'g', stockQty: 5000, minStockQty: 800, supplierName: 'Sut Mahsulotlari' },
    { id: ingBun, name: 'Burger bulochka', unit: 'dona', stockQty: 80, minStockQty: 15, supplierName: 'Toshkent Non' },
    { id: ingFries, name: 'Kartoshka fri', unit: 'g', stockQty: 15000, minStockQty: 2500, supplierName: 'Agro Market' },
    { id: ingSyrup, name: 'Limonad siropi', unit: 'ml', stockQty: 4000, minStockQty: 600, supplierName: 'Bar Supply' },
  ];

  demoIngredients.forEach((ing) => {
    store.ingredients.push({
      ...ing,
      restaurantId,
      ownerUid: params.ownerUid,
      createdAt: now,
      updatedAt: now,
    });
    store.stockMovements.unshift({
      id: makeId('mov'),
      restaurantId,
      ownerUid: params.ownerUid,
      ingredientId: ing.id,
      ingredientName: ing.name,
      unit: ing.unit,
      type: 'in',
      qty: ing.stockQty,
      note: `Boshlang‘ich kirim (${ing.supplierName})`,
      actorName: cleanStr(params.actorName, 120) || 'Admin',
      createdAt: now,
    });
  });

  const recipeMap: Record<string, Array<{ ingredientId: string; ingredientName: string; qty: number; unit: string }>> = {
    'Double Cheeseburger': [
      { ingredientId: ingBun, ingredientName: 'Burger bulochka', qty: 1, unit: 'dona' },
      { ingredientId: ingMeat, ingredientName: 'Mol go‘shti', qty: 220, unit: 'g' },
      { ingredientId: ingCheese, ingredientName: 'Pishloq (Chedder)', qty: 40, unit: 'g' },
      { ingredientId: ingCucumber, ingredientName: 'Bodring', qty: 15, unit: 'g' },
    ],
    'FOOD Klassik Burger': [
      { ingredientId: ingBun, ingredientName: 'Burger bulochka', qty: 1, unit: 'dona' },
      { ingredientId: ingMeat, ingredientName: 'Mol go‘shti', qty: 140, unit: 'g' },
      { ingredientId: ingCucumber, ingredientName: 'Bodring', qty: 10, unit: 'g' },
    ],
    'Tandir Mol Go‘shtli Lavash': [
      { ingredientId: ingLavash, ingredientName: 'Lavash xamiri', qty: 1, unit: 'dona' },
      { ingredientId: ingMeat, ingredientName: 'Mol go‘shti', qty: 150, unit: 'g' },
      { ingredientId: ingCucumber, ingredientName: 'Bodring', qty: 20, unit: 'g' },
    ],
    'Pishloqli Doner Lavash': [
      { ingredientId: ingLavash, ingredientName: 'Lavash xamiri', qty: 1, unit: 'dona' },
      { ingredientId: ingMeat, ingredientName: 'Mol go‘shti', qty: 140, unit: 'g' },
      { ingredientId: ingCheese, ingredientName: 'Pishloq (Chedder)', qty: 30, unit: 'g' },
    ],
    'Hot-dog Klassik': [
      { ingredientId: ingBun, ingredientName: 'Burger bulochka', qty: 1, unit: 'dona' },
      { ingredientId: ingSausage, ingredientName: 'Sosiska', qty: 2, unit: 'dona' },
      { ingredientId: ingCucumber, ingredientName: 'Bodring', qty: 5, unit: 'g' },
    ],
    'Qarsildoq Kartoshka Fri': [
      { ingredientId: ingFries, ingredientName: 'Kartoshka fri', qty: 180, unit: 'g' },
    ],
    'Mevali Limonad 0.4L': [
      { ingredientId: ingSyrup, ingredientName: 'Limonad siropi', qty: 60, unit: 'ml' },
    ],
  };

  demoProducts.forEach((p) => {
    store.products.push({
      ...p,
      recipe: recipeMap[p.name] || [],
      restaurantId,
      ownerUid: params.ownerUid,
      available: true,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  [
    { categoryId: catBurgers, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catLavash, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catPizzas, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catSides, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catDrinks, stages: [`station:${barId}`, `station:${razdashaId}`] },
  ].forEach((wf) => {
    store.workflows.push({
      id: wf.categoryId,
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      categoryId: wf.categoryId,
      stages: wf.stages,
      updatedAt: now,
    });
  });

  for (let n = 1; n <= 6; n++) {
    store.tables.push({
      id: makeId('tbl'),
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      number: String(n),
      name: `${n}-stol`,
      capacity: n <= 2 ? 2 : n <= 4 ? 4 : 6,
      active: true,
      hallStatus: 'empty',
      createdAt: now,
      updatedAt: now,
    });
  }

  [
    { name: 'Sardor Karimov', login: 'kassa1', pinCode: '1111', role: 'kassir', stationId: kassaId },
    { name: 'Ali Valiyev', login: 'oshxona1', pinCode: '2222', role: 'oshxona', stationId: oshxonaId },
    { name: 'Vali Toshmatov', login: 'bar1', pinCode: '3333', role: 'bar', stationId: barId },
    { name: 'Jasur Alimov', login: 'razdasha1', pinCode: '4444', role: 'razdasha', stationId: razdashaId },
    { name: 'Madina Saidova', login: 'ofitsiant1', pinCode: '5555', role: 'ofitsiant', stationId: razdashaId },
  ].forEach((st) => {
    store.staff.push({
      id: makeId('stf'),
      restaurantId,
      ownerUid: params.ownerUid,
      staffUids: [],
      name: st.name,
      login: st.login,
      pinCode: st.pinCode,
      role: st.role,
      stationId: st.stationId,
      stationIds: [st.stationId],
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  store.auditLogs.unshift({
    id: makeId('log'),
    restaurantId,
    ownerUid: params.ownerUid,
    staffUids: [],
    actorName: cleanStr(params.actorName, 120) || 'Admin',
    actorRole: 'admin',
    action: 'Demo restoran to‘liq yaratildi',
    details: 'Menyu, ish turkumlari, 6 ta stol QR-kodi va 5 ta xodim sozlandi.',
    createdAt: now,
  });

  recomputeRestaurantInventoryState(restaurantId);

  return restaurantId;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // SSE stream
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // --- Auth Endpoints ---
  app.get('/api/auth/me', (req, res) => {
    const user = extractSession(req);
    if (!user) {
      res.json({ user: null, adminRecord: null });
      return;
    }
    if (user.role === 'super_admin') {
      res.json({ user, adminRecord: null });
      return;
    }
    const admin = store.admins.find((a) => a.ownerUid === user.uid) || null;
    if (!admin) {
      res.json({ user: null, adminRecord: null });
      return;
    }
    res.json({ user, adminRecord: sanitizeAdmin(admin) });
  });

  app.post('/api/auth/login', (req, res) => {
    const loginRaw = cleanStr(req.body?.login, 120);
    const password = String(req.body?.password ?? '');
    if (!loginRaw || !password) {
      res.status(400).json({ error: 'Login va parolni kiriting.' });
      return;
    }

    const norm = normalizeLogin(loginRaw);

    // 1. Check Super Admin
    if (norm === SUPER_ADMIN_LOGIN || norm === SUPER_ADMIN_EMAIL) {
      if (!verifyPassword(password, store.superAdminPasswordHash)) {
        res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
        return;
      }
      const user: SessionUser = {
        uid: SUPER_ADMIN_UID,
        login: SUPER_ADMIN_LOGIN,
        email: SUPER_ADMIN_EMAIL,
        displayName: 'Super Admin',
        role: 'super_admin',
      };
      const token = signSessionToken(user);
      res.cookie('food_session', token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 1000 * 60 * 60 * 24 * 14,
      });
      res.json({ token, user, adminRecord: null });
      return;
    }

    // 2. Check Super-Admin-provisioned Restaurant Admins
    const admin = store.admins.find(
      (a) => normalizeLogin(a.login) === norm || normalizeLogin(a.email) === norm,
    );
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
      return;
    }
    if (admin.paused) {
      res.status(403).json({
        error: 'Sizning administrator hisobingiz Super Admin tomonidan vaqtincha to‘xtatilgan.',
      });
      return;
    }

    const user: SessionUser = {
      uid: admin.ownerUid,
      login: admin.login,
      email: admin.email,
      displayName: admin.name,
      role: 'restaurant_admin',
    };
    const token = signSessionToken(user);
    res.cookie('food_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 14,
    });
    res.json({ token, user, adminRecord: sanitizeAdmin(admin) });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie('food_session', { path: '/' });
    res.json({ ok: true });
  });

  // --- Super Admin Endpoints ---
  app.get('/api/super/overview', requireSuperAdmin, (_req, res) => {
    res.json({
      admins: store.admins.map(sanitizeAdmin),
      restaurants: store.restaurants,
    });
  });

  app.post('/api/super/admins', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const id = cleanStr(body.id, 128);
    const name = cleanStr(body.name, 120);
    const login = cleanStr(body.login, 80);
    const phone = cleanStr(body.phone, 40);
    const password = String(body.password ?? '');
    const restaurantLimit = Math.max(1, Math.min(100, Number(body.restaurantLimit) || 1));
    const stationLimit = Math.max(2, Math.min(100, Number(body.stationLimit) || 8));
    const staffLimit = Math.max(1, Math.min(500, Number(body.staffLimit) || 20));
    const plan = cleanStr(body.plan || 'Standart', 60);
    const paused = Boolean(body.paused);

    if (!name || !login) {
      res.status(400).json({ error: 'Administrator ismi va loginini kiriting.' });
      return;
    }

    const normLogin = normalizeLogin(login);
    if (normLogin === SUPER_ADMIN_LOGIN || normLogin === SUPER_ADMIN_EMAIL) {
      res.status(400).json({ error: 'Bu login band. Boshqa login kiriting.' });
      return;
    }

    const now = Date.now();
    if (id) {
      const existing = store.admins.find((a) => a.id === id);
      if (!existing) {
        res.status(404).json({ error: 'Administrator topilmadi.' });
        return;
      }
      const duplicate = store.admins.find(
        (a) => a.id !== id && normalizeLogin(a.login) === normLogin,
      );
      if (duplicate) {
        res.status(400).json({ error: 'Bu login boshqa administratorga biriktirilgan.' });
        return;
      }
      existing.name = name;
      existing.login = login;
      existing.email = login.includes('@') ? normLogin : `${normLogin}@food.uz`;
      existing.phone = phone || undefined;
      existing.restaurantLimit = restaurantLimit;
      existing.stationLimit = stationLimit;
      existing.staffLimit = staffLimit;
      existing.plan = plan;
      existing.paused = paused;
      if (password.trim()) {
        if (password.length < 4) {
          res.status(400).json({ error: 'Parol kamida 4 ta belgidan iborat bo‘lishi kerak.' });
          return;
        }
        existing.passwordHash = hashPassword(password);
      }
      existing.updatedAt = now;
      saveStore();
      broadcastChange();
      res.json({ id: existing.id, admin: sanitizeAdmin(existing) });
      return;
    }

    // Create new Restaurant Admin (Super Admin only!)
    if (!password || password.length < 4) {
      res.status(400).json({ error: 'Parol kamida 4 ta belgidan iborat bo‘lishi kerak.' });
      return;
    }
    const conflict = store.admins.find((a) => normalizeLogin(a.login) === normLogin);
    if (conflict) {
      res.status(400).json({ error: 'Bu login allaqachon mavjud. Boshqa login kiriting.' });
      return;
    }

    const newAdminId = makeId('adm');
    const ownerUid = makeId('uid');
    const adminRec: StoredAdmin = {
      id: newAdminId,
      name,
      login,
      email: login.includes('@') ? normLogin : `${normLogin}@food.uz`,
      phone: phone || undefined,
      passwordHash: hashPassword(password),
      restaurantLimit,
      stationLimit,
      staffLimit,
      plan,
      paused,
      ownerUid,
      createdAt: now,
      updatedAt: now,
    };
    store.admins.unshift(adminRec);

    if (body.alsoCreateRestaurant && cleanStr(body.restaurantName, 120)) {
      createCoreRestaurantRecords({
        adminId: newAdminId,
        ownerUid,
        name: cleanStr(body.restaurantName, 120),
        restaurantType: cleanStr(body.restaurantType || 'Restoran / Fast-food', 80),
        address: cleanStr(body.restaurantAddress || 'Toshkent', 240),
        stationLimit,
        staffLimit,
        plan,
        actorName: req.sessionUser?.displayName || 'Super Admin',
      });
    }

    saveStore();
    broadcastChange();
    res.json({ id: newAdminId, admin: sanitizeAdmin(adminRec) });
  });

  app.post('/api/super/admins/:adminId/toggle-paused', requireSuperAdmin, (req, res) => {
    const admin = store.admins.find((a) => a.id === req.params.adminId);
    if (!admin) {
      res.status(404).json({ error: 'Administrator topilmadi.' });
      return;
    }
    admin.paused = !admin.paused;
    admin.updatedAt = Date.now();
    saveStore();
    broadcastChange();
    res.json({ ok: true, paused: admin.paused });
  });

  app.delete('/api/super/admins/:adminId', requireSuperAdmin, (req, res) => {
    store.admins = store.admins.filter((a) => a.id !== req.params.adminId);
    saveStore();
    broadcastChange();
    res.json({ ok: true });
  });

  app.post(
    '/api/super/restaurants/:restaurantId/toggle-paused',
    requireSuperAdmin,
    (req, res) => {
      const rest = store.restaurants.find((r) => r.id === req.params.restaurantId);
      if (!rest) {
        res.status(404).json({ error: 'Restoran topilmadi.' });
        return;
      }
      rest.paused = !rest.paused;
      rest.updatedAt = Date.now();
      saveStore();
      broadcastChange(rest.id);
      res.json({ ok: true, paused: rest.paused });
    },
  );

  app.patch('/api/super/restaurants/:restaurantId/limits', requireSuperAdmin, (req, res) => {
    const rest = store.restaurants.find((r) => r.id === req.params.restaurantId);
    if (!rest) {
      res.status(404).json({ error: 'Restoran topilmadi.' });
      return;
    }
    rest.stationLimit = Math.max(2, Math.min(100, Number(req.body?.stationLimit) || 8));
    rest.staffLimit = Math.max(1, Math.min(500, Number(req.body?.staffLimit) || 20));
    rest.plan = cleanStr(req.body?.plan || rest.plan, 60);
    rest.updatedAt = Date.now();
    saveStore();
    broadcastChange(rest.id);
    res.json({ ok: true, restaurant: rest });
  });

  app.delete('/api/super/restaurants/:restaurantId', requireSuperAdmin, (req, res) => {
    const rid = req.params.restaurantId;
    store.restaurants = store.restaurants.filter((r) => r.id !== rid);
    store.stations = store.stations.filter((x) => x.restaurantId !== rid);
    store.categories = store.categories.filter((x) => x.restaurantId !== rid);
    store.products = store.products.filter((x) => x.restaurantId !== rid);
    store.workflows = store.workflows.filter((x) => x.restaurantId !== rid);
    store.tables = store.tables.filter((x) => x.restaurantId !== rid);
    store.staff = store.staff.filter((x) => x.restaurantId !== rid);
    store.orders = store.orders.filter((x) => x.restaurantId !== rid);
    store.orderTickets = store.orderTickets.filter((x) => x.restaurantId !== rid);
    store.customers = store.customers.filter((x) => x.restaurantId !== rid);
    store.payments = store.payments.filter((x) => x.restaurantId !== rid);
    store.auditLogs = store.auditLogs.filter((x) => x.restaurantId !== rid);
    store.ingredients = store.ingredients.filter((x) => x.restaurantId !== rid);
    store.stockMovements = store.stockMovements.filter((x) => x.restaurantId !== rid);
    store.complaints = store.complaints.filter((x) => x.restaurantId !== rid);
    saveStore();
    broadcastChange(rid);
    res.json({ ok: true });
  });

  // --- Owner Endpoints ---
  app.get('/api/owner/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const list =
      user.role === 'super_admin'
        ? store.restaurants.filter((r) => r.ownerUid === user.uid)
        : store.restaurants.filter((r) => r.ownerUid === user.uid);
    list.sort((a, b) => b.createdAt - a.createdAt);
    res.json({ restaurants: list });
  });

  app.post('/api/owner/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const currentOwned = store.restaurants.filter((r) => r.ownerUid === user.uid);
    const limit = user.role === 'super_admin' ? 100 : req.adminRecord?.restaurantLimit || 1;
    if (currentOwned.length >= limit) {
      res.status(400).json({ error: 'Sizga ajratilgan restoranlar limiti tugadi.' });
      return;
    }
    const name = cleanStr(req.body?.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Restoran nomini kiriting.' });
      return;
    }
    const rest = createCoreRestaurantRecords({
      adminId: req.adminRecord?.id || 'super_admin_owner',
      ownerUid: user.uid,
      name,
      restaurantType: cleanStr(req.body?.restaurantType || 'Restoran / Fast-food', 80),
      address: cleanStr(req.body?.address || 'Toshkent', 240),
      stationLimit: user.role === 'super_admin' ? 100 : req.adminRecord?.stationLimit || 8,
      staffLimit: user.role === 'super_admin' ? 500 : req.adminRecord?.staffLimit || 20,
      plan: user.role === 'super_admin' ? 'Enterprise' : req.adminRecord?.plan || 'Standart',
      actorName: user.displayName,
    });
    saveStore();
    broadcastChange(rest.id);
    res.json({ restaurantId: rest.id, restaurant: rest });
  });

  app.post('/api/owner/demo-restaurant', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const currentOwned = store.restaurants.filter((r) => r.ownerUid === user.uid);
    const limit = user.role === 'super_admin' ? 100 : req.adminRecord?.restaurantLimit || 1;
    if (currentOwned.length >= limit) {
      res.status(400).json({ error: 'Sizga ajratilgan restoranlar limiti tugadi.' });
      return;
    }
    const restaurantId = seedDemoRestaurant({
      adminId: req.adminRecord?.id || 'super_admin_owner',
      ownerUid: user.uid,
      actorName: user.displayName,
      stationLimit: user.role === 'super_admin' ? 100 : req.adminRecord?.stationLimit || 10,
      staffLimit: user.role === 'super_admin' ? 500 : req.adminRecord?.staffLimit || 30,
      plan: user.role === 'super_admin' ? 'Pro' : req.adminRecord?.plan || 'Pro',
    });
    saveStore();
    broadcastChange(restaurantId);
    res.json({ restaurantId });
  });

  // --- Restaurant Operations (Protected) ---
  app.get(
    '/api/restaurants/:restaurantId',
    requireRestaurantAccess,
    (req, res) => {
      const rest = store.restaurants.find((r) => r.id === req.params.restaurantId) || null;
      res.json({ restaurant: rest });
    },
  );

  app.get(
    '/api/restaurants/:restaurantId/operations',
    requireRestaurantAccess,
    (req, res) => {
      const rid = req.params.restaurantId;
      recomputeRestaurantInventoryState(rid);
      res.json({
        stations: store.stations
          .filter((s) => s.restaurantId === rid)
          .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
        categories: store.categories
          .filter((c) => c.restaurantId === rid)
          .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
        products: store.products.filter((p) => p.restaurantId === rid),
        workflows: store.workflows.filter((w) => w.restaurantId === rid),
        tables: store.tables
          .filter((t) => t.restaurantId === rid)
          .sort((a, b) => Number(a.number || 0) - Number(b.number || 0)),
        staff: store.staff.filter((s) => s.restaurantId === rid),
        orders: store.orders
          .filter((o) => o.restaurantId === rid)
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)),
        customers: store.customers
          .filter((c) => c.restaurantId === rid)
          .sort((a, b) => Number(b.totalSpent || 0) - Number(a.totalSpent || 0)),
        payments: store.payments
          .filter((p) => p.restaurantId === rid)
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)),
        auditLogs: store.auditLogs
          .filter((l) => l.restaurantId === rid)
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 50),
        ingredients: store.ingredients
          .filter((i) => i.restaurantId === rid)
          .sort((a, b) => String(a.name).localeCompare(String(b.name))),
        stockMovements: store.stockMovements
          .filter((m) => m.restaurantId === rid)
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 200),
        complaints: store.complaints
          .filter((c) => c.restaurantId === rid)
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)),
      });
    },
  );

  app.patch(
    '/api/restaurants/:restaurantId/settings',
    requireRestaurantAccess,
    (req, res) => {
      const rest = store.restaurants.find((r) => r.id === req.params.restaurantId);
      if (!rest) {
        res.status(404).json({ error: 'Restoran topilmadi.' });
        return;
      }
      rest.name = cleanStr(req.body?.name || rest.name, 120);
      rest.restaurantType = cleanStr(req.body?.restaurantType || rest.restaurantType, 80);
      rest.address = cleanStr(req.body?.address ?? rest.address, 240);
      rest.isOpen = Boolean(req.body?.isOpen);
      rest.updatedAt = Date.now();
      saveStore();
      broadcastChange(rest.id);
      res.json({ ok: true, restaurant: rest });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/stations',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('st');
      const now = Date.now();
      const existing = store.stations.find((s) => s.id === id && s.restaurantId === rid);
      const desc = cleanStr(body.description, 240);
      if (existing) {
        existing.name = cleanStr(body.name, 80);
        existing.stationType = cleanStr(body.stationType || 'custom', 30);
        existing.active = body.active !== false;
        existing.sortOrder = Number(body.sortOrder) || 10;
        if (desc) existing.description = desc;
        else delete existing.description;
        existing.updatedAt = now;
      } else {
        const count = store.stations.filter((s) => s.restaurantId === rid).length;
        if (count >= rest.stationLimit) {
          res.status(400).json({ error: 'Ish turkumlari limiti tugagan.' });
          return;
        }
        store.stations.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          staffUids: rest.staffUids || [],
          name: cleanStr(body.name, 80),
          ...(desc ? { description: desc } : {}),
          stationType: cleanStr(body.stationType || 'custom', 30),
          isCore: Boolean(body.isCore),
          active: body.active !== false,
          sortOrder: Number(body.sortOrder) || 10,
          createdAt: now,
          updatedAt: now,
        });
      }
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/stations/:stationId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      store.stations = store.stations.filter(
        (s) => !(s.restaurantId === rid && s.id === req.params.stationId),
      );
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/categories',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('cat');
      const now = Date.now();
      const existing = store.categories.find((c) => c.id === id && c.restaurantId === rid);
      if (existing) {
        existing.name = cleanStr(body.name, 80);
        existing.sortOrder = Number(body.sortOrder) || 1;
        existing.active = Boolean(body.active);
        existing.updatedAt = now;
      } else {
        store.categories.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          name: cleanStr(body.name, 80),
          sortOrder: Number(body.sortOrder) || 1,
          active: Boolean(body.active),
          createdAt: now,
          updatedAt: now,
        });
      }
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/categories/:categoryId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      store.categories = store.categories.filter(
        (c) => !(c.restaurantId === rid && c.id === req.params.categoryId),
      );
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/products',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('prod');
      const now = Date.now();
      const desc = cleanStr(body.description, 400);
      const imageUrl = cleanStr(body.imageUrl, 500);
      const stationId = cleanStr(body.stationId, 128);
      const discountPrice =
        typeof body.discountPrice === 'number' && body.discountPrice > 0
          ? body.discountPrice
          : undefined;

      const existing = store.products.find((p) => p.id === id && p.restaurantId === rid);
      const cleanRecipe = Array.isArray(body.recipe)
        ? body.recipe
            .slice(0, 30)
            .filter((r: Record<string, unknown>) => r && r.ingredientId && Number(r.qty) > 0)
            .map((r: Record<string, unknown>) => ({
              ingredientId: cleanStr(r.ingredientId, 128),
              ingredientName: cleanStr(r.ingredientName, 120),
              qty: Math.max(0.01, Number(r.qty) || 1),
              unit: cleanStr(r.unit || 'dona', 20),
            }))
        : [];

      const manualFlag =
        typeof body.isManualAvailable === 'boolean'
          ? body.isManualAvailable
          : existing && existing.isOutOfStockByRecipe && body.available === false
            ? Boolean(existing.isManualAvailable)
            : Boolean(body.available);

      if (existing) {
        existing.categoryId = cleanStr(body.categoryId, 128);
        existing.name = cleanStr(body.name, 120);
        existing.price = Math.max(0, Number(body.price) || 0);
        existing.prepMinutes = Math.max(1, Math.min(240, Number(body.prepMinutes) || 10));
        existing.isManualAvailable = manualFlag;
        existing.available = manualFlag;
        existing.active = Boolean(body.active);
        existing.popular = Boolean(body.popular);
        existing.modifiers = Array.isArray(body.modifiers) ? body.modifiers.slice(0, 20) : [];
        if (Array.isArray(body.recipe)) {
          existing.recipe = cleanRecipe;
        }
        if (desc) existing.description = desc;
        else delete existing.description;
        if (discountPrice) existing.discountPrice = discountPrice;
        else delete existing.discountPrice;
        if (imageUrl) existing.imageUrl = imageUrl;
        else delete existing.imageUrl;
        if (stationId) existing.stationId = stationId;
        else delete existing.stationId;
        existing.updatedAt = now;
      } else {
        store.products.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          categoryId: cleanStr(body.categoryId, 128),
          name: cleanStr(body.name, 120),
          ...(desc ? { description: desc } : {}),
          price: Math.max(0, Number(body.price) || 0),
          ...(discountPrice ? { discountPrice } : {}),
          ...(imageUrl ? { imageUrl } : {}),
          prepMinutes: Math.max(1, Math.min(240, Number(body.prepMinutes) || 10)),
          ...(stationId ? { stationId } : {}),
          isManualAvailable: manualFlag,
          available: manualFlag,
          active: Boolean(body.active),
          popular: Boolean(body.popular),
          modifiers: Array.isArray(body.modifiers) ? body.modifiers.slice(0, 20) : [],
          recipe: cleanRecipe,
          createdAt: now,
          updatedAt: now,
        });
      }
      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/products/:productId/toggle',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const prod = store.products.find(
        (p) => p.restaurantId === rid && p.id === req.params.productId,
      );
      if (!prod) {
        res.status(404).json({ error: 'Mahsulot topilmadi.' });
        return;
      }
      const currentManual =
        typeof prod.isManualAvailable === 'boolean'
          ? prod.isManualAvailable
          : prod.available !== false;
      prod.isManualAvailable = !currentManual;
      prod.updatedAt = Date.now();
      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({
        ok: true,
        isManualAvailable: prod.isManualAvailable,
        isOutOfStockByRecipe: prod.isOutOfStockByRecipe,
        isOrderable: prod.isOrderable,
        available: prod.available,
      });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/products/:productId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      store.products = store.products.filter(
        (p) => !(p.restaurantId === rid && p.id === req.params.productId),
      );
      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/restaurants/:restaurantId/workflows/:categoryId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const categoryId = String(req.params.categoryId);
      const stages = Array.isArray(req.body?.stages) ? req.body.stages.slice(0, 20) : [];
      const now = Date.now();
      const existing = store.workflows.find(
        (w) => w.restaurantId === rid && w.categoryId === categoryId,
      );
      if (existing) {
        existing.stages = stages;
        existing.updatedAt = now;
      } else {
        store.workflows.push({
          id: categoryId,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          staffUids: rest.staffUids || [],
          categoryId,
          stages,
          updatedAt: now,
        });
      }
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/tables',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('tbl');
      const now = Date.now();
      const numberStr = cleanStr(body.number, 12);
      const existing = store.tables.find((t) => t.restaurantId === rid && t.id === id);
      if (existing) {
        existing.number = numberStr;
        existing.name = cleanStr(body.name || `Stol ${numberStr}`, 80);
        existing.capacity = Math.max(1, Math.min(50, Number(body.capacity) || 4));
        existing.active = Boolean(body.active);
        existing.hallStatus = body.hallStatus || (body.active ? 'empty' : 'closed');
        existing.updatedAt = now;
      } else {
        store.tables.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          staffUids: rest.staffUids || [],
          number: numberStr,
          name: cleanStr(body.name || `Stol ${numberStr}`, 80),
          capacity: Math.max(1, Math.min(50, Number(body.capacity) || 4)),
          active: Boolean(body.active),
          hallStatus: body.hallStatus || (body.active ? 'empty' : 'closed'),
          createdAt: now,
          updatedAt: now,
        });
      }
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.patch(
    '/api/restaurants/:restaurantId/tables/:tableId/status',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const table = store.tables.find(
        (t) => t.restaurantId === rid && t.id === req.params.tableId,
      );
      if (!table) {
        res.status(404).json({ error: 'Stol topilmadi.' });
        return;
      }
      table.hallStatus = cleanStr(req.body?.hallStatus || 'empty', 30);
      table.updatedAt = Date.now();
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/tables/:tableId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      store.tables = store.tables.filter(
        (t) => !(t.restaurantId === rid && t.id === req.params.tableId),
      );
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/staff',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('stf');
      const now = Date.now();
      const stationId = cleanStr(body.stationId, 128);
      const stationIds = Array.from(
        new Set([stationId, ...(Array.isArray(body.stationIds) ? body.stationIds : [])]),
      )
        .filter(Boolean)
        .slice(0, 10);
      const phone = cleanStr(body.phone, 40);
      const email = cleanStr(body.email, 200);

      const existing = store.staff.find((s) => s.restaurantId === rid && s.id === id);
      if (existing) {
        existing.name = cleanStr(body.name, 120);
        existing.login = cleanStr(body.login, 60);
        existing.pinCode = cleanStr(body.pinCode, 32);
        existing.role = cleanStr(body.role, 30);
        existing.stationId = stationId;
        existing.stationIds = stationIds;
        existing.active = Boolean(body.active);
        if (phone) existing.phone = phone;
        else delete existing.phone;
        if (email) existing.email = email;
        else delete existing.email;
        existing.updatedAt = now;
      } else {
        const count = store.staff.filter((s) => s.restaurantId === rid).length;
        if (count >= rest.staffLimit) {
          res.status(400).json({ error: 'Xodimlar limiti tugagan.' });
          return;
        }
        store.staff.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          staffUids: rest.staffUids || [],
          name: cleanStr(body.name, 120),
          ...(phone ? { phone } : {}),
          ...(email ? { email } : {}),
          login: cleanStr(body.login, 60),
          pinCode: cleanStr(body.pinCode, 32),
          role: cleanStr(body.role, 30),
          stationId,
          stationIds,
          active: Boolean(body.active),
          createdAt: now,
          updatedAt: now,
        });
      }
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/staff/:staffId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      store.staff = store.staff.filter(
        (s) => !(s.restaurantId === rid && s.id === req.params.staffId),
      );
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  // --- Warehouse Ingredients & Stock Movements ---
  app.post(
    '/api/restaurants/:restaurantId/ingredients',
    requireRestaurantAccess,
    (req: AuthenticatedRequest, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const body = req.body || {};
      const id = cleanStr(body.id, 128) || makeId('ing');
      const name = cleanStr(body.name, 120);
      if (!name) {
        res.status(400).json({ error: 'Masalliq nomini kiriting.' });
        return;
      }
      const allowedUnits = ['dona', 'g', 'kg', 'ml', 'l', 'porsiya'];
      const unit = allowedUnits.includes(String(body.unit)) ? String(body.unit) : 'dona';
      const stockQty = Math.round(Number(body.stockQty || 0) * 100) / 100;
      const minStockQty = Math.max(0, Math.round(Number(body.minStockQty || 0) * 100) / 100);
      const costPerUnit =
        typeof body.costPerUnit === 'number' && body.costPerUnit >= 0
          ? body.costPerUnit
          : undefined;
      const supplierName = cleanStr(body.supplierName, 120);
      const now = Date.now();
      const actorName = cleanStr(body.actorName, 120) || req.sessionUser?.displayName || 'Admin';

      const existing = store.ingredients.find((i) => i.restaurantId === rid && i.id === id);
      if (existing) {
        const prevQty = Number(existing.stockQty || 0);
        existing.name = name;
        existing.unit = unit;
        existing.stockQty = stockQty;
        existing.minStockQty = minStockQty;
        if (costPerUnit !== undefined) existing.costPerUnit = costPerUnit;
        else delete existing.costPerUnit;
        if (supplierName) existing.supplierName = supplierName;
        else delete existing.supplierName;
        existing.updatedAt = now;

        // Sync unit & name in product recipes referencing this ingredient
        store.products.forEach((p) => {
          if (p.restaurantId === rid && Array.isArray(p.recipe)) {
            p.recipe = (p.recipe as Array<Record<string, unknown>>).map((r) =>
              r.ingredientId === id ? { ...r, ingredientName: name, unit } : r,
            );
          }
        });

        if (stockQty !== prevQty) {
          store.stockMovements.unshift({
            id: makeId('mov'),
            restaurantId: rid,
            ownerUid: rest.ownerUid,
            ingredientId: id,
            ingredientName: name,
            unit,
            type: 'adjust',
            qty: Math.abs(Math.round((stockQty - prevQty) * 100) / 100),
            note: `Qoldiq tahrirlandi (${prevQty} → ${stockQty} ${unit})`,
            actorName,
            createdAt: now,
          });
        }
      } else {
        store.ingredients.push({
          id,
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          name,
          unit,
          stockQty,
          minStockQty,
          ...(costPerUnit !== undefined ? { costPerUnit } : {}),
          ...(supplierName ? { supplierName } : {}),
          createdAt: now,
          updatedAt: now,
        });
        if (stockQty > 0) {
          store.stockMovements.unshift({
            id: makeId('mov'),
            restaurantId: rid,
            ownerUid: rest.ownerUid,
            ingredientId: id,
            ingredientName: name,
            unit,
            type: 'in',
            qty: stockQty,
            note: supplierName ? `Boshlang‘ich kirim (${supplierName})` : 'Boshlang‘ich kirim',
            actorName,
            createdAt: now,
          });
        }
      }

      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ id });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/ingredients/:ingredientId/stock-in',
    requireRestaurantAccess,
    (req: AuthenticatedRequest, res) => {
      const rid = String(req.params.restaurantId);
      const iid = String(req.params.ingredientId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const ing = store.ingredients.find((i) => i.restaurantId === rid && i.id === iid);
      if (!ing) {
        res.status(404).json({ error: 'Masalliq topilmadi.' });
        return;
      }

      const qty = Math.round(Number(req.body?.qty || 0) * 100) / 100;
      if (!qty || qty <= 0) {
        res.status(400).json({ error: 'Kirim miqdori 0 dan katta bo‘lishi kerak.' });
        return;
      }

      const now = Date.now();
      const supplierName = cleanStr(req.body?.supplierName, 120);
      const note = cleanStr(req.body?.note, 200);
      const actorName =
        cleanStr(req.body?.actorName, 120) || req.sessionUser?.displayName || 'Admin';

      ing.stockQty = Math.round((Number(ing.stockQty || 0) + qty) * 100) / 100;
      if (typeof req.body?.costPerUnit === 'number' && req.body.costPerUnit >= 0) {
        ing.costPerUnit = req.body.costPerUnit;
      }
      if (supplierName) {
        ing.supplierName = supplierName;
      }
      ing.updatedAt = now;

      store.stockMovements.unshift({
        id: makeId('mov'),
        restaurantId: rid,
        ownerUid: rest.ownerUid,
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        type: 'in',
        qty,
        note: note || (supplierName ? `Do‘kondan kirim (${supplierName})` : 'Do‘kondan kirim'),
        actorName,
        createdAt: now,
      });

      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true, stockQty: ing.stockQty });
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/ingredients/:ingredientId/stock-out',
    requireRestaurantAccess,
    (req: AuthenticatedRequest, res) => {
      const rid = String(req.params.restaurantId);
      const iid = String(req.params.ingredientId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const ing = store.ingredients.find((i) => i.restaurantId === rid && i.id === iid);
      if (!ing) {
        res.status(404).json({ error: 'Masalliq topilmadi.' });
        return;
      }

      const qty = Math.round(Number(req.body?.qty || 0) * 100) / 100;
      if (!qty || qty <= 0) {
        res.status(400).json({ error: 'Chiqim miqdori 0 dan katta bo‘lishi kerak.' });
        return;
      }

      const now = Date.now();
      const note = cleanStr(req.body?.note, 200);
      const actorName =
        cleanStr(req.body?.actorName, 120) || req.sessionUser?.displayName || 'Admin';

      const prevQty = Math.max(0, Number(ing.stockQty || 0));
      const deductedQty = Math.round(Math.min(prevQty, qty) * 100) / 100;
      ing.stockQty = Math.round((prevQty - deductedQty) * 100) / 100;
      ing.updatedAt = now;

      store.stockMovements.unshift({
        id: makeId('mov'),
        restaurantId: rid,
        ownerUid: rest.ownerUid,
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        type: 'out',
        qty: deductedQty,
        note: note || 'Ombordan hisobdan chiqarildi',
        actorName,
        createdAt: now,
      });

      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true, stockQty: ing.stockQty });
    },
  );

  app.delete(
    '/api/restaurants/:restaurantId/ingredients/:ingredientId',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const iid = String(req.params.ingredientId);
      store.ingredients = store.ingredients.filter(
        (i) => !(i.restaurantId === rid && i.id === iid),
      );
      store.products.forEach((p) => {
        if (p.restaurantId === rid && Array.isArray(p.recipe)) {
          p.recipe = (p.recipe as Array<Record<string, unknown>>).filter(
            (r) => r.ingredientId !== iid,
          );
        }
      });
      recomputeRestaurantInventoryState(rid);
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.patch(
    '/api/restaurants/:restaurantId/complaints/:complaintId',
    requireRestaurantAccess,
    (req: AuthenticatedRequest, res) => {
      const rid = String(req.params.restaurantId);
      const cid = String(req.params.complaintId);
      const complaint = store.complaints.find((c) => c.restaurantId === rid && c.id === cid);
      if (!complaint) {
        res.status(404).json({ error: 'Shikoyat topilmadi.' });
        return;
      }
      const allowedStatuses = ['new', 'in_review', 'resolved'];
      if (req.body?.status && allowedStatuses.includes(String(req.body.status))) {
        complaint.status = String(req.body.status);
      }
      if (req.body?.adminNote !== undefined) {
        complaint.adminNote = cleanStr(req.body.adminNote, 400);
      }
      complaint.resolvedBy =
        cleanStr(req.body?.resolvedBy, 120) || req.sessionUser?.displayName || 'Admin';
      complaint.updatedAt = Date.now();
      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  function createOrderInternal(params: {
    restaurant: StoredRestaurant;
    body: Record<string, unknown>;
    allowStaffSource: boolean;
  }): { orderId: string; orderNumber: string } {
    const { restaurant, body, allowStaffSource } = params;
    const rid = restaurant.id;
    const now = Date.now();
    const rawSource = cleanStr(body.source, 20);
    const source =
      allowStaffSource && ['QR', 'ONLAYN', 'OFITSIANT', 'KASSA'].includes(rawSource)
        ? rawSource
        : ['QR', 'ONLAYN'].includes(rawSource)
          ? rawSource
          : 'ONLAYN';
    const isStaffCreated = source === 'KASSA' || source === 'OFITSIANT';
    const orderType = ['dine_in', 'pickup', 'delivery'].includes(String(body.orderType))
      ? String(body.orderType)
      : 'dine_in';

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new Error('Buyurtma tarkibi bo‘sh.');
    }

    recomputeRestaurantInventoryState(rid);

    // Pre-validate item availability and cumulative warehouse stock sufficiency
    const ingredientDemand = new Map<string, { demand: number; name: string; unit: string }>();
    const productQtyTotals = new Map<string, number>();

    for (const entry of rawItems.slice(0, 50) as Array<Record<string, unknown>>) {
      const prodObj = (entry.product as Record<string, unknown>) || entry;
      const productId = cleanStr(prodObj.id || entry.productId, 128);
      const itemQty = Math.max(1, Math.min(99, Number(entry.qty) || 1));
      const catalogProd = store.products.find(
        (p) => p.restaurantId === rid && p.id === productId,
      );

      if (!catalogProd || catalogProd.active === false) {
        throw new Error(`"${cleanStr(prodObj.name || 'Mahsulot', 120)}" menyuda faol emas.`);
      }

      if (catalogProd.isOrderable === false || catalogProd.available === false) {
        const blockers = Array.isArray(catalogProd.blockingIngredients)
          ? (catalogProd.blockingIngredients as string[])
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

      const recipeList = Array.isArray(catalogProd.recipe)
        ? (catalogProd.recipe as Array<Record<string, unknown>>)
        : [];
      for (const rec of recipeList) {
        const reqPerUnit = Number(rec.qty || 0);
        if (reqPerUnit <= 0) continue;
        const ingId = String(rec.ingredientId);
        const prev = ingredientDemand.get(ingId);
        const addDemand = Math.round(reqPerUnit * itemQty * 100) / 100;
        ingredientDemand.set(ingId, {
          demand: Math.round(((prev?.demand || 0) + addDemand) * 100) / 100,
          name: String(rec.ingredientName || prev?.name || 'Masalliq'),
          unit: String(rec.unit || prev?.unit || ''),
        });
      }
    }

    for (const [ingId, reqInfo] of ingredientDemand.entries()) {
      const ing = store.ingredients.find((x) => x.restaurantId === rid && x.id === ingId);
      const avail = ing ? Math.max(0, Number(ing.stockQty || 0)) : 0;
      if (!ing || avail + 1e-9 < reqInfo.demand) {
        throw new Error(
          `Omborda "${ing?.name || reqInfo.name}" yetarli emas (kerak: ${reqInfo.demand} ${
            ing?.unit || reqInfo.unit
          }, qoldiq: ${avail} ${ing?.unit || reqInfo.unit}).`,
        );
      }
    }

    const kassaStationId = cleanStr(body.kassaStationId, 128);
    const orderItems = rawItems.slice(0, 50).map((entry: Record<string, unknown>) => {
      const prodObj = (entry.product as Record<string, unknown>) || entry;
      const productId = cleanStr(prodObj.id || entry.productId, 128);
      const catalogProd = store.products.find(
        (p) => p.restaurantId === rid && p.id === productId,
      );
      const catId = cleanStr(catalogProd?.categoryId || prodObj.categoryId, 128);
      const basePrice = catalogProd
        ? typeof catalogProd.discountPrice === 'number' && catalogProd.discountPrice > 0
          ? catalogProd.discountPrice
          : Number(catalogProd.price) || 0
        : Number(prodObj.price) || 0;

      const mods = Array.isArray(entry.modifiers) ? entry.modifiers : [];
      const modsTotal = mods.reduce((s, m) => s + (Number((m as { price?: unknown }).price) || 0), 0);
      const unitPrice = Math.max(0, basePrice + modsTotal);

      const wf = store.workflows.find((w) => w.restaurantId === rid && w.categoryId === catId);
      let stages: string[] = Array.isArray(wf?.stages) ? [...(wf.stages as string[])] : [];
      const prodStation = cleanStr(catalogProd?.stationId || prodObj.stationId, 128);
      if (!stages.length && prodStation) {
        stages = [`station:${prodStation}`];
      }

      let initialStage = 0;
      if (
        source === 'KASSA' &&
        kassaStationId &&
        stages.length > 1 &&
        stages[0] === `station:${kassaStationId}`
      ) {
        initialStage = 1;
      }

      const itemNote = cleanStr(entry.note, 160);
      const prepMinutes = Math.max(
        1,
        Math.min(240, Number(catalogProd?.prepMinutes || prodObj.prepMinutes) || 10),
      );
      const itemQty = Math.max(1, Math.min(99, Number(entry.qty) || 1));
      const itemDone = stages.length === 0;
      return {
        productId,
        categoryId: catId,
        name: cleanStr(catalogProd?.name || prodObj.name, 120),
        unitPrice,
        qty: itemQty,
        modifiers: mods,
        ...(itemNote ? { note: itemNote } : {}),
        stages,
        stageIndex: initialStage,
        started: false,
        done: itemDone,
        prepMinutes,
        prepStartedAt: now,
        ...(itemDone ? { completedAt: now, slaStatus: 'on_time' } : {}),
      };
    });

    const subtotal = orderItems.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
    const deliveryFee = orderType === 'delivery' ? 12000 : 0;
    const total = subtotal + deliveryFee;

    const paidNow = isStaffCreated && Boolean(body.markPaidImmediately);
    const initialStatus = isStaffCreated
      ? orderItems.every((i) => i.done)
        ? 'ready'
        : 'accepted'
      : 'new';

    const orderId = makeId('ord');
    const seqNum = restaurant.nextOrderSeq || 1;
    restaurant.nextOrderSeq = seqNum + 1;
    const orderNumber = `#${String(100 + seqNum)}`;

    const paymentMethod = ['cash', 'card', 'online'].includes(String(body.paymentMethod))
      ? String(body.paymentMethod)
      : 'cash';

    const tableObj = body.table as Record<string, unknown> | undefined;
    const tableId = cleanStr(tableObj?.id || body.tableId, 128);
    const resolvedTableNumber = cleanStr(
      tableObj?.number || body.tableNumberFallback || body.tableNumber,
      12,
    );
    const customerNameClean = cleanStr(body.customerName || 'Mehmon', 80);
    const phoneClean = cleanStr(body.customerPhone, 30);
    const addrClean = cleanStr(body.deliveryAddress, 240);
    const noteClean = cleanStr(body.note, 300);
    const staffObj = body.staff as Record<string, unknown> | undefined;
    const staffId = cleanStr(staffObj?.id, 128);
    const staffName = cleanStr(staffObj?.name, 120);
    const orderPrepMinutes = Math.max(1, ...orderItems.map((i) => i.prepMinutes || 10));

    // Deduct recipe ingredients from warehouse stock on order creation
    orderItems.forEach((item) => {
      const catalogProd = store.products.find(
        (p) => p.restaurantId === rid && p.id === item.productId,
      );
      const recipeList = Array.isArray(catalogProd?.recipe)
        ? (catalogProd.recipe as Array<Record<string, unknown>>)
        : [];
      recipeList.forEach((rec) => {
        const usedQty = Math.round(Number(rec.qty || 0) * item.qty * 100) / 100;
        if (usedQty <= 0) return;
        const ing = store.ingredients.find(
          (x) => x.restaurantId === rid && x.id === String(rec.ingredientId),
        );
        if (ing) {
          const prevQty = Math.max(0, Number(ing.stockQty || 0));
          const deductedQty = Math.round(Math.min(prevQty, usedQty) * 100) / 100;
          ing.stockQty = Math.round((prevQty - deductedQty) * 100) / 100;
          ing.updatedAt = now;
          const shortage = Math.round((usedQty - deductedQty) * 100) / 100;
          store.stockMovements.unshift({
            id: makeId('mov'),
            restaurantId: rid,
            ownerUid: restaurant.ownerUid,
            ingredientId: ing.id,
            ingredientName: ing.name,
            unit: ing.unit,
            type: 'out',
            qty: deductedQty,
            orderId,
            orderNumber,
            note:
              shortage > 0
                ? `${item.qty}× ${item.name} (${shortage} ${ing.unit} yetishmadi)`
                : `${item.qty}× ${item.name}`,
            actorName: staffName || customerNameClean || 'Buyurtma',
            createdAt: now,
          });
        }
      });
    });

    store.orders.unshift({
      id: orderId,
      restaurantId: rid,
      ownerUid: restaurant.ownerUid,
      staffUids: restaurant.staffUids || [],
      orderNumber,
      source,
      orderType,
      ...(tableId ? { tableId } : {}),
      ...(resolvedTableNumber ? { tableNumber: resolvedTableNumber } : {}),
      customerName: customerNameClean,
      ...(phoneClean ? { customerPhone: phoneClean } : {}),
      ...(addrClean ? { deliveryAddress: addrClean } : {}),
      ...(noteClean ? { note: noteClean } : {}),
      status: initialStatus,
      paymentMethod,
      paymentStatus: paidNow ? 'paid' : 'unpaid',
      paidAmount: paidNow ? total : 0,
      subtotal,
      discountAmount: 0,
      total,
      idempotencyKey: cleanStr(body.idempotencyKey, 128) || makeId('idem'),
      ...(staffId ? { staffId } : {}),
      ...(staffName ? { staffName } : {}),
      prepMinutes: orderPrepMinutes,
      prepStartedAt: now,
      ...(initialStatus === 'ready' ? { readyAtMs: now, slaStatus: 'on_time' } : {}),
      items: orderItems,
      createdAt: now,
      updatedAt: now,
    });

    store.orderTickets.unshift({
      id: orderId,
      restaurantId: rid,
      ownerUid: restaurant.ownerUid,
      orderNumber,
      source,
      orderType,
      ...(resolvedTableNumber ? { tableNumber: resolvedTableNumber } : {}),
      status: initialStatus,
      itemsCount: orderItems.length,
      readyCount: orderItems.filter((i) => i.done).length,
      itemSummaries: orderItems.map((i) => ({ name: i.name, qty: i.qty, done: i.done })),
      createdAt: now,
      updatedAt: now,
    });

    if (isStaffCreated && tableId) {
      const tbl = store.tables.find((t) => t.restaurantId === rid && t.id === tableId);
      if (tbl) {
        tbl.hallStatus = 'has_order';
        tbl.updatedAt = now;
      }
    }

    if (paidNow) {
      store.payments.unshift({
        id: makeId('pay'),
        restaurantId: rid,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        orderId,
        orderNumber,
        amount: total,
        method: paymentMethod,
        status: 'paid',
        recordedBy: staffName || 'Kassir',
        createdAt: now,
      });
    }

    recomputeRestaurantInventoryState(rid);
    saveStore();
    broadcastChange(rid);
    return { orderId, orderNumber };
  }

  app.post(
    '/api/restaurants/:restaurantId/orders',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      try {
        const result = createOrderInternal({
          restaurant: rest,
          body: req.body || {},
          allowStaffSource: true,
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Buyurtma xatosi.' });
      }
    },
  );

  app.post(
    '/api/restaurants/:restaurantId/orders/:orderId/advance',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const oid = String(req.params.orderId);
      const order = store.orders.find((o) => o.restaurantId === rid && o.id === oid);
      if (!order) {
        res.status(404).json({ error: 'Buyurtma topilmadi.' });
        return;
      }
      const itemIndex = Number(req.body?.itemIndex);
      const stationId = cleanStr(req.body?.stationId, 128);
      const mode = req.body?.mode === 'release' ? 'release' : 'work';

      const items = (order.items as Array<Record<string, unknown>>).map((it) => ({ ...it }));
      const item = items[itemIndex];
      if (!item) {
        res.status(400).json({ error: 'Mahsulot topilmadi.' });
        return;
      }

      const stages = (Array.isArray(item.stages) ? item.stages : []) as string[];
      const stationKey = `station:${stationId}`;
      const now = Date.now();
      const nowStr = new Date(now).toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const itemStartMs = Number(item.prepStartedAt || order.prepStartedAt || order.createdAt || now);
      const itemPrepMin = Number(item.prepMinutes || order.prepMinutes || 10);

      if (mode === 'release') {
        const current = Number(item.stageIndex || 0);
        let ret = -1;
        for (let i = 0; i < current; i++) {
          if (stages[i] === stationKey) {
            const j = stages.findIndex((x, k) => k > i && x === stationKey);
            if (j === current) {
              ret = j;
              break;
            }
          }
        }
        if (ret !== current) {
          res.status(400).json({ error: 'Oraliqdagi ish turkumi hali yakunlanmagan.' });
          return;
        }
        item.started = false;
        item.stageIndex = ret + 1;
        if (Number(item.stageIndex) >= stages.length) {
          item.done = true;
          item.readyAt = nowStr;
          item.completedAt = now;
          item.slaStatus = computeSlaStatusServer(itemStartMs, itemPrepMin, now);
        }
      } else {
        if (!item.started) {
          item.started = true;
        } else {
          item.started = false;
          item.stageIndex = Number(item.stageIndex || 0) + 1;
          if (Number(item.stageIndex) >= stages.length) {
            item.done = true;
            item.readyAt = nowStr;
            item.completedAt = now;
            item.slaStatus = computeSlaStatusServer(itemStartMs, itemPrepMin, now);
          }
        }
      }

      const allDone = items.length > 0 && items.every((i) => Boolean(i.done));
      const anyStarted = items.some((i) => Boolean(i.started) || Number(i.stageIndex || 0) > 0);
      const nextStatus = allDone
        ? 'ready'
        : anyStarted && (order.status === 'new' || order.status === 'accepted')
          ? 'preparing'
          : String(order.status);

      order.items = items;
      order.status = nextStatus;
      order.updatedAt = now;
      if (nextStatus === 'ready' && !order.readyAtMs) {
        order.readyAtMs = now;
        order.slaStatus = computeSlaStatusServer(
          Number(order.prepStartedAt || order.createdAt || now),
          Number(order.prepMinutes || 10),
          now,
        );
      }

      const ticket = store.orderTickets.find((t) => t.restaurantId === rid && t.id === oid);
      if (ticket) {
        ticket.status = nextStatus;
        ticket.readyCount = items.filter((i) => Boolean(i.done)).length;
        ticket.itemSummaries = items.map((i) => ({
          name: i.name,
          qty: i.qty,
          done: Boolean(i.done),
        }));
        ticket.updatedAt = now;
      }

      if (order.tableId && (nextStatus === 'preparing' || nextStatus === 'ready')) {
        const tbl = store.tables.find((t) => t.restaurantId === rid && t.id === order.tableId);
        if (tbl) {
          tbl.hallStatus = 'preparing';
          tbl.updatedAt = now;
        }
      }

      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  app.patch(
    '/api/restaurants/:restaurantId/orders/:orderId/status-payment',
    requireRestaurantAccess,
    (req, res) => {
      const rid = String(req.params.restaurantId);
      const oid = String(req.params.orderId);
      const rest = store.restaurants.find((r) => r.id === rid)!;
      const order = store.orders.find((o) => o.restaurantId === rid && o.id === oid);
      if (!order) {
        res.status(404).json({ error: 'Buyurtma topilmadi.' });
        return;
      }

      const now = Date.now();
      const prevStatus = String(order.status);
      const prevPayStatus = String(order.paymentStatus);
      const nextStatus = req.body?.status ? String(req.body.status) : prevStatus;
      const nextPayMethod = req.body?.paymentMethod
        ? String(req.body.paymentMethod)
        : String(order.paymentMethod);
      const nextPayStatus = req.body?.paymentStatus
        ? String(req.body.paymentStatus)
        : prevPayStatus;
      const nextPaidAmount =
        typeof req.body?.paidAmount === 'number'
          ? Math.max(0, req.body.paidAmount)
          : Number(order.paidAmount || 0);
      const recordedBy = cleanStr(req.body?.recordedBy, 120) || 'Xodim';
      const actorRole = cleanStr(req.body?.actorRole, 40) || 'staff';

      let items = (order.items as Array<Record<string, unknown>>).map((it) => ({ ...it }));
      if (nextStatus === 'ready' || nextStatus === 'served' || nextStatus === 'completed') {
        const nowStr = new Date(now).toLocaleTimeString('uz-UZ', {
          hour: '2-digit',
          minute: '2-digit',
        });
        items = items.map((it) => {
          const itemStart = Number(it.prepStartedAt || order.prepStartedAt || order.createdAt || now);
          const itemPrep = Number(it.prepMinutes || order.prepMinutes || 10);
          if (it.done) {
            return it.completedAt
              ? it
              : {
                  ...it,
                  completedAt: now,
                  slaStatus: computeSlaStatusServer(itemStart, itemPrep, now),
                };
          }
          return {
            ...it,
            done: true,
            started: false,
            readyAt: nowStr,
            completedAt: now,
            slaStatus: computeSlaStatusServer(itemStart, itemPrep, now),
          };
        });
        if (!order.readyAtMs) {
          order.readyAtMs = now;
          order.slaStatus = computeSlaStatusServer(
            Number(order.prepStartedAt || order.createdAt || now),
            Number(order.prepMinutes || 10),
            now,
          );
        }
      }

      order.status = nextStatus;
      order.paymentMethod = nextPayMethod;
      order.paymentStatus = nextPayStatus;
      order.paidAmount = nextPaidAmount;
      order.items = items;
      order.updatedAt = now;

      if (prevStatus !== 'cancelled' && nextStatus === 'cancelled') {
        const orderMovements = store.stockMovements.filter(
          (m) => m.restaurantId === rid && m.orderId === oid && m.type === 'out' && Number(m.qty || 0) > 0,
        );
        orderMovements.forEach((mov) => {
          const ing = store.ingredients.find(
            (x) => x.restaurantId === rid && x.id === String(mov.ingredientId),
          );
          const restoreQty = Number(mov.qty || 0);
          if (ing && restoreQty > 0) {
            ing.stockQty = Math.round((Number(ing.stockQty || 0) + restoreQty) * 100) / 100;
            ing.updatedAt = now;
            store.stockMovements.unshift({
              id: makeId('mov'),
              restaurantId: rid,
              ownerUid: rest.ownerUid,
              ingredientId: ing.id,
              ingredientName: ing.name,
              unit: ing.unit,
              type: 'restore',
              qty: restoreQty,
              orderId: oid,
              orderNumber: String(order.orderNumber),
              note: `Bekor qilingan buyurtma (${String(order.orderNumber)}) qaytarildi`,
              actorName: recordedBy,
              createdAt: now,
            });
          }
        });
        recomputeRestaurantInventoryState(rid);
      }

      const ticket = store.orderTickets.find((t) => t.restaurantId === rid && t.id === oid);
      if (ticket) {
        ticket.status = nextStatus;
        ticket.readyCount = items.filter((i) => Boolean(i.done)).length;
        ticket.itemSummaries = items.map((i) => ({
          name: i.name,
          qty: i.qty,
          done: Boolean(i.done),
        }));
        ticket.updatedAt = now;
      }

      if (order.tableId) {
        const tbl = store.tables.find((t) => t.restaurantId === rid && t.id === order.tableId);
        if (tbl) {
          tbl.hallStatus =
            nextStatus === 'completed' || nextStatus === 'cancelled'
              ? 'empty'
              : nextStatus === 'served'
                ? 'bill_requested'
                : nextStatus === 'preparing'
                  ? 'preparing'
                  : 'has_order';
          tbl.updatedAt = now;
        }
      }

      if (req.body?.paymentStatus && nextPayStatus !== 'unpaid' && nextPayStatus !== prevPayStatus) {
        store.payments.unshift({
          id: makeId('pay'),
          restaurantId: rid,
          ownerUid: rest.ownerUid,
          staffUids: rest.staffUids || [],
          orderId: oid,
          orderNumber: order.orderNumber,
          amount: nextPaidAmount || Number(order.total || 0),
          method: nextPayMethod,
          status: nextPayStatus,
          recordedBy,
          createdAt: now,
        });
      }

      store.auditLogs.unshift({
        id: makeId('log'),
        restaurantId: rid,
        ownerUid: rest.ownerUid,
        staffUids: rest.staffUids || [],
        actorName: recordedBy,
        actorRole,
        action: `Buyurtma ${String(order.orderNumber)} yangilandi`,
        details: `Holat: ${nextStatus} · To‘lov: ${nextPayStatus}`,
        createdAt: now,
      });

      if (req.body?.paymentStatus === 'paid' && prevPayStatus !== 'paid') {
        const customerName = cleanStr(order.customerName, 80) || 'Mehmon';
        const customerPhone = cleanStr(order.customerPhone, 30);
        const custKey =
          sanitizePhoneKey(customerPhone) ||
          `cust_name_${customerName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'guest'}`;
        const cust = store.customers.find((c) => c.restaurantId === rid && c.id === custKey);
        if (cust) {
          cust.name = customerName;
          cust.ordersCount = Number(cust.ordersCount || 0) + 1;
          cust.totalSpent = Number(cust.totalSpent || 0) + Number(order.total || 0);
          cust.lastOrderAt = now;
          cust.updatedAt = now;
        } else {
          store.customers.push({
            id: custKey,
            restaurantId: rid,
            ownerUid: rest.ownerUid,
            staffUids: rest.staffUids || [],
            name: customerName,
            phone: customerPhone,
            ordersCount: 1,
            totalSpent: Number(order.total || 0),
            lastOrderAt: now,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      saveStore();
      broadcastChange(rid);
      res.json({ ok: true });
    },
  );

  // --- Public Storefront & Guest Order Endpoints ---
  app.get('/api/public/restaurants', (_req, res) => {
    const list = store.restaurants.filter((r) => !r.paused).slice(0, 12);
    res.json({ restaurants: list });
  });

  app.get('/api/public/restaurant-by-code/:staffCode', (req, res) => {
    const code = decodeURIComponent(String(req.params.staffCode || ''));
    const rest = store.restaurants.find((r) => r.staffCode === code && !r.paused) || null;
    res.json({ restaurant: rest });
  });

  app.get('/api/public/storefront/:restaurantId', (req, res) => {
    const rid = String(req.params.restaurantId);
    const rest = store.restaurants.find((r) => r.id === rid && !r.paused);
    if (!rest) {
      res.status(404).json({ error: 'Restoran topilmadi.' });
      return;
    }
    recomputeRestaurantInventoryState(rid);
    res.json({
      categories: store.categories
        .filter((c) => c.restaurantId === rid && c.active === true)
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
      products: store.products
        .filter((p) => p.restaurantId === rid && p.active === true)
        .sort(
          (a, b) =>
            Number(Boolean(b.popular)) - Number(Boolean(a.popular)) ||
            String(a.name).localeCompare(String(b.name)),
        ),
      tables: store.tables
        .filter((t) => t.restaurantId === rid && t.active === true)
        .sort((a, b) => Number(a.number || 0) - Number(b.number || 0)),
      workflows: store.workflows.filter((w) => w.restaurantId === rid),
    });
  });

  app.get('/api/public/display/:restaurantId', (req, res) => {
    const rid = String(req.params.restaurantId);
    const tickets = store.orderTickets
      .filter((t) => t.restaurantId === rid)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    res.json({ tickets });
  });

  app.get('/api/public/ticket/:restaurantId/:orderId', (req, res) => {
    const rid = String(req.params.restaurantId);
    const oid = String(req.params.orderId);
    const ticket = store.orderTickets.find((t) => t.restaurantId === rid && t.id === oid) || null;
    res.json({ ticket });
  });

  app.post('/api/public/orders', (req, res) => {
    const rid = cleanStr(req.body?.restaurantId, 128);
    const rest = store.restaurants.find((r) => r.id === rid && !r.paused);
    if (!rest) {
      res.status(404).json({ error: 'Restoran topilmadi.' });
      return;
    }
    try {
      const result = createOrderInternal({
        restaurant: rest,
        body: req.body || {},
        allowStaffSource: false,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Buyurtma xatosi.' });
    }
  });

  app.post('/api/public/complaints', (req, res) => {
    const body = req.body || {};
    const rid = cleanStr(body.restaurantId, 128);
    const staffCode = cleanStr(body.staffCode, 120);
    const rest = store.restaurants.find(
      (r) => !r.paused && ((rid && r.id === rid) || (staffCode && r.staffCode === staffCode)),
    );
    if (!rest) {
      res.status(404).json({ error: 'Restoran topilmadi.' });
      return;
    }

    const message = cleanStr(body.message, 1000);
    if (message.length < 3) {
      res.status(400).json({ error: 'Iltimos, fikr yoki shikoyatingizni batafsil yozing.' });
      return;
    }

    const allowedCats = ['taom_sifati', 'kechikish', 'xizmat', 'tozalik', 'kassa_narx', 'taklif'];
    const category = allowedCats.includes(String(body.category))
      ? String(body.category)
      : 'taklif';
    const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 3)));
    const now = Date.now();
    const id = makeId('cmp');

    const tableNumber = cleanStr(body.tableNumber, 12);
    const orderNumber = cleanStr(body.orderNumber, 24);
    const customerName = cleanStr(body.customerName, 80);
    const customerPhone = cleanStr(body.customerPhone, 30);

    store.complaints.unshift({
      id,
      restaurantId: rest.id,
      ownerUid: rest.ownerUid,
      ...(tableNumber ? { tableNumber } : {}),
      ...(orderNumber ? { orderNumber } : {}),
      ...(customerName ? { customerName } : {}),
      ...(customerPhone ? { customerPhone } : {}),
      category,
      rating,
      message,
      status: 'new',
      createdAt: now,
      updatedAt: now,
    });

    saveStore();
    broadcastChange(rest.id);
    res.json({ id });
  });

  // --- Vite Dev Middleware OR Static Prod Assets ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FOOD server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
