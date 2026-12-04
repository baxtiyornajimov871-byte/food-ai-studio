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

export interface ProductModifier {
  id: string;
  name: string;
  price: number;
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
  active: boolean;
  popular: boolean;
  modifiers: ProductModifier[];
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
  discountAmount: number;
  total: number;
  idempotencyKey: string;
  staffId?: string;
  staffName?: string;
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
