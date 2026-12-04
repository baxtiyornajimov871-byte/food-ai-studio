export interface TimestampLike {
  toMillis: () => number;
  toDate: () => Date;
}

export type Timestamp = TimestampLike | number | string;

export const SUPER_ADMIN_LOGIN = 'admin';
export const SUPER_ADMIN_EMAIL = 'baxtiyornajimov871@gmail.com';

export interface AuthUser {
  uid: string;
  login: string;
  email: string;
  displayName: string;
  role: UserRole;
}

export type UserRole = 'super_admin' | 'restaurant_admin' | 'staff';

export type StationType = 'kassa' | 'razdasha' | 'oshxona' | 'bar' | 'custom';

export type StaffRole = 'kassir' | 'oshxona' | 'bar' | 'razdasha' | 'ofitsiant';

export type OrderSource = 'QR' | 'ONLAYN' | 'OFITSIANT' | 'KASSA';

export type OrderType = 'dine_in' | 'pickup' | 'delivery';

export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'cash' | 'card' | 'online';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export type TableHallStatus =
  | 'empty'
  | 'occupied'
  | 'has_order'
  | 'preparing'
  | 'bill_requested'
  | 'closed';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RestaurantAdmin {
  id: string;
  name: string;
  login?: string;
  email: string;
  phone?: string;
  restaurantLimit: number;
  stationLimit: number;
  staffLimit: number;
  plan: string;
  paused: boolean;
  ownerUid?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Restaurant {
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
  deliveryFee?: number;
  nextOrderSeq: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Station {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  name: string;
  description?: string;
  stationType: StationType;
  isCore: boolean;
  active: boolean;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  ownerUid: string;
  name: string;
  icon?: string;
  sortOrder: number;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SlaStatus = 'on_time' | 'late_5' | 'late_5_plus';

export type IngredientUnit = 'dona' | 'g' | 'kg' | 'ml' | 'l' | 'porsiya';

export type IngredientStatus = 'ok' | 'low' | 'out';

export interface IngredientYieldInfo {
  productId: string;
  productName: string;
  qtyPerUnit: number;
  maxPortions: number;
}

export interface ProductModifier {
  id: string;
  name: string;
  price: number;
}

export interface ProductIngredientItem {
  ingredientId: string;
  ingredientName: string;
  qty: number;
  unit: IngredientUnit;
}

export interface Product {
  id: string;
  restaurantId: string;
  ownerUid: string;
  categoryId: string;
  name: string;
  description?: string;
  price: number;
  discountPrice?: number;
  imageUrl?: string;
  prepMinutes: number;
  stationId?: string;
  available: boolean;
  isManualAvailable?: boolean;
  isOutOfStockByRecipe?: boolean;
  isOrderable?: boolean;
  maxProducibleCount?: number | null;
  blockingIngredients?: string[];
  active: boolean;
  popular: boolean;
  modifiers: ProductModifier[];
  recipe?: ProductIngredientItem[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Ingredient {
  id: string;
  restaurantId: string;
  ownerUid: string;
  name: string;
  unit: IngredientUnit;
  stockQty: number;
  minStockQty: number;
  currentStock?: number;
  minStock?: number;
  status?: IngredientStatus;
  yields?: IngredientYieldInfo[];
  costPerUnit?: number;
  supplierName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockMovement {
  id: string;
  restaurantId: string;
  ownerUid: string;
  ingredientId: string;
  ingredientName: string;
  unit: IngredientUnit;
  type: 'in' | 'out' | 'restore' | 'adjust';
  qty: number;
  orderId?: string;
  orderNumber?: string;
  note?: string;
  actorName: string;
  createdAt?: Timestamp;
}

export type ComplaintCategory =
  | 'taom_sifati'
  | 'kechikish'
  | 'xizmat'
  | 'tozalik'
  | 'kassa_narx'
  | 'taklif';

export type ComplaintStatus = 'new' | 'in_review' | 'resolved';

export interface CustomerComplaint {
  id: string;
  restaurantId: string;
  ownerUid: string;
  tableNumber?: string;
  orderNumber?: string;
  customerName?: string;
  customerPhone?: string;
  category: ComplaintCategory;
  rating: number;
  message: string;
  status: ComplaintStatus;
  adminNote?: string;
  resolvedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CategoryWorkflow {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  categoryId: string;
  stages: string[]; // 'station:<stationId>'
  updatedAt?: Timestamp;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  number: string;
  name: string;
  capacity: number;
  active: boolean;
  hallStatus: TableHallStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffMember {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  name: string;
  phone?: string;
  email?: string;
  login: string;
  pinCode: string;
  role: StaffRole;
  stationId: string;
  stationIds: string[];
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderItem {
  productId: string;
  categoryId: string;
  name: string;
  unitPrice: number;
  qty: number;
  modifiers: ProductModifier[];
  note?: string;
  stages: string[];
  stageIndex: number;
  started: boolean;
  done: boolean;
  readyAt?: string;
  prepMinutes?: number;
  prepStartedAt?: number;
  completedAt?: number;
  slaStatus?: SlaStatus;
}

export interface Order {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  orderNumber: string;
  source: OrderSource;
  orderType: OrderType;
  tableId?: string;
  tableNumber?: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress?: string;
  note?: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paidAmount: number;
  subtotal: number;
  deliveryFee?: number;
  discountAmount: number;
  total: number;
  idempotencyKey: string;
  staffId?: string;
  staffName?: string;
  prepMinutes?: number;
  prepStartedAt?: number;
  readyAtMs?: number;
  slaStatus?: SlaStatus;
  items: OrderItem[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderTicketSummary {
  name: string;
  qty: number;
  done: boolean;
}

export interface OrderTicket {
  id: string;
  restaurantId: string;
  ownerUid: string;
  orderNumber: string;
  source: OrderSource;
  orderType: OrderType;
  tableNumber?: string;
  status: OrderStatus;
  itemsCount: number;
  readyCount: number;
  itemSummaries: OrderTicketSummary[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  name: string;
  phone: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  orderId: string;
  orderNumber: string;
  amount: number;
  method: PaymentMethod;
  status: 'paid' | 'partial' | 'refunded';
  recordedBy: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  restaurantId: string;
  ownerUid: string;
  staffUids: string[];
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt?: Timestamp;
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'Yangi',
  accepted: 'Qabul qilindi',
  preparing: 'Tayyorlanmoqda',
  ready: 'Tayyor',
  served: 'Mijozga topshirildi',
  completed: 'Yakunlandi',
  cancelled: 'Bekor qilindi',
};

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  QR: 'QR-kod',
  ONLAYN: 'Onlayn menyu',
  OFITSIANT: 'Ofitsiant',
  KASSA: 'Kassa',
};

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dine_in: 'Restoranda ovqatlanish',
  pickup: 'Olib ketish',
  delivery: 'Yetkazib berish',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Naqd pul',
  card: 'Bank kartasi',
  online: 'Onlayn to‘lov',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'To‘lanmagan',
  partial: 'Qisman to‘langan',
  paid: 'To‘langan',
  refunded: 'Qaytarilgan',
};

export const HALL_STATUS_LABELS: Record<TableHallStatus, string> = {
  empty: 'Bo‘sh',
  occupied: 'Band',
  has_order: 'Buyurtma mavjud',
  preparing: 'Buyurtma tayyorlanmoqda',
  bill_requested: 'Hisob kutilmoqda',
  closed: 'Yopilgan',
};

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  kassir: 'Kassir',
  oshxona: 'Oshxona oshpazi',
  bar: 'Barmen',
  razdasha: 'Razdasha xodimi',
  ofitsiant: 'Ofitsiant',
};

export const STATION_TYPE_LABELS: Record<StationType, string> = {
  kassa: 'Kassa',
  razdasha: 'Razdasha',
  oshxona: 'Oshxona',
  bar: 'Bar',
  custom: 'Qo‘shimcha bo‘lim',
};

export const INGREDIENT_UNIT_LABELS: Record<IngredientUnit, string> = {
  dona: 'dona',
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  porsiya: 'porsiya',
};

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  taom_sifati: 'Taom sifati',
  kechikish: 'Buyurtma kechikishi',
  xizmat: 'Xizmat ko‘rsatish',
  tozalik: 'Tozalik va muhit',
  kassa_narx: 'Kassa / Narx / To‘lov',
  taklif: 'Taklif / Boshqa',
};

export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  new: 'Yangi',
  in_review: 'Ko‘rib chiqilmoqda',
  resolved: 'Hal qilindi',
};

export const SLA_STATUS_LABELS: Record<SlaStatus, string> = {
  on_time: 'Vaqtida',
  late_5: '5 daqiqagacha kechikdi',
  late_5_plus: '5+ daqiqa kechikdi',
};

export function computeSlaInfo(params: {
  startedAtMs: number;
  prepMinutes: number;
  completedAtMs?: number;
  nowMs?: number;
}): {
  status: SlaStatus;
  elapsedMs: number;
  targetMs: number;
  overdueMs: number;
  remainingMs: number;
} {
  const prepMin = Math.max(1, Number(params.prepMinutes) || 10);
  const start = params.startedAtMs || params.nowMs || Date.now();
  const end = params.completedAtMs || params.nowMs || Date.now();
  const elapsedMs = Math.max(0, end - start);
  const targetMs = prepMin * 60_000;
  const overdueMs = elapsedMs - targetMs;
  const remainingMs = Math.max(0, targetMs - elapsedMs);

  let status: SlaStatus = 'on_time';
  if (overdueMs > 5 * 60_000) {
    status = 'late_5_plus';
  } else if (overdueMs > 0) {
    status = 'late_5';
  }

  return { status, elapsedMs, targetMs, overdueMs, remainingMs };
}

export function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatUzs(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString('uz-UZ')} so‘m`;
}

export function toTimestampMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return 0;
}

export function formatTimestampTime(ts?: Timestamp | null): string {
  const ms = toTimestampMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('uz-UZ', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimestampDateTime(ts?: Timestamp | null): string {
  const ms = toTimestampMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('uz-UZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
