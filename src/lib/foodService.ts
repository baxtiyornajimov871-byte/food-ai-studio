import { apiFetch, emitLocalSync, hydrateTimestamps, subscribeServerEvents } from './api';
import type {
  AuditLog,
  CategoryWorkflow,
  ComplaintCategory,
  ComplaintStatus,
  CustomerComplaint,
  CustomerRecord,
  Ingredient,
  IngredientUnit,
  MenuCategory,
  Order,
  OrderSource,
  OrderStatus,
  OrderTicket,
  OrderType,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  ProductIngredientItem,
  ProductModifier,
  Restaurant,
  RestaurantAdmin,
  RestaurantTable,
  StaffMember,
  StaffRole,
  Station,
  StationType,
  StockMovement,
  TableHallStatus,
} from '../types/food';

export type Unsubscribe = () => void;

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

function createPolledSubscription<T>(
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  filterRestaurantId?: string,
): Unsubscribe {
  let active = true;
  let running = false;

  const load = async () => {
    if (!active || running) return;
    running = true;
    try {
      const data = await fetcher();
      if (active) {
        onData(hydrateTimestamps(data));
      }
    } catch {
      // Silent retry on transient polling/SSE error
    } finally {
      running = false;
    }
  };

  void load();
  const unsubSse = subscribeServerEvents((changedRid) => {
    if (filterRestaurantId && changedRid && changedRid !== filterRestaurantId) {
      return;
    }
    void load();
  });

  return () => {
    active = false;
    unsubSse();
  };
}

// --- Public Landing ---

export function subscribePublicRestaurants(cb: (restaurants: Restaurant[]) => void): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ restaurants: Restaurant[] }>('/api/public/restaurants');
      return res.restaurants || [];
    },
    cb,
  );
}

// --- Super Admin Operations ---

export function subscribeAllAdmins(cb: (admins: RestaurantAdmin[]) => void): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ admins: RestaurantAdmin[] }>('/api/super/overview');
      return res.admins || [];
    },
    cb,
  );
}

export function subscribeAllRestaurants(cb: (restaurants: Restaurant[]) => void): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ restaurants: Restaurant[] }>('/api/super/overview');
      return res.restaurants || [];
    },
    cb,
  );
}

export async function saveRestaurantAdmin(input: {
  id?: string;
  name: string;
  login: string;
  password?: string;
  phone?: string;
  restaurantLimit: number;
  stationLimit: number;
  staffLimit: number;
  plan: string;
  paused?: boolean;
  alsoCreateRestaurant?: boolean;
  restaurantName?: string;
  restaurantType?: string;
  restaurantAddress?: string;
}): Promise<string> {
  const res = await apiFetch<{ id: string }>('/api/super/admins', {
    method: 'POST',
    body: input,
  });
  emitLocalSync();
  return res.id;
}

export async function toggleAdminPaused(admin: RestaurantAdmin): Promise<void> {
  await apiFetch(`/api/super/admins/${encodeURIComponent(admin.id)}/toggle-paused`, {
    method: 'POST',
  });
  emitLocalSync();
}

export async function deleteAdminRecord(adminId: string): Promise<void> {
  await apiFetch(`/api/super/admins/${encodeURIComponent(adminId)}`, {
    method: 'DELETE',
  });
  emitLocalSync();
}

export async function toggleRestaurantPaused(r: Restaurant): Promise<void> {
  await apiFetch(`/api/super/restaurants/${encodeURIComponent(r.id)}/toggle-paused`, {
    method: 'POST',
  });
  emitLocalSync(r.id);
}

export async function updateRestaurantLimitsBySuperAdmin(
  r: Restaurant,
  updates: { stationLimit: number; staffLimit: number; plan: string },
): Promise<void> {
  await apiFetch(`/api/super/restaurants/${encodeURIComponent(r.id)}/limits`, {
    method: 'PATCH',
    body: updates,
  });
  emitLocalSync(r.id);
}

export async function deleteRestaurantBySuperAdmin(restaurantId: string): Promise<void> {
  await apiFetch(`/api/super/restaurants/${encodeURIComponent(restaurantId)}`, {
    method: 'DELETE',
  });
  emitLocalSync(restaurantId);
}

// --- Restaurant Creation & Core Stations ---

export async function createRestaurantWithCoreStations(input: {
  adminId?: string;
  ownerUid?: string;
  name: string;
  restaurantType: string;
  address: string;
  stationLimit?: number;
  staffLimit?: number;
  plan?: string;
  actorName?: string;
}): Promise<string> {
  const res = await apiFetch<{ restaurantId: string }>('/api/owner/restaurants', {
    method: 'POST',
    body: {
      name: input.name,
      restaurantType: input.restaurantType,
      address: input.address,
    },
  });
  emitLocalSync(res.restaurantId);
  return res.restaurantId;
}

export async function seedDemoRestaurantForUser(_params?: {
  ownerUid?: string;
  ownerEmail?: string;
  ownerName?: string;
  adminId?: string;
  isSuperAdmin?: boolean;
}): Promise<string> {
  const res = await apiFetch<{ restaurantId: string }>('/api/owner/demo-restaurant', {
    method: 'POST',
  });
  emitLocalSync(res.restaurantId);
  return res.restaurantId;
}

