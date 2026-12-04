import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { BackButton } from '../components/BackButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PasswordLoginCard } from '../components/PasswordLoginCard';
import {
  deleteCategory,
  deleteProduct,
  deleteStaffMember,
  deleteStation,
  deleteTable,
  makeId,
  saveCategory,
  saveCategoryWorkflow,
  saveProduct,
  saveStaffMember,
  saveStation,
  saveTable,
  subscribeRestaurantDoc,
  subscribeRestaurantOperations,
  toggleProductAvailability,
  updateRestaurantSettings,
} from '../lib/foodService';
import { IMAGE_PRESET_OPTIONS } from '../lib/images';
import { FoodImage } from '../components/FoodImage';
import { InventoryTab } from '../components/admin/InventoryTab';
import { ComplaintsTab } from '../components/admin/ComplaintsTab';
import { AdminTerminalTab } from '../components/admin/AdminTerminalTab';
import { SlaAnalyticsSection } from '../components/admin/SlaAnalyticsSection';
import {
  formatTimestampDateTime,
  formatUzs,
  toTimestampMillis,
  HALL_STATUS_LABELS,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  STAFF_ROLE_LABELS,
  STATION_TYPE_LABELS,
  type AuditLog,
  type CategoryWorkflow,
  type CustomerComplaint,
  type CustomerRecord,
  type Ingredient,
  type MenuCategory,
  type Order,
  type PaymentRecord,
  type Product,
  type ProductIngredientItem,
  type ProductModifier,
  type Restaurant,
  type RestaurantTable,
  type StaffMember,
  type StaffRole,
  type Station,
  type StationType,
  type StockMovement,
} from '../types/food';

type AdminTab =
  | 'overview'
  | 'tables'
  | 'stations'
  | 'menu'
  | 'routes'
  | 'inventory'
  | 'complaints'
  | 'terminal'
  | 'staff'
  | 'customers'
  | 'reports';

const TABS: Array<{ key: AdminTab; label: string }> = [
  { key: 'overview', label: 'Umumiy' },
  { key: 'tables', label: 'Stollar va QR-kodlar' },
  { key: 'stations', label: 'Ish turkumlari' },
  { key: 'menu', label: 'Menyu va mahsulotlar' },
  { key: 'routes', label: 'Ish jarayoni' },
  { key: 'inventory', label: 'Ombor va Masalliqlar' },
  { key: 'complaints', label: 'Mijozlar shikoyati' },
  { key: 'terminal', label: 'Terminal' },
  { key: 'staff', label: 'Xodimlar' },
  { key: 'customers', label: 'Mijozlar' },
  { key: 'reports', label: 'Hisobotlar va Sozlamalar' },
];

