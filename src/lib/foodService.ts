import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  firebaseConfig,
  formatAuthErrorUz,
  handleFirestoreError,
  normalizeLoginToEmail,
  OperationType,
} from './firebase';
import { FOOD_IMAGES } from './images';
import type {
  AuditLog,
  CategoryWorkflow,
  CustomerRecord,
  MenuCategory,
  Order,
  OrderItem,
  OrderSource,
  OrderStatus,
  OrderTicket,
  OrderType,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  ProductModifier,
  Restaurant,
  RestaurantAdmin,
  RestaurantTable,
  StaffMember,
  StaffRole,
  Station,
  StationType,
  TableHallStatus,
} from '../types/food';

export function makeId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  return `${cleanPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeStaffCode(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${slug || 'food'}-${rand}`;
}

export function sanitizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits ? `cust_${digits}` : '';
}

export function cleanString(val: string | undefined, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

// --- Super Admin Operations ---

export function subscribeAllAdmins(cb: (admins: RestaurantAdmin[]) => void): Unsubscribe {
  const path = 'restaurantAdmins';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => d.data() as RestaurantAdmin)),
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export function subscribeAllRestaurants(cb: (restaurants: Restaurant[]) => void): Unsubscribe {
  const path = 'restaurants';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => d.data() as Restaurant)),
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export async function provisionRestaurantAdminAccount(input: {
  name: string;
  loginOrEmail: string;
  password: string;
}): Promise<{ uid: string; email: string; login: string }> {
  const authEmail = normalizeLoginToEmail(input.loginOrEmail);
  const login = cleanString(input.loginOrEmail, 80);
  if (!authEmail) {
    throw new Error('Administrator logini yoki emailini kiriting.');
  }
  if (!input.password || input.password.length < 6) {
    throw new Error('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
  }

  const secondaryApp = initializeApp(firebaseConfig, `provision_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, input.password);
      const cleanName = cleanString(input.name, 120);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
      }
      return { uid: cred.user.uid, email: authEmail, login };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(
            secondaryAuth,
            authEmail,
            input.password,
          );
          return { uid: existingCred.user.uid, email: authEmail, login };
        } catch {
          throw new Error('Bu login/email allaqachon band. Boshqa login kiriting.');
        }
      }
      throw new Error(formatAuthErrorUz(err));
    }
  } finally {
    await firebaseSignOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function saveRestaurantAdmin(
  input: {
    id?: string;
    name: string;
    login?: string;
    email: string;
    phone?: string;
    ownerUid?: string;
    restaurantLimit: number;
    stationLimit: number;
    staffLimit: number;
    plan: string;
    paused?: boolean;
  },
): Promise<string> {
  const id = input.id || makeId('adm');
  const path = `restaurantAdmins/${id}`;
  const ref = doc(db, 'restaurantAdmins', id);
  const normalizedEmail = cleanString(input.email, 200).toLowerCase();
  const cleanLogin = cleanString(input.login, 80);
  const cleanOwnerUid = cleanString(input.ownerUid, 128);
  try {
    const existing = input.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      const prev = existing.data() as RestaurantAdmin;
      const payload: Record<string, unknown> = {
        ...prev,
        name: cleanString(input.name, 120),
        email: normalizedEmail,
        restaurantLimit: Math.max(1, Math.min(100, Number(input.restaurantLimit) || 1)),
        stationLimit: Math.max(2, Math.min(100, Number(input.stationLimit) || 8)),
        staffLimit: Math.max(1, Math.min(500, Number(input.staffLimit) || 20)),
        plan: cleanString(input.plan || 'Standart', 60),
        paused: Boolean(input.paused),
        updatedAt: serverTimestamp(),
      };
      if (cleanLogin) payload.login = cleanLogin;
      if (cleanOwnerUid) payload.ownerUid = cleanOwnerUid;
      if (cleanString(input.phone, 40)) {
        payload.phone = cleanString(input.phone, 40);
      } else {
        delete payload.phone;
      }
      await setDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        id,
        name: cleanString(input.name, 120),
        email: normalizedEmail,
        restaurantLimit: Math.max(1, Math.min(100, Number(input.restaurantLimit) || 1)),
        stationLimit: Math.max(2, Math.min(100, Number(input.stationLimit) || 8)),
        staffLimit: Math.max(1, Math.min(500, Number(input.staffLimit) || 20)),
        plan: cleanString(input.plan || 'Standart', 60),
        paused: Boolean(input.paused),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanLogin) payload.login = cleanLogin;
      if (cleanOwnerUid) payload.ownerUid = cleanOwnerUid;
      if (cleanString(input.phone, 40)) {
        payload.phone = cleanString(input.phone, 40);
      }
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleAdminPaused(admin: RestaurantAdmin): Promise<void> {
  const path = `restaurantAdmins/${admin.id}`;
  try {
    await updateDoc(doc(db, 'restaurantAdmins', admin.id), {
      paused: !admin.paused,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAdminRecord(adminId: string): Promise<void> {
  const path = `restaurantAdmins/${adminId}`;
  try {
    await deleteDoc(doc(db, 'restaurantAdmins', adminId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function toggleRestaurantPaused(r: Restaurant): Promise<void> {
  const path = `restaurants/${r.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', r.id), {
      paused: !r.paused,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateRestaurantLimitsBySuperAdmin(
  r: Restaurant,
  updates: { stationLimit: number; staffLimit: number; plan: string },
): Promise<void> {
  const path = `restaurants/${r.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', r.id), {
      stationLimit: Math.max(2, Math.min(100, Number(updates.stationLimit) || 8)),
      staffLimit: Math.max(1, Math.min(500, Number(updates.staffLimit) || 20)),
      plan: cleanString(updates.plan || 'Standart', 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRestaurantBySuperAdmin(restaurantId: string): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Restaurant Creation & Core Stations ---

export async function createRestaurantWithCoreStations(input: {
  adminId: string;
  ownerUid: string;
  name: string;
  restaurantType: string;
  address: string;
  stationLimit: number;
  staffLimit: number;
  plan: string;
  actorName: string;
}): Promise<string> {
  const restaurantId = makeId('rest');
  const staffCode = makeStaffCode(input.name);
  const kassaId = `${restaurantId}_kassa`;
  const razdashaId = `${restaurantId}_razdasha`;
  const logId = makeId('log');

  const batch = writeBatch(db);
  batch.set(doc(db, 'restaurants', restaurantId), {
    id: restaurantId,
    adminId: input.adminId,
    ownerUid: input.ownerUid,
    staffUids: [],
    name: cleanString(input.name, 120),
    restaurantType: cleanString(input.restaurantType || 'Restoran / Fast-food', 80),
    address: cleanString(input.address || 'Toshkent sh.', 240),
    staffCode,
    isOpen: true,
    paused: false,
    staffLimit: Math.max(1, Math.min(500, input.staffLimit)),
    stationLimit: Math.max(2, Math.min(100, input.stationLimit)),
    plan: cleanString(input.plan || 'Standart', 60),
    nextOrderSeq: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'restaurants', restaurantId, 'stations', kassaId), {
    id: kassaId,
    restaurantId,
    ownerUid: input.ownerUid,
    staffUids: [],
    name: 'Kassa',
    description: 'Barcha buyurtmalar va to‘lovlar birlashadigan markaziy kassa',
    stationType: 'kassa',
    isCore: true,
    active: true,
    sortOrder: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'restaurants', restaurantId, 'stations', razdashaId), {
    id: razdashaId,
    restaurantId,
    ownerUid: input.ownerUid,
    staffUids: [],
    name: 'Razdasha',
    description: 'Tayyor mahsulotlarni jamlash va mijozga topshirish bo‘limi',
    stationType: 'razdasha',
    isCore: true,
    active: true,
    sortOrder: 2,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'restaurants', restaurantId, 'auditLogs', logId), {
    id: logId,
    restaurantId,
    ownerUid: input.ownerUid,
    staffUids: [],
    actorName: cleanString(input.actorName, 120) || 'Admin',
    actorRole: 'admin',
    action: 'Restoran yaratildi',
    details: `${cleanString(input.name, 120)} (Kassa va Razdasha avtomatik qo‘shildi)`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return restaurantId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${restaurantId}`);
  }
}

// --- Demo Restaurant Seed (1-Click Full Working Ecosystem) ---

export async function seedDemoRestaurantForUser(params: {
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  adminId?: string;
  isSuperAdmin?: boolean;
}): Promise<string> {
  const { ownerUid, ownerEmail, ownerName, isSuperAdmin } = params;
  let adminId = params.adminId || '';

  if (!adminId) {
    if (isSuperAdmin) {
      adminId = await saveRestaurantAdmin({
        name: ownerName || 'Demo Restoran Egasi',
        email: ownerEmail,
        phone: '998901234567',
        restaurantLimit: 10,
        stationLimit: 10,
        staffLimit: 30,
        plan: 'Pro',
        paused: false,
      });
      await updateDoc(doc(db, 'restaurantAdmins', adminId), {
        ownerUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      adminId = `self_${ownerUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)}`;
    }
  }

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

  // Batch 1: Restaurant + Core & Demo Stations + Categories
  const batch1 = writeBatch(db);
  batch1.set(doc(db, 'restaurants', restaurantId), {
    id: restaurantId,
    adminId,
    ownerUid,
    staffUids: [],
    name: 'FOOD Burger & Grill',
    restaurantType: 'Burger, Lavash, Pitsa & Ichimliklar',
    address: 'Toshkent sh., Amir Temur ko‘chasi 42',
    staffCode,
    isOpen: true,
    paused: false,
    staffLimit: 30,
    stationLimit: 10,
    plan: 'Pro',
    nextOrderSeq: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const demoStations: Array<{
    id: string;
    name: string;
    description: string;
    stationType: StationType;
    isCore: boolean;
    sortOrder: number;
  }> = [
    {
      id: kassaId,
      name: 'Kassa',
      description: 'QR, onlayn va ofitsiant buyurtmalarini birlashtiruvchi markaziy kassa',
      stationType: 'kassa',
      isCore: true,
      sortOrder: 1,
    },
    {
      id: oshxonaId,
      name: 'Oshxona',
      description: 'Burger, lavash, pitsa va issiq taomlar tayyorlash bo‘limi',
      stationType: 'oshxona',
      isCore: false,
      sortOrder: 2,
    },
    {
      id: barId,
      name: 'Bar',
      description: 'Salqin ichimliklar, limonad va qahva bo‘limi',
      stationType: 'bar',
      isCore: false,
      sortOrder: 3,
    },
    {
      id: razdashaId,
      name: 'Razdasha',
      description: 'Tayyor buyurtmalarni jamlash va topshirish punkti',
      stationType: 'razdasha',
      isCore: true,
      sortOrder: 4,
    },
  ];

  demoStations.forEach((st) => {
    batch1.set(doc(db, 'restaurants', restaurantId, 'stations', st.id), {
      id: st.id,
      restaurantId,
      ownerUid,
      staffUids: [],
      name: st.name,
      description: st.description,
      stationType: st.stationType,
      isCore: st.isCore,
      active: true,
      sortOrder: st.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const demoCategories = [
    { id: catBurgers, name: 'Burgerlar', sortOrder: 1 },
    { id: catLavash, name: 'Lavashlar', sortOrder: 2 },
    { id: catPizzas, name: 'Pizzalar', sortOrder: 3 },
    { id: catSides, name: 'Garnir va Salatlar', sortOrder: 4 },
    { id: catDrinks, name: 'Ichimliklar', sortOrder: 5 },
  ];

  demoCategories.forEach((cat) => {
    batch1.set(doc(db, 'restaurants', restaurantId, 'categories', cat.id), {
      id: cat.id,
      restaurantId,
      ownerUid,
      name: cat.name,
      sortOrder: cat.sortOrder,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch1.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${restaurantId}`);
  }

  // Batch 2: Products + Workflows + Tables + Staff + Audit Log
  // (Categories already committed above so exists(categories/$(categoryId)) passes!)
  const batch2 = writeBatch(db);

  const demoProducts: Array<{
    id: string;
    categoryId: string;
    name: string;
    description: string;
    price: number;
    discountPrice?: number;
    imageUrl: string;
    prepMinutes: number;
    stationId: string;
    popular: boolean;
    modifiers: ProductModifier[];
  }> = [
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
    },
  ];

  demoProducts.forEach((p) => {
    const payload: Record<string, unknown> = {
      id: p.id,
      restaurantId,
      ownerUid,
      categoryId: p.categoryId,
      name: p.name,
      description: p.description,
      price: p.price,
      imageUrl: p.imageUrl,
      prepMinutes: p.prepMinutes,
      stationId: p.stationId,
      available: true,
      active: true,
      popular: p.popular,
      modifiers: p.modifiers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof p.discountPrice === 'number') {
      payload.discountPrice = p.discountPrice;
    }
    batch2.set(doc(db, 'restaurants', restaurantId, 'products', p.id), payload);
  });

  // Workflows per category
  const workflowMap: Array<{ categoryId: string; stages: string[] }> = [
    { categoryId: catBurgers, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catLavash, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catPizzas, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catSides, stages: [`station:${oshxonaId}`, `station:${razdashaId}`] },
    { categoryId: catDrinks, stages: [`station:${barId}`, `station:${razdashaId}`] },
  ];
  workflowMap.forEach((wf) => {
    batch2.set(doc(db, 'restaurants', restaurantId, 'workflows', wf.categoryId), {
      id: wf.categoryId,
      restaurantId,
      ownerUid,
      staffUids: [],
      categoryId: wf.categoryId,
      stages: wf.stages,
      updatedAt: serverTimestamp(),
    });
  });

  // Tables 1..6
  for (let n = 1; n <= 6; n++) {
    const tid = makeId('tbl');
    batch2.set(doc(db, 'restaurants', restaurantId, 'tables', tid), {
      id: tid,
      restaurantId,
      ownerUid,
      staffUids: [],
      number: String(n),
      name: `${n}-stol`,
      capacity: n <= 2 ? 2 : n <= 4 ? 4 : 6,
      active: true,
      hallStatus: 'empty',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Demo Staff across Kassa, Oshxona, Bar, Razdasha, Ofitsiant
  const demoStaff: Array<{
    name: string;
    login: string;
    pinCode: string;
    role: StaffRole;
    stationId: string;
  }> = [
    { name: 'Sardor Karimov', login: 'kassa1', pinCode: '1111', role: 'kassir', stationId: kassaId },
    { name: 'Ali Valiyev', login: 'oshxona1', pinCode: '2222', role: 'oshxona', stationId: oshxonaId },
    { name: 'Vali Toshmatov', login: 'bar1', pinCode: '3333', role: 'bar', stationId: barId },
    { name: 'Jasur Alimov', login: 'razdasha1', pinCode: '4444', role: 'razdasha', stationId: razdashaId },
    { name: 'Madina Saidova', login: 'ofitsiant1', pinCode: '5555', role: 'ofitsiant', stationId: razdashaId },
  ];

  demoStaff.forEach((st) => {
    const sid = makeId('stf');
    batch2.set(doc(db, 'restaurants', restaurantId, 'staff', sid), {
      id: sid,
      restaurantId,
      ownerUid,
      staffUids: [],
      name: st.name,
      login: st.login,
      pinCode: st.pinCode,
      role: st.role,
      stationId: st.stationId,
      stationIds: [st.stationId],
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const logId = makeId('log');
  batch2.set(doc(db, 'restaurants', restaurantId, 'auditLogs', logId), {
    id: logId,
    restaurantId,
    ownerUid,
    staffUids: [],
    actorName: cleanString(ownerName, 120) || 'Admin',
    actorRole: 'admin',
    action: 'Demo restoran to‘liq yaratildi',
    details: 'Menyu, ish turkumlari, 6 ta stol QR-kodi va 5 ta xodim sozlandi.',
    createdAt: serverTimestamp(),
  });

  try {
    await batch2.commit();
    return restaurantId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${restaurantId}`);
  }
}

// --- Restaurant Owner Subscriptions ---

export function subscribeOwnerRestaurants(
  ownerUid: string,
  cb: (restaurants: Restaurant[]) => void,
): Unsubscribe {
  const path = 'restaurants';
  return onSnapshot(
    query(collection(db, path), where('ownerUid', '==', ownerUid)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Restaurant);
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export function subscribeRestaurantDoc(
  restaurantId: string,
  cb: (restaurant: Restaurant | null) => void,
): Unsubscribe {
  const path = `restaurants/${restaurantId}`;
  return onSnapshot(
    doc(db, 'restaurants', restaurantId),
    (snap) => cb(snap.exists() ? (snap.data() as Restaurant) : null),
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}

export async function getRestaurantByStaffCode(staffCode: string): Promise<Restaurant | null> {
  const path = 'restaurants';
  try {
    const q = query(
      collection(db, path),
      where('staffCode', '==', staffCode),
      where('paused', '==', false),
      limit(1),
    );
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as Restaurant);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribePublicRestaurantStorefront(
  restaurantId: string,
  callbacks: {
    onCategories: (items: MenuCategory[]) => void;
    onProducts: (items: Product[]) => void;
    onTables: (items: RestaurantTable[]) => void;
    onWorkflows: (items: CategoryWorkflow[]) => void;
  },
): Unsubscribe {
  const u1 = onSnapshot(
    query(collection(db, 'restaurants', restaurantId, 'categories'), where('active', '==', true)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as MenuCategory);
      list.sort((a, b) => a.sortOrder - b.sortOrder);
      callbacks.onCategories(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/categories`),
  );

  const u2 = onSnapshot(
    query(collection(db, 'restaurants', restaurantId, 'products'), where('active', '==', true)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Product);
      list.sort((a, b) => Number(b.popular) - Number(a.popular) || a.name.localeCompare(b.name));
      callbacks.onProducts(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/products`),
  );

  const u3 = onSnapshot(
    query(collection(db, 'restaurants', restaurantId, 'tables'), where('active', '==', true)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as RestaurantTable);
      list.sort((a, b) => Number(a.number) - Number(b.number));
      callbacks.onTables(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/tables`),
  );

  const u4 = onSnapshot(
    query(
      collection(db, 'restaurants', restaurantId, 'workflows'),
      where('restaurantId', '==', restaurantId),
    ),
    (snap) => callbacks.onWorkflows(snap.docs.map((d) => d.data() as CategoryWorkflow)),
    (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/workflows`),
  );

  return () => {
    u1();
    u2();
    u3();
    u4();
  };
}

export function subscribeRestaurantOperations(
  restaurantId: string,
  callbacks: {
    onStations?: (items: Station[]) => void;
    onCategories?: (items: MenuCategory[]) => void;
    onProducts?: (items: Product[]) => void;
    onWorkflows?: (items: CategoryWorkflow[]) => void;
    onTables?: (items: RestaurantTable[]) => void;
    onStaff?: (items: StaffMember[]) => void;
    onOrders?: (items: Order[]) => void;
    onCustomers?: (items: CustomerRecord[]) => void;
    onPayments?: (items: PaymentRecord[]) => void;
    onAuditLogs?: (items: AuditLog[]) => void;
  },
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  if (callbacks.onStations) {
    const fn = callbacks.onStations;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'stations'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Station);
          list.sort((a, b) => a.sortOrder - b.sortOrder);
          fn(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/stations`),
      ),
    );
  }

  if (callbacks.onCategories) {
    const fn = callbacks.onCategories;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'categories'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as MenuCategory);
          list.sort((a, b) => a.sortOrder - b.sortOrder);
          fn(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/categories`),
      ),
    );
  }

  if (callbacks.onProducts) {
    const fn = callbacks.onProducts;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'products'),
        (snap) => fn(snap.docs.map((d) => d.data() as Product)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/products`),
      ),
    );
  }

  if (callbacks.onWorkflows) {
    const fn = callbacks.onWorkflows;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'workflows'),
        (snap) => fn(snap.docs.map((d) => d.data() as CategoryWorkflow)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/workflows`),
      ),
    );
  }

  if (callbacks.onTables) {
    const fn = callbacks.onTables;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'tables'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as RestaurantTable);
          list.sort((a, b) => Number(a.number) - Number(b.number));
          fn(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/tables`),
      ),
    );
  }

  if (callbacks.onStaff) {
    const fn = callbacks.onStaff;
    unsubs.push(
      onSnapshot(
        collection(db, 'restaurants', restaurantId, 'staff'),
        (snap) => fn(snap.docs.map((d) => d.data() as StaffMember)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/staff`),
      ),
    );
  }

  if (callbacks.onOrders) {
    const fn = callbacks.onOrders;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants', restaurantId, 'orders'), orderBy('createdAt', 'desc')),
        (snap) => fn(snap.docs.map((d) => d.data() as Order)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/orders`),
      ),
    );
  }

  if (callbacks.onCustomers) {
    const fn = callbacks.onCustomers;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants', restaurantId, 'customers'), orderBy('totalSpent', 'desc')),
        (snap) => fn(snap.docs.map((d) => d.data() as CustomerRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/customers`),
      ),
    );
  }

  if (callbacks.onPayments) {
    const fn = callbacks.onPayments;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants', restaurantId, 'payments'), orderBy('createdAt', 'desc')),
        (snap) => fn(snap.docs.map((d) => d.data() as PaymentRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/payments`),
      ),
    );
  }

  if (callbacks.onAuditLogs) {
    const fn = callbacks.onAuditLogs;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants', restaurantId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => fn(snap.docs.map((d) => d.data() as AuditLog)),
        (err) => handleFirestoreError(err, OperationType.LIST, `restaurants/${restaurantId}/auditLogs`),
      ),
    );
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribePublicDisplayTickets(
  restaurantId: string,
  cb: (tickets: OrderTicket[]) => void,
): Unsubscribe {
  const path = `restaurants/${restaurantId}/orderTickets`;
  return onSnapshot(
    query(collection(db, 'restaurants', restaurantId, 'orderTickets'), where('restaurantId', '==', restaurantId)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as OrderTicket);
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export function subscribeOrderTicket(
  restaurantId: string,
  orderId: string,
  cb: (ticket: OrderTicket | null) => void,
): Unsubscribe {
  const path = `restaurants/${restaurantId}/orderTickets/${orderId}`;
  return onSnapshot(
    doc(db, 'restaurants', restaurantId, 'orderTickets', orderId),
    (snap) => cb(snap.exists() ? (snap.data() as OrderTicket) : null),
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}

// --- Restaurant Admin CRUD Operations ---

export async function updateRestaurantSettings(
  restaurantId: string,
  updates: { name: string; restaurantType: string; address: string; isOpen: boolean },
): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId), {
      name: cleanString(updates.name, 120),
      restaurantType: cleanString(updates.restaurantType, 80),
      address: cleanString(updates.address, 240),
      isOpen: Boolean(updates.isOpen),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveStation(
  restaurant: Restaurant,
  input: {
    id?: string;
    name: string;
    description?: string;
    stationType: StationType;
    isCore?: boolean;
    active?: boolean;
    sortOrder?: number;
  },
): Promise<string> {
  const id = input.id || makeId('st');
  const ref = doc(db, 'restaurants', restaurant.id, 'stations', id);
  const path = `restaurants/${restaurant.id}/stations/${id}`;
  try {
    const existing = input.id ? await getDoc(ref) : null;
    const desc = cleanString(input.description, 240);
    if (existing && existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        name: cleanString(input.name, 80),
        stationType: input.stationType,
        active: input.active !== false,
        sortOrder: Number(input.sortOrder) || 10,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        updatedAt: serverTimestamp(),
      };
      if (desc) updatePayload.description = desc;
      await updateDoc(ref, updatePayload);
    } else {
      const payload: Record<string, unknown> = {
        id,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        name: cleanString(input.name, 80),
        stationType: input.stationType,
        isCore: Boolean(input.isCore),
        active: input.active !== false,
        sortOrder: Number(input.sortOrder) || 10,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (desc) payload.description = desc;
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStation(restaurantId: string, stationId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/stations/${stationId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'stations', stationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCategory(
  restaurant: Restaurant,
  input: { id?: string; name: string; sortOrder: number; active: boolean },
): Promise<string> {
  const id = input.id || makeId('cat');
  const ref = doc(db, 'restaurants', restaurant.id, 'categories', id);
  const path = `restaurants/${restaurant.id}/categories/${id}`;
  try {
    const existing = input.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      await updateDoc(ref, {
        name: cleanString(input.name, 80),
        sortOrder: Number(input.sortOrder) || 1,
        active: Boolean(input.active),
        ownerUid: restaurant.ownerUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        name: cleanString(input.name, 80),
        sortOrder: Number(input.sortOrder) || 1,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCategory(restaurantId: string, categoryId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProduct(
  restaurant: Restaurant,
  input: {
    id?: string;
    categoryId: string;
    name: string;
    description?: string;
    price: number;
    discountPrice?: number;
    imageUrl?: string;
    prepMinutes: number;
    stationId?: string;
    available: boolean;
    active: boolean;
    popular: boolean;
    modifiers: ProductModifier[];
  },
): Promise<string> {
  const id = input.id || makeId('prod');
  const ref = doc(db, 'restaurants', restaurant.id, 'products', id);
  const path = `restaurants/${restaurant.id}/products/${id}`;

  const desc = cleanString(input.description, 400);
  const imageUrl = cleanString(input.imageUrl, 500);
  const stationId = cleanString(input.stationId, 128);

  try {
    const existing = input.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      const payload: Record<string, unknown> = {
        categoryId: input.categoryId,
        name: cleanString(input.name, 120),
        price: Math.max(0, Number(input.price) || 0),
        prepMinutes: Math.max(0, Math.min(240, Number(input.prepMinutes) || 10)),
        available: Boolean(input.available),
        active: Boolean(input.active),
        popular: Boolean(input.popular),
        modifiers: (input.modifiers || []).slice(0, 20),
        ownerUid: restaurant.ownerUid,
        updatedAt: serverTimestamp(),
      };
      if (desc) payload.description = desc;
      if (typeof input.discountPrice === 'number' && input.discountPrice > 0) {
        payload.discountPrice = input.discountPrice;
      }
      if (imageUrl) payload.imageUrl = imageUrl;
      if (stationId) payload.stationId = stationId;
      await updateDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        id,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        categoryId: input.categoryId,
        name: cleanString(input.name, 120),
        price: Math.max(0, Number(input.price) || 0),
        prepMinutes: Math.max(0, Math.min(240, Number(input.prepMinutes) || 10)),
        available: Boolean(input.available),
        active: Boolean(input.active),
        popular: Boolean(input.popular),
        modifiers: (input.modifiers || []).slice(0, 20),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (desc) payload.description = desc;
      if (typeof input.discountPrice === 'number' && input.discountPrice > 0) {
        payload.discountPrice = input.discountPrice;
      }
      if (imageUrl) payload.imageUrl = imageUrl;
      if (stationId) payload.stationId = stationId;
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleProductAvailability(
  restaurantId: string,
  product: Product,
): Promise<void> {
  const path = `restaurants/${restaurantId}/products/${product.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'products', product.id), {
      available: !product.available,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(restaurantId: string, productId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCategoryWorkflow(
  restaurant: Restaurant,
  categoryId: string,
  stages: string[],
): Promise<void> {
  const ref = doc(db, 'restaurants', restaurant.id, 'workflows', categoryId);
  const path = `restaurants/${restaurant.id}/workflows/${categoryId}`;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        stages: stages.slice(0, 20),
        staffUids: restaurant.staffUids || [],
        ownerUid: restaurant.ownerUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: categoryId,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        categoryId,
        stages: stages.slice(0, 20),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveTable(
  restaurant: Restaurant,
  input: {
    id?: string;
    number: string;
    name: string;
    capacity: number;
    active: boolean;
    hallStatus?: TableHallStatus;
  },
): Promise<string> {
  const id = input.id || makeId('tbl');
  const ref = doc(db, 'restaurants', restaurant.id, 'tables', id);
  const path = `restaurants/${restaurant.id}/tables/${id}`;
  try {
    const existing = input.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      await updateDoc(ref, {
        number: cleanString(input.number, 12),
        name: cleanString(input.name || `Stol ${input.number}`, 80),
        capacity: Math.max(1, Math.min(50, Number(input.capacity) || 4)),
        active: Boolean(input.active),
        hallStatus: input.hallStatus || (input.active ? 'empty' : 'closed'),
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        number: cleanString(input.number, 12),
        name: cleanString(input.name || `Stol ${input.number}`, 80),
        capacity: Math.max(1, Math.min(50, Number(input.capacity) || 4)),
        active: Boolean(input.active),
        hallStatus: input.hallStatus || (input.active ? 'empty' : 'closed'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateTableHallStatus(
  restaurantId: string,
  tableId: string,
  hallStatus: TableHallStatus,
): Promise<void> {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId), {
      hallStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTable(restaurantId: string, tableId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveStaffMember(
  restaurant: Restaurant,
  input: {
    id?: string;
    name: string;
    phone?: string;
    email?: string;
    login: string;
    pinCode: string;
    role: StaffRole;
    stationId: string;
    stationIds: string[];
    active: boolean;
  },
): Promise<string> {
  const id = input.id || makeId('stf');
  const ref = doc(db, 'restaurants', restaurant.id, 'staff', id);
  const path = `restaurants/${restaurant.id}/staff/${id}`;
  const phone = cleanString(input.phone, 40);
  const email = cleanString(input.email, 200);
  const stationIds = Array.from(new Set([input.stationId, ...(input.stationIds || [])])).filter(Boolean).slice(0, 10);

  try {
    const existing = input.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      const payload: Record<string, unknown> = {
        name: cleanString(input.name, 120),
        login: cleanString(input.login, 60),
        pinCode: cleanString(input.pinCode, 32),
        role: input.role,
        stationId: input.stationId,
        stationIds,
        active: Boolean(input.active),
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        updatedAt: serverTimestamp(),
      };
      if (phone) payload.phone = phone;
      if (email) payload.email = email;
      await updateDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        id,
        restaurantId: restaurant.id,
        ownerUid: restaurant.ownerUid,
        staffUids: restaurant.staffUids || [],
        name: cleanString(input.name, 120),
        login: cleanString(input.login, 60),
        pinCode: cleanString(input.pinCode, 32),
        role: input.role,
        stationId: input.stationId,
        stationIds,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (phone) payload.phone = phone;
      if (email) payload.email = email;
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStaffMember(restaurantId: string, staffId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/staff/${staffId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'staff', staffId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Unified Order Creation & Lifecycle ---

export interface CartDraftItem {
  product: Product;
  qty: number;
  modifiers: ProductModifier[];
  note?: string;
}

export async function submitUnifiedOrder(params: {
  restaurant: Restaurant;
  source: OrderSource;
  orderType: OrderType;
  table?: RestaurantTable | null;
  tableNumberFallback?: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress?: string;
  note?: string;
  paymentMethod: PaymentMethod;
  markPaidImmediately?: boolean;
  items: CartDraftItem[];
  workflows: CategoryWorkflow[];
  idempotencyKey: string;
  staff?: StaffMember | null;
  kassaStationId?: string;
}): Promise<{ orderId: string; orderNumber: string }> {
  const {
    restaurant,
    source,
    orderType,
    table,
    tableNumberFallback,
    customerName,
    customerPhone,
    deliveryAddress,
    note,
    paymentMethod,
    markPaidImmediately,
    items,
    workflows,
    idempotencyKey,
    staff,
    kassaStationId,
  } = params;

  const isStaffCreated = source === 'KASSA' || source === 'OFITSIANT';
  const orderId = makeId('ord');
  const seqSuffix = String(Math.floor(100 + (Date.now() % 900)));
  const orderNumber = `#${seqSuffix}`;

  const workflowByCat = new Map<string, string[]>();
  workflows.forEach((w) => workflowByCat.set(w.categoryId, w.stages || []));

  const orderItems: OrderItem[] = items.map((entry) => {
    const basePrice =
      typeof entry.product.discountPrice === 'number' && entry.product.discountPrice > 0
        ? entry.product.discountPrice
        : entry.product.price;
    const modsTotal = (entry.modifiers || []).reduce((sum, m) => sum + (Number(m.price) || 0), 0);
    const unitPrice = Math.max(0, basePrice + modsTotal);

    let stages = workflowByCat.get(entry.product.categoryId) || [];
    if (!stages.length && entry.product.stationId) {
      stages = [`station:${entry.product.stationId}`];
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

    const itemObj: OrderItem = {
      productId: entry.product.id,
      categoryId: entry.product.categoryId,
      name: cleanString(entry.product.name, 120),
      unitPrice,
      qty: Math.max(1, Math.min(99, entry.qty)),
      modifiers: entry.modifiers || [],
      stages,
      stageIndex: initialStage,
      started: false,
      done: stages.length === 0,
    };
    const itemNote = cleanString(entry.note, 160);
    if (itemNote) itemObj.note = itemNote;
    return itemObj;
  });

  const subtotal = orderItems.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
  const deliveryFee = orderType === 'delivery' ? 12000 : 0;
  const total = subtotal + deliveryFee;

  const paidNow = isStaffCreated && markPaidImmediately;
  const initialStatus: OrderStatus = isStaffCreated
    ? orderItems.every((i) => i.done)
      ? 'ready'
      : 'accepted'
    : 'new';

  const orderPayload: Record<string, unknown> = {
    id: orderId,
    restaurantId: restaurant.id,
    ownerUid: restaurant.ownerUid,
    staffUids: restaurant.staffUids || [],
    orderNumber,
    source,
    orderType,
    customerName: cleanString(customerName || 'Mehmon', 80),
    status: initialStatus,
    paymentMethod,
    paymentStatus: paidNow ? 'paid' : 'unpaid',
    paidAmount: paidNow ? total : 0,
    subtotal,
    discountAmount: 0,
    total,
    idempotencyKey: cleanString(idempotencyKey, 128) || makeId('idem'),
    items: orderItems,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const resolvedTableNumber = cleanString(table?.number || tableNumberFallback, 12);
  if (table?.id) orderPayload.tableId = table.id;
  if (resolvedTableNumber) orderPayload.tableNumber = resolvedTableNumber;
  const phoneClean = cleanString(customerPhone, 30);
  if (phoneClean) orderPayload.customerPhone = phoneClean;
  const addrClean = cleanString(deliveryAddress, 240);
  if (addrClean) orderPayload.deliveryAddress = addrClean;
  const noteClean = cleanString(note, 300);
  if (noteClean) orderPayload.note = noteClean;
  if (staff?.id) orderPayload.staffId = staff.id;
  if (staff?.name) orderPayload.staffName = cleanString(staff.name, 120);

  const ticketPayload: Record<string, unknown> = {
    id: orderId,
    restaurantId: restaurant.id,
    ownerUid: restaurant.ownerUid,
    orderNumber,
    source,
    orderType,
    status: initialStatus,
    itemsCount: orderItems.length,
    readyCount: orderItems.filter((i) => i.done).length,
    itemSummaries: orderItems.map((i) => ({ name: i.name, qty: i.qty, done: i.done })),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (resolvedTableNumber) ticketPayload.tableNumber = resolvedTableNumber;

  const batch = writeBatch(db);
  batch.set(doc(db, 'restaurants', restaurant.id, 'orders', orderId), orderPayload);
  batch.set(doc(db, 'restaurants', restaurant.id, 'orderTickets', orderId), ticketPayload);

  if (isStaffCreated && table?.id) {
    batch.update(doc(db, 'restaurants', restaurant.id, 'tables', table.id), {
      hallStatus: 'has_order',
      updatedAt: serverTimestamp(),
    });
  }

  if (paidNow) {
    const payId = makeId('pay');
    batch.set(doc(db, 'restaurants', restaurant.id, 'payments', payId), {
      id: payId,
      restaurantId: restaurant.id,
      ownerUid: restaurant.ownerUid,
      staffUids: restaurant.staffUids || [],
      orderId,
      orderNumber,
      amount: total,
      method: paymentMethod,
      status: 'paid',
      recordedBy: cleanString(staff?.name || 'Kassir', 120),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { orderId, orderNumber };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${restaurant.id}/orders/${orderId}`);
  }
}

export async function advanceOrderItemStage(params: {
  restaurant: Restaurant;
  order: Order;
  itemIndex: number;
  stationId: string;
  mode?: 'work' | 'release';
}): Promise<void> {
  const { restaurant, order, itemIndex, stationId, mode = 'work' } = params;
  const items = order.items.map((it) => ({ ...it }));
  const item = items[itemIndex];
  if (!item) return;

  const stages = item.stages || [];
  const stationKey = `station:${stationId}`;
  const nowStr = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });

  if (mode === 'release') {
    const current = item.stageIndex;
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
      throw new Error('Oraliqdagi ish turkumi hali yakunlanmagan.');
    }
    item.started = false;
    item.stageIndex = ret + 1;
    if (item.stageIndex >= stages.length) {
      item.done = true;
      item.readyAt = nowStr;
    }
  } else {
    if (!item.started) {
      item.started = true;
    } else {
      item.started = false;
      item.stageIndex += 1;
      if (item.stageIndex >= stages.length) {
        item.done = true;
        item.readyAt = nowStr;
      }
    }
  }

  const allDone = items.length > 0 && items.every((i) => i.done);
  const anyStarted = items.some((i) => i.started || i.stageIndex > 0);
  const nextStatus: OrderStatus = allDone
    ? 'ready'
    : anyStarted && (order.status === 'new' || order.status === 'accepted')
      ? 'preparing'
      : order.status;

  const readyCount = items.filter((i) => i.done).length;

  const batch = writeBatch(db);
  batch.update(doc(db, 'restaurants', restaurant.id, 'orders', order.id), {
    items,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'restaurants', restaurant.id, 'orderTickets', order.id), {
    status: nextStatus,
    readyCount,
    itemSummaries: items.map((i) => ({ name: i.name, qty: i.qty, done: i.done })),
    updatedAt: serverTimestamp(),
  });

  if (order.tableId && (nextStatus === 'preparing' || nextStatus === 'ready')) {
    batch.update(doc(db, 'restaurants', restaurant.id, 'tables', order.tableId), {
      hallStatus: 'preparing',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `restaurants/${restaurant.id}/orders/${order.id}`);
  }
}

export async function updateOrderStatusAndPayment(params: {
  restaurant: Restaurant;
  order: Order;
  status?: OrderStatus;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paidAmount?: number;
  recordedBy: string;
  actorRole: string;
}): Promise<void> {
  const { restaurant, order, status, paymentMethod, paymentStatus, paidAmount, recordedBy, actorRole } = params;
  const nextStatus = status ?? order.status;
  const nextPayMethod = paymentMethod ?? order.paymentMethod;
  const nextPayStatus = paymentStatus ?? order.paymentStatus;
  const nextPaidAmount = typeof paidAmount === 'number' ? Math.max(0, paidAmount) : order.paidAmount;

  let items = order.items;
  if (nextStatus === 'ready' || nextStatus === 'served' || nextStatus === 'completed') {
    const nowStr = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
    items = order.items.map((it) => (it.done ? it : { ...it, done: true, started: false, readyAt: nowStr }));
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'restaurants', restaurant.id, 'orders', order.id), {
    status: nextStatus,
    paymentMethod: nextPayMethod,
    paymentStatus: nextPayStatus,
    paidAmount: nextPaidAmount,
    items,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'restaurants', restaurant.id, 'orderTickets', order.id), {
    status: nextStatus,
    readyCount: items.filter((i) => i.done).length,
    itemSummaries: items.map((i) => ({ name: i.name, qty: i.qty, done: i.done })),
    updatedAt: serverTimestamp(),
  });

  if (order.tableId) {
    const tableNext: TableHallStatus =
      nextStatus === 'completed' || nextStatus === 'cancelled'
        ? 'empty'
        : nextStatus === 'served'
          ? 'bill_requested'
          : nextStatus === 'preparing'
            ? 'preparing'
            : 'has_order';
    batch.update(doc(db, 'restaurants', restaurant.id, 'tables', order.tableId), {
      hallStatus: tableNext,
      updatedAt: serverTimestamp(),
    });
  }

  // Record payment ledger entry if paymentStatus transitioned to paid / partial / refunded
  if (paymentStatus && paymentStatus !== 'unpaid' && paymentStatus !== order.paymentStatus) {
    const payId = makeId('pay');
    batch.set(doc(db, 'restaurants', restaurant.id, 'payments', payId), {
      id: payId,
      restaurantId: restaurant.id,
      ownerUid: restaurant.ownerUid,
      staffUids: restaurant.staffUids || [],
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: nextPaidAmount || order.total,
      method: nextPayMethod,
      status: paymentStatus,
      recordedBy: cleanString(recordedBy, 120) || 'Kassir',
      createdAt: serverTimestamp(),
    });
  }

  const logId = makeId('log');
  batch.set(doc(db, 'restaurants', restaurant.id, 'auditLogs', logId), {
    id: logId,
    restaurantId: restaurant.id,
    ownerUid: restaurant.ownerUid,
    staffUids: restaurant.staffUids || [],
    actorName: cleanString(recordedBy, 120) || 'Xodim',
    actorRole: cleanString(actorRole, 40) || 'staff',
    action: `Buyurtma ${order.orderNumber} yangilandi`,
    details: `Holat: ${nextStatus} · To‘lov: ${nextPayStatus}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();

    // Upsert customer record outside batch when payment is marked paid
    if (paymentStatus === 'paid' && order.paymentStatus !== 'paid') {
      const custKey = sanitizePhoneKey(order.customerPhone || '') || `cust_name_${order.customerName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'guest'}`;
      const custRef = doc(db, 'restaurants', restaurant.id, 'customers', custKey);
      const custSnap = await getDoc(custRef);
      if (custSnap.exists()) {
        const prev = custSnap.data() as CustomerRecord;
        await updateDoc(custRef, {
          name: cleanString(order.customerName, 80),
          ordersCount: (prev.ordersCount || 0) + 1,
          totalSpent: (prev.totalSpent || 0) + order.total,
          lastOrderAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(custRef, {
          id: custKey,
          restaurantId: restaurant.id,
          ownerUid: restaurant.ownerUid,
          staffUids: restaurant.staffUids || [],
          name: cleanString(order.customerName, 80),
          phone: cleanString(order.customerPhone || '', 30),
          ordersCount: 1,
          totalSpent: order.total,
          lastOrderAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${restaurant.id}/orders/${order.id}`);
  }
}