// --- Restaurant Owner Subscriptions ---

export function subscribeOwnerRestaurants(
  _ownerUid: string,
  cb: (restaurants: Restaurant[]) => void,
): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ restaurants: Restaurant[] }>('/api/owner/restaurants');
      return res.restaurants || [];
    },
    cb,
  );
}

export function subscribeRestaurantDoc(
  restaurantId: string,
  cb: (restaurant: Restaurant | null) => void,
): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ restaurant: Restaurant | null }>(
        `/api/restaurants/${encodeURIComponent(restaurantId)}`,
      );
      return res.restaurant || null;
    },
    cb,
    restaurantId,
  );
}

export async function getRestaurantByStaffCode(staffCode: string): Promise<Restaurant | null> {
  const res = await apiFetch<{ restaurant: Restaurant | null }>(
    `/api/public/restaurant-by-code/${encodeURIComponent(staffCode)}`,
  );
  return res.restaurant ? hydrateTimestamps(res.restaurant) : null;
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
  return createPolledSubscription(
    async () => {
      return apiFetch<{
        categories: MenuCategory[];
        products: Product[];
        tables: RestaurantTable[];
        workflows: CategoryWorkflow[];
      }>(`/api/public/storefront/${encodeURIComponent(restaurantId)}`);
    },
    (data) => {
      callbacks.onCategories(data.categories || []);
      callbacks.onProducts(data.products || []);
      callbacks.onTables(data.tables || []);
      callbacks.onWorkflows(data.workflows || []);
    },
    restaurantId,
  );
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
    onIngredients?: (items: Ingredient[]) => void;
    onStockMovements?: (items: StockMovement[]) => void;
    onComplaints?: (items: CustomerComplaint[]) => void;
  },
): Unsubscribe {
  return createPolledSubscription(
    async () => {
      return apiFetch<{
        stations: Station[];
        categories: MenuCategory[];
        products: Product[];
        workflows: CategoryWorkflow[];
        tables: RestaurantTable[];
        staff: StaffMember[];
        orders: Order[];
        customers: CustomerRecord[];
        payments: PaymentRecord[];
        auditLogs: AuditLog[];
        ingredients: Ingredient[];
        stockMovements: StockMovement[];
        complaints: CustomerComplaint[];
      }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/operations`);
    },
    (data) => {
      callbacks.onStations?.(data.stations || []);
      callbacks.onCategories?.(data.categories || []);
      callbacks.onProducts?.(data.products || []);
      callbacks.onWorkflows?.(data.workflows || []);
      callbacks.onTables?.(data.tables || []);
      callbacks.onStaff?.(data.staff || []);
      callbacks.onOrders?.(data.orders || []);
      callbacks.onCustomers?.(data.customers || []);
      callbacks.onPayments?.(data.payments || []);
      callbacks.onAuditLogs?.(data.auditLogs || []);
      callbacks.onIngredients?.(data.ingredients || []);
      callbacks.onStockMovements?.(data.stockMovements || []);
      callbacks.onComplaints?.(data.complaints || []);
    },
    restaurantId,
  );
}

export function subscribePublicDisplayTickets(
  restaurantId: string,
  cb: (tickets: OrderTicket[]) => void,
): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ tickets: OrderTicket[] }>(
        `/api/public/display/${encodeURIComponent(restaurantId)}`,
      );
      return res.tickets || [];
    },
    cb,
    restaurantId,
  );
}

export function subscribeOrderTicket(
  restaurantId: string,
  orderId: string,
  cb: (ticket: OrderTicket | null) => void,
): Unsubscribe {
  return createPolledSubscription(
    async () => {
      const res = await apiFetch<{ ticket: OrderTicket | null }>(
        `/api/public/ticket/${encodeURIComponent(restaurantId)}/${encodeURIComponent(orderId)}`,
      );
      return res.ticket || null;
    },
    cb,
    restaurantId,
  );
}

// --- Restaurant Admin CRUD Operations ---

export async function updateRestaurantSettings(
  restaurantId: string,
  updates: {
    name: string;
    restaurantType: string;
    address: string;
    isOpen: boolean;
    deliveryFee?: number;
  },
): Promise<void> {
  await apiFetch(`/api/restaurants/${encodeURIComponent(restaurantId)}/settings`, {
    method: 'PATCH',
    body: updates,
  });
  emitLocalSync(restaurantId);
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
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/stations`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function deleteStation(restaurantId: string, stationId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/stations/${encodeURIComponent(stationId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
}

export async function saveCategory(
  restaurant: Restaurant,
  input: { id?: string; name: string; sortOrder: number; active: boolean },
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/categories`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function deleteCategory(restaurantId: string, categoryId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/categories/${encodeURIComponent(categoryId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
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
    isManualAvailable?: boolean;
    active: boolean;
    popular: boolean;
    modifiers: ProductModifier[];
    recipe?: ProductIngredientItem[];
  },
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/products`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function toggleProductAvailability(
  restaurantId: string,
  product: Product,
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/products/${encodeURIComponent(product.id)}/toggle`,
    { method: 'POST' },
  );
  emitLocalSync(restaurantId);
}

export async function deleteProduct(restaurantId: string, productId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/products/${encodeURIComponent(productId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
}

export async function saveCategoryWorkflow(
  restaurant: Restaurant,
  categoryId: string,
  stages: string[],
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/workflows/${encodeURIComponent(categoryId)}`,
    {
      method: 'PUT',
      body: { stages },
    },
  );
  emitLocalSync(restaurant.id);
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
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/tables`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function updateTableHallStatus(
  restaurantId: string,
  tableId: string,
  hallStatus: TableHallStatus,
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/tables/${encodeURIComponent(tableId)}/status`,
    {
      method: 'PATCH',
      body: { hallStatus },
    },
  );
  emitLocalSync(restaurantId);
}

export async function deleteTable(restaurantId: string, tableId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/tables/${encodeURIComponent(tableId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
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
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/staff`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function deleteStaffMember(restaurantId: string, staffId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/staff/${encodeURIComponent(staffId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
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
  const { restaurant, source, items, table, staff, ...rest } = params;
  const isStaffCreated = source === 'KASSA' || source === 'OFITSIANT';
  const endpoint = isStaffCreated
    ? `/api/restaurants/${encodeURIComponent(restaurant.id)}/orders`
    : '/api/public/orders';

  const normalizedItems = items.map((entry) => ({
    productId: entry.product.id,
    qty: entry.qty,
    modifiers: (entry.modifiers || []).map((m) => ({ id: m.id, name: m.name })),
    ...(entry.note ? { note: entry.note } : {}),
  }));

  const res = await apiFetch<{ orderId: string; orderNumber: string }>(endpoint, {
    method: 'POST',
    body: {
      restaurantId: restaurant.id,
      source,
      ...rest,
      ...(table ? { table: { id: table.id, number: table.number } } : {}),
      ...(staff ? { staff: { id: staff.id, name: staff.name } } : {}),
      items: normalizedItems,
    },
  });
  emitLocalSync(restaurant.id);
  return res;
}

export async function advanceOrderItemStage(params: {
  restaurant: Restaurant;
  order: Order;
  itemIndex: number;
  stationId: string;
  mode?: 'work' | 'release';
}): Promise<void> {
  const { restaurant, order, itemIndex, stationId, mode = 'work' } = params;
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/orders/${encodeURIComponent(order.id)}/advance`,
    {
      method: 'POST',
      body: { itemIndex, stationId, mode },
    },
  );
  emitLocalSync(restaurant.id);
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
  const { restaurant, order, ...rest } = params;
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/orders/${encodeURIComponent(order.id)}/status-payment`,
    {
      method: 'PATCH',
      body: rest,
    },
  );
  emitLocalSync(restaurant.id);
}

// --- Warehouse Ingredients & Complaints ---

export async function saveIngredient(
  restaurant: Restaurant,
  input: {
    id?: string;
    name: string;
    unit: IngredientUnit;
    stockQty: number;
    minStockQty: number;
    costPerUnit?: number;
    supplierName?: string;
    actorName?: string;
  },
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/ingredients`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
  return res.id;
}

export async function stockInIngredient(
  restaurant: Restaurant,
  ingredientId: string,
  input: {
    qty: number;
    costPerUnit?: number;
    supplierName?: string;
    note?: string;
    actorName?: string;
  },
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/ingredients/${encodeURIComponent(ingredientId)}/stock-in`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
}

export async function stockOutIngredient(
  restaurant: Restaurant,
  ingredientId: string,
  input: {
    qty: number;
    note?: string;
    actorName?: string;
  },
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurant.id)}/ingredients/${encodeURIComponent(ingredientId)}/stock-out`,
    {
      method: 'POST',
      body: input,
    },
  );
  emitLocalSync(restaurant.id);
}

export async function deleteIngredient(restaurantId: string, ingredientId: string): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/ingredients/${encodeURIComponent(ingredientId)}`,
    { method: 'DELETE' },
  );
  emitLocalSync(restaurantId);
}

export async function submitPublicComplaint(input: {
  restaurantId?: string;
  staffCode?: string;
  tableNumber?: string;
  orderNumber?: string;
  customerName?: string;
  customerPhone?: string;
  category: ComplaintCategory;
  rating: number;
  message: string;
}): Promise<{ id: string }> {
  const res = await apiFetch<{ id: string }>('/api/public/complaints', {
    method: 'POST',
    body: input,
  });
  emitLocalSync(input.restaurantId);
  return res;
}

export async function updateComplaintStatus(
  restaurantId: string,
  complaintId: string,
  updates: { status?: ComplaintStatus; adminNote?: string; resolvedBy?: string },
): Promise<void> {
  await apiFetch(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/complaints/${encodeURIComponent(complaintId)}`,
    {
      method: 'PATCH',
      body: updates,
    },
  );
  emitLocalSync(restaurantId);
}