export function RestaurantAdminPage({
  restaurantId,
  initialTab = 'overview',
}: {
  restaurantId: string;
  initialTab?: string;
}) {
  const { user, adminRecord, loading: authLoading, isSuperAdmin } = useAuth();
  const [tab, setTab] = useState<AdminTab>(
    TABS.some((t) => t.key === initialTab) ? (initialTab as AdminTab) : 'overview',
  );

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [stations, setStations] = useState<Station[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [workflows, setWorkflows] = useState<CategoryWorkflow[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  // Modals & forms
  const [tableModal, setTableModal] = useState<Partial<RestaurantTable> | null>(null);
  const [stationModal, setStationModal] = useState<Partial<Station> | null>(null);
  const [categoryModal, setCategoryModal] = useState<Partial<MenuCategory> | null>(null);
  const [productModal, setProductModal] = useState<Partial<Product> | null>(null);
  const [staffModal, setStaffModal] = useState<Partial<StaffMember> | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'table' | 'station' | 'category' | 'product' | 'staff'; id: string; label: string }
    | null
  >(null);

  // Workflow builder state
  const [selectedWfCatId, setSelectedWfCatId] = useState<string>('');
  const [wfStagesDraft, setWfStagesDraft] = useState<string[]>([]);
  const [wfAddStationId, setWfAddStationId] = useState<string>('');

  // Customers & Reports filters
  const [custQuery, setCustQuery] = useState('');
  const [reportRange, setReportRange] = useState<'today' | '7d' | '30d' | 'all'>('today');

  // Settings form
  const [restName, setRestName] = useState('');
  const [restType, setRestType] = useState('');
  const [restAddress, setRestAddress] = useState('');
  const [restDeliveryFee, setRestDeliveryFee] = useState<number>(12000);
  const [restOpen, setRestOpen] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (TABS.some((t) => t.key === initialTab)) {
      setTab(initialTab as AdminTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (!user) return;
    return subscribeRestaurantDoc(restaurantId, (r) => {
      setRestaurant(r);
      if (r) {
        setRestName(r.name);
        setRestType(r.restaurantType);
        setRestAddress(r.address);
        setRestDeliveryFee(typeof r.deliveryFee === 'number' ? r.deliveryFee : 12000);
        setRestOpen(r.isOpen);
      }
    });
  }, [restaurantId, user]);

  const canManage = useMemo(() => {
    if (!user || !restaurant) return false;
    if (isSuperAdmin) return true;
    if (restaurant.paused || !adminRecord || adminRecord.paused) return false;
    return restaurant.ownerUid === user.uid;
  }, [user, restaurant, isSuperAdmin, adminRecord]);

  useEffect(() => {
    if (!user || !restaurant || !canManage) return;
    return subscribeRestaurantOperations(restaurant.id, {
      onStations: setStations,
      onCategories: setCategories,
      onProducts: setProducts,
      onWorkflows: setWorkflows,
      onTables: setTables,
      onStaff: setStaff,
      onOrders: setOrders,
      onCustomers: setCustomers,
      onPayments: setPayments,
      onAuditLogs: setAuditLogs,
      onIngredients: setIngredients,
      onStockMovements: setStockMovements,
      onComplaints: setComplaints,
    });
  }, [user, restaurant?.id, canManage]);

  useEffect(() => {
    if (categories.length > 0 && !selectedWfCatId) {
      setSelectedWfCatId(categories[0].id);
    }
  }, [categories, selectedWfCatId]);

  useEffect(() => {
    if (!selectedWfCatId) return;
    const wf = workflows.find((w) => w.categoryId === selectedWfCatId);
    setWfStagesDraft(wf?.stages || []);
  }, [selectedWfCatId, workflows]);

  useEffect(() => {
    if (stations.length > 0 && !wfAddStationId) {
      setWfAddStationId(stations[0].id);
    }
  }, [stations, wfAddStationId]);

  const showNotice = (msg: string) => {
    setCopyToast(msg);
    setTimeout(() => setCopyToast(null), 2600);
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showNotice('Havola nusxalandi');
    } catch {
      showNotice(url);
    }
  };

  const downloadQrSvg = (elementId: string, filename: string) => {
    const svg = document.getElementById(elementId);
    if (!svg) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const originBase = typeof window !== 'undefined' ? window.location.origin : '';

  // Analytics derived from real Firestore orders
  const analytics = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayOrders = orders.filter((o) => toTimestampMillis(o.createdAt) >= startOfToday);
    const todaySales = todayOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce((s, o) => s + o.total, 0);

    const activeCount = orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length;
    const preparingCount = orders.filter((o) => o.status === 'preparing').length;
    const readyCount = orders.filter((o) => o.status === 'ready').length;
    const completedCount = orders.filter((o) => o.status === 'completed').length;
    const cancelledCount = orders.filter((o) => o.status === 'cancelled').length;

    const productSales = new Map<string, { name: string; qty: number; revenue: number }>();
    orders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        o.items.forEach((it) => {
          const prev = productSales.get(it.productId) || { name: it.name, qty: 0, revenue: 0 };
          prev.qty += it.qty;
          prev.revenue += it.unitPrice * it.qty;
          productSales.set(it.productId, prev);
        });
      });

    const topProducts = Array.from(productSales.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return {
      todayOrdersCount: todayOrders.length,
      todaySales,
      activeCount,
      preparingCount,
      readyCount,
      completedCount,
      cancelledCount,
      topProducts,
    };
  }, [orders]);

  const filteredReportOrders = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return orders.filter((o) => {
      const ts = toTimestampMillis(o.createdAt) || now;
      if (reportRange === 'today') return ts >= startOfToday.getTime();
      if (reportRange === '7d') return ts >= now - 7 * 86400000;
      if (reportRange === '30d') return ts >= now - 30 * 86400000;
      return true;
    });
  }, [orders, reportRange]);

  const reportStats = useMemo(() => {
    const valid = filteredReportOrders.filter((o) => o.status !== 'cancelled');
    const cancelled = filteredReportOrders.filter((o) => o.status === 'cancelled');
    const totalRevenue = valid.reduce((s, o) => s + o.total, 0);
    const avgCheck = valid.length ? totalRevenue / valid.length : 0;
    const cashSum = payments
      .filter((p) => p.method === 'cash' && p.status !== 'refunded')
      .reduce((s, p) => s + p.amount, 0);
    const cardSum = payments
      .filter((p) => p.method === 'card' && p.status !== 'refunded')
      .reduce((s, p) => s + p.amount, 0);
    const onlineSum = payments
      .filter((p) => p.method === 'online' && p.status !== 'refunded')
      .reduce((s, p) => s + p.amount, 0);

    return {
      validCount: valid.length,
      cancelledCount: cancelled.length,
      totalRevenue,
      avgCheck,
      cashSum,
      cardSum,
      onlineSum,
    };
  }, [filteredReportOrders, payments]);

  const newComplaintsCount = useMemo(
    () => complaints.filter((c) => c.status === 'new').length,
    [complaints],
  );

  const lowStockIngredients = useMemo(
    () =>
      ingredients
        .filter((i) => i.status === 'out' || i.status === 'low' || i.stockQty <= i.minStockQty)
        .sort((a, b) => a.stockQty - b.stockQty),
    [ingredients],
  );

  const exportCsvReport = () => {
    const headers = ['Buyurtma', 'Sana', 'Manba', 'Stol', 'Mijoz', 'Holat', 'To‘lov', 'Summa'];
    const rows = filteredReportOrders.map((o) => [
      o.orderNumber,
      formatTimestampDateTime(o.createdAt),
      ORDER_SOURCE_LABELS[o.source],
      o.tableNumber || '-',
      o.customerName,
      ORDER_STATUS_LABELS[o.status],
      o.paymentStatus,
      String(o.total),
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `food-hisobot-${restaurant?.staffCode || 'restoran'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }

  if (!user) {
    return (
      <PasswordLoginCard
        badge="FOOD · BOSHQARUV"
        title="Restoran boshqaruviga kirish"
        subtitle="Super Admin tomonidan berilgan login va parolingizni kiriting."
        theme="light"
        footer={
          <>
            <a href="#/" className="hover:text-[#254432]">
              ← Bosh sahifa
            </a>
            <a href="#/admin" className="hover:text-[#254432]">
              Restoranlar ro‘yxati →
            </a>
          </>
        }
      />
    );
  }

  if (!restaurant) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Restoran yuklanmadi</h1>
          <p className="text-sm text-slate-500">
            Restoran topilmadi yoki sizga ushbu restoran uchun ruxsat berilmagan.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="light" fallbackHref="#/owner" />
            <a
              href="#/owner"
              className="inline-flex px-4 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold"
            >
              Restoranlar ro‘yxatiga qaytish
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Kirish taqiqlangan</h1>
          <p className="text-sm text-slate-600">
            Ushbu restoran faqat egasi ({restaurant.ownerUid}) yoki Super Admin tomonidan boshqariladi.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="light" fallbackHref="#/owner" />
            <a
              href="#/owner"
              className="inline-flex px-4 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold"
            >
              Mening restoranlarim
            </a>
          </div>
        </div>
      </div>
    );
  }

  const orderUrl = `${originBase}/#/order/${encodeURIComponent(restaurant.staffCode)}`;
  const qrMenuUrl = `${originBase}/#/qr/${encodeURIComponent(restaurant.staffCode)}`;
  const staffUrl = `${originBase}/#/staff/${encodeURIComponent(restaurant.staffCode)}`;
  const displayUrl = `${originBase}/#/display/${encodeURIComponent(restaurant.staffCode)}`;
  const complaintUrl = `${originBase}/#/complaint/${encodeURIComponent(restaurant.staffCode)}`;

  const filteredCustomers = customers.filter((c) => {
    const q = custQuery.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.phone.includes(q);
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton
            theme="light"
            fallbackHref={isSuperAdmin ? '#/super/restaurants' : '#/owner'}
          />
          <span className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate">
            FOOD · {restaurant.name}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {copyToast && (
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              {copyToast}
            </span>
          )}
          <a
            href={`#/staff/${encodeURIComponent(restaurant.staffCode)}`}
            className="px-3.5 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] whitespace-nowrap"
          >
            Kassa / Xodim terminali
          </a>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="no-print lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 flex lg:flex-col gap-1 overflow-x-auto lg:sticky lg:top-5">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                window.location.hash = `#/restaurant/${restaurant.id}${
                  item.key === 'overview' ? '' : `/${item.key}`
                }`;
              }}
              className={`px-3.5 py-2.5 rounded-lg text-left text-sm font-semibold transition-colors whitespace-nowrap flex items-center justify-between gap-2 ${
                tab === item.key
                  ? 'bg-[#254432] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{item.label}</span>
              {item.key === 'inventory' && lowStockIngredients.length > 0 && (
                <span
                  className={`font-mono-num text-xs ${
                    tab === item.key ? 'text-amber-200' : 'text-amber-700'
                  }`}
                >
                  {lowStockIngredients.length}
                </span>
              )}
              {item.key === 'complaints' && newComplaintsCount > 0 && (
                <span
                  className={`font-mono-num text-xs ${
                    tab === item.key ? 'text-emerald-200' : 'text-red-700'
                  }`}
                >
                  {newComplaintsCount}
                </span>
              )}
            </button>
          ))}
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Bugungi buyurtmalar</p>
                  <p className="font-mono-num text-2xl font-bold mt-1">
                    {analytics.todayOrdersCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Bugungi savdo</p>
                  <p className="font-mono-num text-xl font-bold text-[#254432] mt-1">
                    {formatUzs(analytics.todaySales)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Faol / Tayyorlanmoqda</p>
                  <p className="font-mono-num text-2xl font-bold mt-1">
                    {analytics.activeCount} / {analytics.preparingCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Stollar / Xodimlar</p>
                  <p className="font-mono-num text-2xl font-bold mt-1">
                    {tables.filter((t) => t.active).length} / {staff.length}
                  </p>
                </div>
              </div>

              {lowStockIngredients.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        Omborda {lowStockIngredients.length} ta masalliq kam qoldi yoki tugagan
                      </p>
                      <p className="text-xs text-slate-700 font-mono-num mt-0.5">
                        {lowStockIngredients
                          .slice(0, 5)
                          .map((i) => `${i.name}: ${i.stockQty} ${i.unit}`)
                          .join(' · ')}
                        {lowStockIngredients.length > 5
                          ? ` va yana ${lowStockIngredients.length - 5} ta`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('inventory');
                      window.location.hash = `#/restaurant/${restaurant.id}/inventory`;
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] whitespace-nowrap shrink-0"
                  >
                    Omborni ochish →
                  </button>
                </div>
              )}

              <SlaAnalyticsSection
                title="Buyurtmalar ijro tezligi va samaradorlik statistikasi"
                orders={orders}
              />

              {/* Public & Staff Access Links */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-8 space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Asosiy havolalar va QR kirish
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tarif: {restaurant.plan} · Ish turkumlari: {stations.length}/
                      {restaurant.stationLimit} · Xodimlar: {staff.length}/{restaurant.staffLimit}
                    </p>
                  </div>

                  {[
                    { label: 'Mijozlar onlayn menyusi', url: orderUrl },
                    { label: 'Xodimlar terminali (Kassa / Oshxona / Bar)', url: staffUrl },
                    { label: 'Mijozlar jonli ekrani (Display)', url: displayUrl },
                    { label: 'Mijozlar shikoyat va taklif QR sahifasi', url: complaintUrl },
                  ].map((linkItem) => (
                    <div
                      key={linkItem.label}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-700">{linkItem.label}</p>
                        <p className="text-xs font-mono-num text-slate-500 truncate">
                          {linkItem.url}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyLink(linkItem.url)}
                          className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          title="Nusxalash"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={linkItem.url.replace(originBase, '')}
                          className="p-2 rounded-lg border border-slate-200 bg-white text-[#254432] hover:bg-slate-100"
                          title="Ochish"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="md:col-span-4 flex flex-col items-center p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <QRCodeSVG id="qr-main-rest" value={qrMenuUrl} size={156} includeMargin />
                  <p className="text-xs font-semibold text-slate-700 mt-2">
                    Umumiy QR menyu
                  </p>
                  <button
                    type="button"
                    onClick={() => downloadQrSvg('qr-main-rest', `food-qr-${restaurant.staffCode}.svg`)}
                    className="mt-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Yuklab olish
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Eng ko‘p sotilgan mahsulotlar
                  </h3>
                  {analytics.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Hozircha buyurtmalar statistikasi yo‘q.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.topProducts.map((tp, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0"
                        >
                          <span className="font-medium text-slate-800">{tp.name}</span>
                          <span className="font-mono-num text-xs font-bold text-[#254432]">
                            {tp.qty} ta · {formatUzs(tp.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Oxirgi tizim hodisalari
                  </h3>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Hodisalar hali qayd etilmagan.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-56 overflow-y-auto">
                      {auditLogs.slice(0, 8).map((log) => (
                        <div
                          key={log.id}
                          className="text-xs py-1.5 border-b border-slate-100 last:border-0"
                        >
                          <div className="flex justify-between font-semibold text-slate-800">
                            <span>{log.action}</span>
                            <span className="font-mono-num text-slate-400">
                              {formatTimestampDateTime(log.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-500 mt-0.5">
                            {log.actorName}: {log.details}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TABLES & QR CODES */}
          {tab === 'tables' && (
            <div className="space-y-4">
              <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Stollar va QR-kodlar</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Har bir stol QR-kodi mijozni bevosita shu stolga biriktiradi.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" /> Barcha QR-larni chop etish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTableModal({
                        number: String(tables.length + 1),
                        name: `${tables.length + 1}-stol`,
                        capacity: 4,
                        active: true,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" /> Stol qo‘shish
                  </button>
                </div>
              </div>

              {tables.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl py-14 text-center text-sm text-slate-500">
                  Hali stol qo‘shilmagan. Birinchi stolni qo‘shing.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-qr-grid">
                  {tables.map((t) => {
                    const tUrl = `${originBase}/#/table/${encodeURIComponent(
                      restaurant.staffCode,
                    )}/${encodeURIComponent(t.number)}`;
                    const svgId = `qr-table-${t.id}`;
                    return (
                      <div
                        key={t.id}
                        className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4 print-qr-card"
                      >
                        <div className="min-w-0 flex-1 space-y-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
                              <span
                                className={`text-xs font-semibold ${
                                  t.active ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {t.active ? 'Faol' : 'Yopiq'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              {t.number}-stol · {t.capacity} o‘rin · {HALL_STATUS_LABELS[t.hallStatus]}
                            </p>
                          </div>

                          <p className="text-xs font-mono-num text-slate-500 truncate">{tUrl}</p>

                          <div className="no-print flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyLink(tUrl)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Havola
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadQrSvg(svgId, `stol-${t.number}-qr.svg`)
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Yuklash
                            </button>
                            <button
                              type="button"
                              onClick={() => setTableModal(t)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Tahrirlash
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                saveTable(restaurant, {
                                  ...t,
                                  active: !t.active,
                                  hallStatus: !t.active ? 'empty' : 'closed',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                            >
                              {t.active ? 'Yopish' : 'Yoqish'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  kind: 'table',
                                  id: t.id,
                                  label: `${t.number}-stol (${t.name})`,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              O‘chirish
                            </button>
                          </div>
                        </div>

                        <div className="shrink-0 bg-white p-2 rounded-xl border border-slate-100">
                          <QRCodeSVG id={svgId} value={tUrl} size={112} includeMargin />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STATIONS */}
          {tab === 'stations' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Ish turkumlari</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kassa va Razdasha asosiy bo‘limlar. Limit: {stations.length}/
                    {restaurant.stationLimit}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={stations.length >= restaurant.stationLimit}
                  onClick={() =>
                    setStationModal({
                      name: '',
                      description: '',
                      stationType: 'oshxona',
                      active: true,
                      sortOrder: stations.length + 1,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] disabled:bg-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Ish turkumi qo‘shish
                </button>
              </div>

              <div className="space-y-3">
                {stations.map((st) => {
                  const linkedStaff = staff.filter(
                    (s) => s.stationId === st.id || s.stationIds.includes(st.id),
                  );
                  return (
                    <div
                      key={st.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{st.name}</h3>
                          <span className="text-xs text-slate-500">
                            · {STATION_TYPE_LABELS[st.stationType]}
                            {st.isCore ? ' · Asosiy himoyalangan' : ''}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {st.description || 'Tavsif kiritilmagan'} · Xodimlar:{' '}
                          {linkedStaff.length} ta
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setStationModal(st)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Tahrirlash
                        </button>
                        {!st.isCore && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'station',
                                id: st.id,
                                label: st.name,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            O‘chirish
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MENU & PRODUCTS */}
          {tab === 'menu' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Menyu turkumlari</h2>
                  <button
                    type="button"
                    onClick={() =>
                      setCategoryModal({
                        name: '',
                        sortOrder: categories.length + 1,
                        active: true,
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Turkum qo‘shish
                  </button>
                </div>

                {categories.length === 0 ? (
                  <p className="text-xs text-slate-500">Hali turkum qo‘shilmagan.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {categories.map((cat) => (
                      <div
                        key={cat.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">{cat.name}</p>
                          <p className="text-xs text-slate-500">
                            Tartib: {cat.sortOrder} · {cat.active ? 'Faol' : 'Yashirilgan'}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setCategoryModal(cat)}
                            className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'category',
                                id: cat.id,
                                label: cat.name,
                              })
                            }
                            aria-label={`${cat.name} turkumini o‘chirish`}
                            className="px-2 py-1 rounded border border-red-200 bg-white text-xs text-red-700"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">
                    Mahsulotlar ({products.length})
                  </h2>
                  <button
                    type="button"
                    disabled={categories.length === 0}
                    onClick={() =>
                      setProductModal({
                        categoryId: categories[0]?.id || '',
                        name: '',
                        description: '',
                        price: 35000,
                        prepMinutes: 10,
                        imageUrl: IMAGE_PRESET_OPTIONS[0].url,
                        available: true,
                        active: true,
                        popular: false,
                        modifiers: [],
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold disabled:bg-slate-300 inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Mahsulot qo‘shish
                  </button>
                </div>

                {products.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Hali mahsulot qo‘shilmagan. Avval menyu turkumini yarating.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {products.map((p) => {
                      const cat = categories.find((c) => c.id === p.categoryId);
                      const isManualOn =
                        p.isManualAvailable !== undefined ? p.isManualAvailable : p.available;
                      const isBlockedByStock = Boolean(p.isOutOfStockByRecipe);
                      const isOrderable = p.isOrderable !== undefined ? p.isOrderable : p.available;

                      return (
                        <div
                          key={p.id}
                          className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                            isBlockedByStock ? 'border-red-200 bg-red-50/30' : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-14 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                              <FoodImage
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                                {typeof p.maxProducibleCount === 'number' && (
                                  <span
                                    className={`text-[11px] font-mono-num font-bold ${
                                      p.maxProducibleCount <= 0
                                        ? 'text-red-700'
                                        : p.maxProducibleCount <= 5
                                          ? 'text-amber-700'
                                          : 'text-emerald-700'
                                    }`}
                                  >
                                    {p.maxProducibleCount <= 0
                                      ? '0 ta chiqadi'
                                      : `~${p.maxProducibleCount} ta chiqadi`}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 font-mono-num">
                                {cat?.name || 'Turkum'} · {formatUzs(p.price)}
                                {p.discountPrice ? ` → ${formatUzs(p.discountPrice)}` : ''} ·{' '}
                                {p.prepMinutes} daq
                              </p>
                              <p className="text-[11px] text-slate-400 font-mono-num truncate mt-0.5">
                                {p.recipe && p.recipe.length > 0
                                  ? `Tarkib: ${p.recipe
                                      .map((r) => `${r.ingredientName} (${r.qty} ${r.unit})`)
                                      .join(', ')}`
                                  : 'Ombor retsepti biriktirilmagan'}
                              </p>
                              {isBlockedByStock && (
                                <p className="text-[11px] font-semibold text-red-700 mt-0.5">
                                  Buyurtma tugmalari avtomatik o‘chirilgan — omborda tugagan:{' '}
                                  {p.blockingIngredients?.join(', ') || 'masalliq'}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleProductAvailability(restaurant.id, p)}
                              title="Qo‘lda yoqish/o‘chirish holati"
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                                !isOrderable && isBlockedByStock
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : isManualOn
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-700'
                              }`}
                            >
                              {!isOrderable && isBlockedByStock
                                ? 'Omborda tugagan (Avto-o‘chgan)'
                                : isManualOn
                                  ? 'Mavjud'
                                  : 'Qo‘lda o‘chirilgan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setProductModal(p)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                            >
                              Tahrirlash
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  kind: 'product',
                                  id: p.id,
                                  label: p.name,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700"
                            >
                              O‘chirish
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WORKFLOW ROUTES */}
          {tab === 'routes' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Menyu turkumlari bo‘yicha ish jarayoni
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Har bir turkum qaysi ish turkumlaridan ketma-ket o‘tishini belgilang. Takrorlangan bosqich avtomatik kutish nuqtasi bo‘lib xizmat qiladi.
                </p>
              </div>

              {categories.length === 0 ? (
                <p className="text-sm text-slate-500">Avval menyu turkumlarini yarating.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedWfCatId(cat.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                          selectedWfCatId === cat.id
                            ? 'bg-[#254432] text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2">
                    {wfStagesDraft.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        Hali bosqich qo‘shilmagan.
                      </span>
                    ) : (
                      wfStagesDraft.map((stKey, i) => {
                        const st = stations.find((x) => `station:${x.id}` === stKey);
                        return (
                          <div
                            key={`${stKey}-${i}`}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                          >
                            <span className="font-mono-num text-[#254432]">{i + 1}.</span>
                            <span>{st?.name || 'Ish turkumi'}</span>
                            <button
                              type="button"
                              disabled={i === 0}
                              onClick={() => {
                                const next = [...wfStagesDraft];
                                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                                setWfStagesDraft(next);
                              }}
                              className="p-0.5 text-slate-500 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={i === wfStagesDraft.length - 1}
                              onClick={() => {
                                const next = [...wfStagesDraft];
                                [next[i], next[i + 1]] = [next[i + 1], next[i]];
                                setWfStagesDraft(next);
                              }}
                              className="p-0.5 text-slate-500 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setWfStagesDraft(wfStagesDraft.filter((_, idx) => idx !== i))
                              }
                              className="p-0.5 text-red-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                    <span className="text-xs text-slate-400">→</span>
                    <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                      Mijoz ekrani
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={wfAddStationId}
                      onChange={(e) => setWfAddStationId(e.target.value)}
                      className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white min-w-[200px]"
                    >
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!wfAddStationId}
                      onClick={() =>
                        setWfStagesDraft((prev) => [...prev, `station:${wfAddStationId}`])
                      }
                      className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      + Bosqich qo‘shish
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await saveCategoryWorkflow(restaurant, selectedWfCatId, wfStagesDraft);
                        showNotice('Ish jarayoni saqlandi');
                      }}
                      className="h-10 px-5 rounded-xl bg-[#254432] text-white text-xs font-bold hover:bg-[#1B3325]"
                    >
                      Saqlash
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* INVENTORY & RECIPES */}
          {tab === 'inventory' && (
            <InventoryTab
              restaurant={restaurant}
              actorName={user.displayName}
              ingredients={ingredients}
              stockMovements={stockMovements}
              products={products}
              categories={categories}
              onNotice={showNotice}
            />
          )}

          {/* COMPLAINTS & QR */}
          {tab === 'complaints' && (
            <ComplaintsTab
              restaurant={restaurant}
              actorName={user.displayName}
              complaints={complaints}
              tables={tables}
              originBase={originBase}
              onCopyLink={copyLink}
              onDownloadQrSvg={downloadQrSvg}
              onNotice={showNotice}
            />
          )}

          {/* ADMIN TERMINAL */}
          {tab === 'terminal' && (
            <AdminTerminalTab
              restaurant={restaurant}
              actorName={user.displayName}
              categories={categories}
              products={products}
              ingredients={ingredients}
              tables={tables}
              stations={stations}
              onNotice={showNotice}
            />
          )}

          {/* STAFF */}
          {tab === 'staff' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Xodimlar</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Har bir xodimga login, PIN-kod va ish turkumi biriktiriladi. Limit:{' '}
                    {staff.length}/{restaurant.staffLimit}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={staff.length >= restaurant.staffLimit || stations.length === 0}
                  onClick={() =>
                    setStaffModal({
                      name: '',
                      phone: '',
                      email: '',
                      login: '',
                      pinCode: '',
                      role: 'oshxona',
                      stationId: stations[0]?.id || '',
                      stationIds: stations[0]?.id ? [stations[0].id] : [],
                      active: true,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-semibold hover:bg-[#1B3325] disabled:bg-slate-300 inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Xodim qo‘shish
                </button>
              </div>

              {staff.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl py-14 text-center text-sm text-slate-500">
                  Hali xodim qo‘shilmagan.
                </div>
              ) : (
                <div className="space-y-3">
                  {staff.map((stf) => {
                    const stName =
                      stations.find((s) => s.id === stf.stationId)?.name || 'Tanlanmagan';
                    return (
                      <div
                        key={stf.id}
                        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900">{stf.name}</h3>
                            <span
                              className={`text-xs font-semibold ${
                                stf.active ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {stf.active ? 'Faol' : 'To‘xtatilgan'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                            {STAFF_ROLE_LABELS[stf.role]} · {stName} · Login: {stf.login} · PIN:{' '}
                            {stf.pinCode}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setStaffModal(stf)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                          >
                            Tahrirlash
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'staff',
                                id: stf.id,
                                label: stf.name,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700"
                          >
                            O‘chirish
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CUSTOMERS */}
          {tab === 'customers' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Mijozlar bazasi</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    To‘langan buyurtmalar asosida avtomatik shakllanadi.
                  </p>
                </div>
                <input
                  type="search"
                  value={custQuery}
                  onChange={(e) => setCustQuery(e.target.value)}
                  placeholder="Ism yoki telefon bo‘yicha qidirish..."
                  className="h-10 px-3.5 rounded-xl border border-slate-200 text-sm w-64"
                />
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Mijozlar ro‘yxati hozircha bo‘sh.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Ism</th>
                        <th className="py-3 px-4 font-semibold">Telefon</th>
                        <th className="py-3 px-4 font-semibold text-right">Buyurtmalar</th>
                        <th className="py-3 px-4 font-semibold text-right">Jami xarid</th>
                        <th className="py-3 px-4 font-semibold text-right">Oxirgi tashrif</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                          <td className="py-3 px-4 font-mono-num text-slate-600">
                            {c.phone || '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num">{c.ordersCount}</td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-[#254432]">
                            {formatUzs(c.totalSpent)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-500">
                            {formatTimestampDateTime(c.lastOrderAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* REPORTS & SETTINGS */}
          {tab === 'reports' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Savdo hisobotlari</h2>
                    <p className="text-xs text-slate-500">Vaqt oralig‘i bo‘yicha moliyaviy tahlil</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        ['today', 'Bugun'],
                        ['7d', '7 kun'],
                        ['30d', '30 kun'],
                        ['all', 'Barchasi'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setReportRange(k)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          reportRange === k
                            ? 'bg-[#254432] text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={exportCsvReport}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV yuklab olish
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-xs text-slate-500">Jami tushum</p>
                    <p className="font-mono-num text-lg font-bold text-[#254432] mt-1">
                      {formatUzs(reportStats.totalRevenue)}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-xs text-slate-500">Buyurtmalar / Bekor</p>
                    <p className="font-mono-num text-lg font-bold mt-1">
                      {reportStats.validCount} / {reportStats.cancelledCount}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-xs text-slate-500">O‘rtacha chek</p>
                    <p className="font-mono-num text-lg font-bold mt-1">
                      {formatUzs(reportStats.avgCheck)}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-xs text-slate-500">Naqd / Karta / Onlayn</p>
                    <p className="font-mono-num text-xs font-bold mt-1.5 leading-relaxed">
                      {formatUzs(reportStats.cashSum)} / {formatUzs(reportStats.cardSum)} /{' '}
                      {formatUzs(reportStats.onlineSum)}
                    </p>
                  </div>
                </div>
              </div>

              <SlaAnalyticsSection
                title="Tanlangan davr bo‘yicha ijro tezligi va samaradorlik"
                orders={filteredReportOrders}
              />

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Restoran sozlamalari</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Restoran nomi
                    </label>
                    <input
                      type="text"
                      value={restName}
                      onChange={(e) => setRestName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Restoran turi
                    </label>
                    <input
                      type="text"
                      value={restType}
                      onChange={(e) => setRestType(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Manzil
                    </label>
                    <input
                      type="text"
                      value={restAddress}
                      onChange={(e) => setRestAddress(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Yetkazib berish narxi (so‘m)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      step={500}
                      value={restDeliveryFee}
                      onChange={(e) => setRestDeliveryFee(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer md:self-end md:pb-2.5">
                    <input
                      type="checkbox"
                      checked={restOpen}
                      onChange={(e) => setRestOpen(e.target.checked)}
                      className="accent-[#254432]"
                    />
                    Restoran hozir buyurtma qabul qilish uchun ochiq
                  </label>
                </div>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={async () => {
                    setSavingSettings(true);
                    try {
                      await updateRestaurantSettings(restaurant.id, {
                        name: restName,
                        restaurantType: restType,
                        address: restAddress,
                        deliveryFee: Math.max(0, Math.round(Number(restDeliveryFee) || 0)),
                        isOpen: restOpen,
                      });
                      showNotice('Sozlamalar saqlandi');
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#254432] text-white text-xs font-bold hover:bg-[#1B3325]"
                >
                  {savingSettings ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Table Modal */}
      {tableModal && (
        <ModalBox
          title={tableModal.id ? 'Stolni tahrirlash' : 'Yangi stol'}
          onClose={() => setTableModal(null)}
        >
          <form
            className="space-y-3 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              const num = String(tableModal.number || '').trim();
              if (!/^\d{1,4}$/.test(num)) {
                showNotice('Stol raqami 1–4 xonali raqam bo‘lishi kerak');
                return;
              }
              if (tables.some((t) => t.number === num && t.id !== tableModal.id)) {
                showNotice('Bu stol raqami allaqachon mavjud');
                return;
              }
              await saveTable(restaurant, {
                id: tableModal.id,
                number: num,
                name: tableModal.name || `${num}-stol`,
                capacity: Number(tableModal.capacity) || 4,
                active: tableModal.active !== false,
                hallStatus: tableModal.hallStatus,
              });
              setTableModal(null);
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Stol raqami
              </label>
              <input
                required
                value={tableModal.number || ''}
                onChange={(e) => setTableModal({ ...tableModal, number: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Stol nomi
              </label>
              <input
                value={tableModal.name || ''}
                onChange={(e) => setTableModal({ ...tableModal, name: e.target.value })}
                placeholder="Masalan: 1-stol yoki VIP-1"
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                O‘rindiqlar soni
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={tableModal.capacity || 4}
                onChange={(e) => setTableModal({ ...tableModal, capacity: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
              />
            </div>
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
            >
              Saqlash
            </button>
          </form>
        </ModalBox>
      )}

      {/* Station Modal */}
      {stationModal && (
        <ModalBox
          title={stationModal.id ? 'Ish turkumini tahrirlash' : 'Yangi ish turkumi'}
          onClose={() => setStationModal(null)}
        >
          <form
            className="space-y-3 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              await saveStation(restaurant, {
                id: stationModal.id,
                name: stationModal.name || 'Bo‘lim',
                description: stationModal.description,
                stationType: (stationModal.stationType || 'custom') as StationType,
                isCore: stationModal.isCore,
                active: stationModal.active !== false,
                sortOrder: stationModal.sortOrder || stations.length + 1,
              });
              setStationModal(null);
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Bo‘lim nomi
              </label>
              <input
                required
                value={stationModal.name || ''}
                onChange={(e) => setStationModal({ ...stationModal, name: e.target.value })}
                placeholder="Masalan: Oshxona, Bar, Gril"
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Turi</label>
              <select
                disabled={Boolean(stationModal.isCore)}
                value={stationModal.stationType || 'oshxona'}
                onChange={(e) =>
                  setStationModal({ ...stationModal, stationType: e.target.value as StationType })
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
              >
                <option value="oshxona">Oshxona</option>
                <option value="bar">Bar</option>
                <option value="custom">Qo‘shimcha bo‘lim (Gril / Pitsa / Qadoqlash)</option>
                {stationModal.isCore && <option value="kassa">Kassa</option>}
                {stationModal.isCore && <option value="razdasha">Razdasha</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tavsif</label>
              <input
                value={stationModal.description || ''}
                onChange={(e) =>
                  setStationModal({ ...stationModal, description: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
            >
              Saqlash
            </button>
          </form>
        </ModalBox>
      )}

      {/* Category Modal */}
      {categoryModal && (
        <ModalBox
          title={categoryModal.id ? 'Turkumni tahrirlash' : 'Yangi menyu turkumi'}
          onClose={() => setCategoryModal(null)}
        >
          <form
            className="space-y-3 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              await saveCategory(restaurant, {
                id: categoryModal.id,
                name: categoryModal.name || 'Turkum',
                sortOrder: Number(categoryModal.sortOrder) || 1,
                active: categoryModal.active !== false,
              });
              setCategoryModal(null);
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Turkum nomi
              </label>
              <input
                required
                value={categoryModal.name || ''}
                onChange={(e) => setCategoryModal({ ...categoryModal, name: e.target.value })}
                placeholder="Masalan: Burgerlar"
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tartib raqami
              </label>
              <input
                type="number"
                value={categoryModal.sortOrder || 1}
                onChange={(e) =>
                  setCategoryModal({ ...categoryModal, sortOrder: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={categoryModal.active !== false}
                onChange={(e) =>
                  setCategoryModal({ ...categoryModal, active: e.target.checked })
                }
              />
              Mijoz menyusida faol
            </label>
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
            >
              Saqlash
            </button>
          </form>
        </ModalBox>
      )}

      {/* Product Modal */}
      {productModal && (
        <ModalBox
          title={productModal.id ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot'}
          onClose={() => setProductModal(null)}
        >
          <form
            className="space-y-3 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              await saveProduct(restaurant, {
                id: productModal.id,
                categoryId: productModal.categoryId || categories[0]?.id || '',
                name: productModal.name || 'Mahsulot',
                description: productModal.description,
                price: Number(productModal.price) || 0,
                discountPrice: productModal.discountPrice
                  ? Number(productModal.discountPrice)
                  : undefined,
                imageUrl: productModal.imageUrl,
                prepMinutes: Number(productModal.prepMinutes) || 10,
                stationId: productModal.stationId,
                available: (productModal.isManualAvailable ?? productModal.available) !== false,
                isManualAvailable:
                  (productModal.isManualAvailable ?? productModal.available) !== false,
                active: productModal.active !== false,
                popular: Boolean(productModal.popular),
                modifiers: productModal.modifiers || [],
                recipe: productModal.recipe || [],
              });
              setProductModal(null);
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Mahsulot nomi
              </label>
              <input
                required
                value={productModal.name || ''}
                onChange={(e) => setProductModal({ ...productModal, name: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Narxi (so‘m)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={productModal.price ?? 0}
                  onChange={(e) =>
                    setProductModal({ ...productModal, price: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Chegirma narxi (ixtiyoriy)
                </label>
                <input
                  type="number"
                  min={0}
                  value={productModal.discountPrice ?? ''}
                  onChange={(e) =>
                    setProductModal({
                      ...productModal,
                      discountPrice: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Menyu turkumi
                </label>
                <select
                  value={productModal.categoryId || ''}
                  onChange={(e) =>
                    setProductModal({ ...productModal, categoryId: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tayyorlash vaqti (daq)
                </label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={productModal.prepMinutes ?? 10}
                  onChange={(e) =>
                    setProductModal({ ...productModal, prepMinutes: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Rasm (tayyor to‘plam yoki URL)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {IMAGE_PRESET_OPTIONS.map((opt) => (
                  <button
                    key={opt.url}
                    type="button"
                    onClick={() => setProductModal({ ...productModal, imageUrl: opt.url })}
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      productModal.imageUrl === opt.url
                        ? 'border-[#254432] bg-[#EDF4EB] text-[#254432] font-semibold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                value={productModal.imageUrl || ''}
                onChange={(e) => setProductModal({ ...productModal, imageUrl: e.target.value })}
                placeholder="/src/assets/images/..."
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tavsif</label>
              <input
                value={productModal.description || ''}
                onChange={(e) =>
                  setProductModal({ ...productModal, description: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Qo‘shimcha tanlovlar</span>
                <button
                  type="button"
                  onClick={() =>
                    setProductModal({
                      ...productModal,
                      modifiers: [
                        ...(productModal.modifiers || []),
                        { id: makeId('mod'), name: 'Qo‘shimcha sous', price: 3000 },
                      ],
                    })
                  }
                  className="text-xs font-semibold text-[#254432]"
                >
                  + Qo‘shish
                </button>
              </div>
              {(productModal.modifiers || []).map((m: ProductModifier, idx: number) => (
                <div key={m.id} className="flex gap-2 items-center">
                  <input
                    value={m.name}
                    onChange={(e) => {
                      const next = [...(productModal.modifiers || [])];
                      next[idx] = { ...m, name: e.target.value };
                      setProductModal({ ...productModal, modifiers: next });
                    }}
                    className="flex-1 h-8 px-2 rounded border border-slate-200 text-xs bg-white"
                  />
                  <input
                    type="number"
                    value={m.price}
                    onChange={(e) => {
                      const next = [...(productModal.modifiers || [])];
                      next[idx] = { ...m, price: Number(e.target.value) };
                      setProductModal({ ...productModal, modifiers: next });
                    }}
                    className="w-24 h-8 px-2 rounded border border-slate-200 text-xs font-mono-num bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setProductModal({
                        ...productModal,
                        modifiers: (productModal.modifiers || []).filter((_, i) => i !== idx),
                      })
                    }
                    className="text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  Mahsulot masalliqlari (Retsept)
                </span>
                <button
                  type="button"
                  disabled={ingredients.length === 0}
                  onClick={() => {
                    const first = ingredients[0];
                    if (!first) return;
                    setProductModal({
                      ...productModal,
                      recipe: [
                        ...(productModal.recipe || []),
                        {
                          ingredientId: first.id,
                          ingredientName: first.name,
                          qty: 1,
                          unit: first.unit,
                        },
                      ],
                    });
                  }}
                  className="text-xs font-semibold text-[#254432] disabled:opacity-40"
                >
                  + Masalliq qo‘shish
                </button>
              </div>
              {ingredients.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Avval &quot;Ombor va Masalliqlar&quot; bo‘limidan masalliqlar qo‘shing.
                </p>
              ) : (
                (productModal.recipe || []).map((rec: ProductIngredientItem, idx: number) => (
                  <div key={`${rec.ingredientId}-${idx}`} className="flex gap-2 items-center">
                    <select
                      value={rec.ingredientId}
                      onChange={(e) => {
                        const ing = ingredients.find((x) => x.id === e.target.value);
                        if (!ing) return;
                        const next = [...(productModal.recipe || [])];
                        next[idx] = {
                          ...rec,
                          ingredientId: ing.id,
                          ingredientName: ing.name,
                          unit: ing.unit,
                        };
                        setProductModal({ ...productModal, recipe: next });
                      }}
                      className="flex-1 h-8 px-2 rounded border border-slate-200 text-xs bg-white"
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
                      value={rec.qty}
                      onChange={(e) => {
                        const next = [...(productModal.recipe || [])];
                        next[idx] = { ...rec, qty: Number(e.target.value) };
                        setProductModal({ ...productModal, recipe: next });
                      }}
                      className="w-20 h-8 px-2 rounded border border-slate-200 text-xs font-mono-num bg-white"
                    />
                    <span className="text-xs text-slate-500 w-10 shrink-0">{rec.unit}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setProductModal({
                          ...productModal,
                          recipe: (productModal.recipe || []).filter((_, i) => i !== idx),
                        })
                      }
                      className="text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={(productModal.isManualAvailable ?? productModal.available) !== false}
                  onChange={(e) =>
                    setProductModal({
                      ...productModal,
                      isManualAvailable: e.target.checked,
                      available: e.target.checked,
                    })
                  }
                />
                Mavjud (qo‘lda yoqish)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(productModal.popular)}
                  onChange={(e) =>
                    setProductModal({ ...productModal, popular: e.target.checked })
                  }
                />
                Mashhur taom
              </label>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
            >
              Saqlash
            </button>
          </form>
        </ModalBox>
      )}

      {/* Staff Modal */}
      {staffModal && (
        <ModalBox
          title={staffModal.id ? 'Xodimni tahrirlash' : 'Yangi xodim'}
          onClose={() => setStaffModal(null)}
        >
          <form
            className="space-y-3 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              await saveStaffMember(restaurant, {
                id: staffModal.id,
                name: staffModal.name || 'Xodim',
                phone: staffModal.phone,
                email: staffModal.email,
                login: staffModal.login || 'xodim',
                pinCode: staffModal.pinCode || '1111',
                role: (staffModal.role || 'oshxona') as StaffRole,
                stationId: staffModal.stationId || stations[0]?.id || '',
                stationIds: staffModal.stationIds || [staffModal.stationId || stations[0]?.id || ''],
                active: staffModal.active !== false,
              });
              setStaffModal(null);
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Ism va familiya
              </label>
              <input
                required
                value={staffModal.name || ''}
                onChange={(e) => setStaffModal({ ...staffModal, name: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Login</label>
                <input
                  required
                  value={staffModal.login || ''}
                  onChange={(e) => setStaffModal({ ...staffModal, login: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">PIN-kod</label>
                <input
                  required
                  value={staffModal.pinCode || ''}
                  onChange={(e) => setStaffModal({ ...staffModal, pinCode: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Lavozimi</label>
                <select
                  value={staffModal.role || 'oshxona'}
                  onChange={(e) =>
                    setStaffModal({ ...staffModal, role: e.target.value as StaffRole })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
                >
                  {(['kassir', 'oshxona', 'bar', 'razdasha', 'ofitsiant'] as StaffRole[]).map(
                    (r) => (
                      <option key={r} value={r}>
                        {STAFF_ROLE_LABELS[r]}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Asosiy ish turkumi
                </label>
                <select
                  value={staffModal.stationId || ''}
                  onChange={(e) =>
                    setStaffModal({ ...staffModal, stationId: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
                >
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Qo‘shimcha ish turkumlari
              </label>
              <div className="flex flex-wrap gap-2">
                {stations.map((s) => {
                  const checked = (staffModal.stationIds || []).includes(s.id);
                  return (
                    <label key={s.id} className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const prev = staffModal.stationIds || [];
                          const next = e.target.checked
                            ? [...prev, s.id]
                            : prev.filter((x) => x !== s.id);
                          setStaffModal({ ...staffModal, stationIds: next });
                        }}
                      />
                      {s.name}
                    </label>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={staffModal.active !== false}
                onChange={(e) => setStaffModal({ ...staffModal, active: e.target.checked })}
              />
              Faol xodim
            </label>
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
            >
              Saqlash
            </button>
          </form>
        </ModalBox>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete?.kind === 'table'
            ? 'Stolni o‘chirish'
            : pendingDelete?.kind === 'station'
              ? 'Ish turkumini o‘chirish'
              : pendingDelete?.kind === 'category'
                ? 'Menyu turkumini o‘chirish'
                : pendingDelete?.kind === 'product'
                  ? 'Mahsulotni o‘chirish'
                  : 'Xodimni o‘chirish'
        }
        description={
          pendingDelete
            ? `“${pendingDelete.label}” butunlay o‘chiriladi. Ushbu amalni ortga qaytarib bo‘lmaydi.`
            : ''
        }
        confirmLabel="Ha, o‘chirish"
        busyLabel="O‘chirilmoqda..."
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete || !restaurant) return;
          const target = pendingDelete;
          if (target.kind === 'table') {
            await deleteTable(restaurant.id, target.id);
          } else if (target.kind === 'station') {
            await deleteStation(restaurant.id, target.id);
          } else if (target.kind === 'category') {
            await deleteCategory(restaurant.id, target.id);
          } else if (target.kind === 'product') {
            await deleteProduct(restaurant.id, target.id);
          } else if (target.kind === 'staff') {
            await deleteStaffMember(restaurant.id, target.id);
          }
          setPendingDelete(null);
          showNotice(`“${target.label}” o‘chirildi`);
        }}
      />
    </div>
  );
}

function ModalBox({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
