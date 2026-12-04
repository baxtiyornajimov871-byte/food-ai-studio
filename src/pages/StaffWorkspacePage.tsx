import React, { useEffect, useMemo, useState } from 'react';
import { LogOut, ShieldCheck, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BackButton } from '../components/BackButton';
import { PasswordLoginCard } from '../components/PasswordLoginCard';
import {
  getRestaurantByStaffCode,
  subscribeRestaurantOperations,
} from '../lib/foodService';
import { CashierPosView } from '../components/staff/CashierPosView';
import { StationKdsView } from '../components/staff/StationKdsView';
import { RazdashaView } from '../components/staff/RazdashaView';
import { WaiterView } from '../components/staff/WaiterView';
import {
  STAFF_ROLE_LABELS,
  type CategoryWorkflow,
  type MenuCategory,
  type Order,
  type PaymentRecord,
  type Product,
  type Restaurant,
  type RestaurantTable,
  type StaffMember,
  type Station,
} from '../types/food';

export function StaffWorkspacePage({ staffCode }: { staffCode: string }) {
  const { user, loading: authLoading, isSuperAdmin, signOut } = useAuth();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loadingRest, setLoadingRest] = useState(true);
  const [restError, setRestError] = useState<string | null>(null);

  const [stations, setStations] = useState<Station[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [workflows, setWorkflows] = useState<CategoryWorkflow[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  const [activeStaff, setActiveStaff] = useState<StaffMember | null>(null);
  const [activeStationId, setActiveStationId] = useState<string>('');
  const [loginInput, setLoginInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingRest(true);
    getRestaurantByStaffCode(staffCode)
      .then((res) => {
        if (!active) return;
        if (!res) setRestError('Restoran topilmadi yoki to‘xtatilgan.');
        else setRestaurant(res);
        setLoadingRest(false);
      })
      .catch((err) => {
        if (!active) return;
        setRestError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
        setLoadingRest(false);
      });
    return () => {
      active = false;
    };
  }, [staffCode]);

  const isAuthorizedDevice = useMemo(() => {
    if (!user || !restaurant) return false;
    return (
      isSuperAdmin ||
      restaurant.ownerUid === user.uid ||
      (restaurant.staffUids || []).includes(user.uid)
    );
  }, [user, restaurant, isSuperAdmin]);

  useEffect(() => {
    if (!restaurant || !isAuthorizedDevice) return;
    return subscribeRestaurantOperations(restaurant.id, {
      onStations: setStations,
      onCategories: setCategories,
      onProducts: setProducts,
      onWorkflows: setWorkflows,
      onTables: setTables,
      onStaff: setStaffList,
      onOrders: setOrders,
      onPayments: setPayments,
    });
  }, [restaurant?.id, isAuthorizedDevice]);

  // Auto-restore matched staff by email if possible
  useEffect(() => {
    if (!user?.email || activeStaff || staffList.length === 0) return;
    const match = staffList.find(
      (s) => s.active && s.email && s.email.toLowerCase() === user.email!.toLowerCase(),
    );
    if (match) {
      setActiveStaff(match);
      setActiveStationId(match.stationId);
    }
  }, [user?.email, staffList, activeStaff]);

  const handlePinLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const matched = staffList.find(
      (s) =>
        s.active &&
        s.login.trim().toLowerCase() === loginInput.trim().toLowerCase() &&
        s.pinCode === pinInput.trim(),
    );
    if (!matched) {
      setPinError('Login yoki PIN-kod noto‘g‘ri.');
      return;
    }
    setActiveStaff(matched);
    setActiveStationId(matched.stationId);
    setPinInput('');
  };

  const quickEnterAsOwnerStation = (st: Station) => {
    const role =
      st.stationType === 'kassa'
        ? 'kassir'
        : st.stationType === 'razdasha'
          ? 'razdasha'
          : st.stationType === 'bar'
            ? 'bar'
            : 'oshxona';
    const synthetic: StaffMember = {
      id: `owner_${st.id}`,
      restaurantId: restaurant!.id,
      ownerUid: restaurant!.ownerUid,
      staffUids: restaurant!.staffUids || [],
      name: user?.displayName || 'Restoran egasi',
      login: 'admin',
      pinCode: '',
      role,
      stationId: st.id,
      stationIds: stations.map((x) => x.id),
      active: true,
    };
    setActiveStaff(synthetic);
    setActiveStationId(st.id);
  };

  const quickEnterWaiterAsOwner = () => {
    const razdasha = stations.find((s) => s.stationType === 'razdasha') || stations[0];
    if (!razdasha) return;
    setActiveStaff({
      id: 'owner_waiter',
      restaurantId: restaurant!.id,
      ownerUid: restaurant!.ownerUid,
      staffUids: restaurant!.staffUids || [],
      name: user?.displayName || 'Ofitsiant (Admin)',
      login: 'admin',
      pinCode: '',
      role: 'ofitsiant',
      stationId: razdasha.id,
      stationIds: stations.map((x) => x.id),
      active: true,
    });
    setActiveStationId(razdasha.id);
  };

  if (loadingRest || authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Ish joyi yuklanmoqda...
      </div>
    );
  }

  if (restError || !restaurant) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md text-center">
          <h1 className="text-lg font-bold text-slate-900 mb-2">Xodimlar oynasi ochilmadi</h1>
          <p className="text-sm text-slate-500 mb-5">{restError || 'Restoran topilmadi.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="light" fallbackHref="#/" />
            <a
              href="#/"
              className="inline-flex px-4 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold"
            >
              Bosh sahifa
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <PasswordLoginCard
        badge={`FOOD · ${restaurant.name}`}
        title="Xodimlar terminali"
        subtitle="Restoran qurilmasini ulash uchun restoran administratori login va paroli bilan kiring."
        theme="light"
        footer={
          <>
            <a href="#/" className="hover:text-[#254432]">
              ← Bosh sahifa
            </a>
            <a href="#/admin" className="hover:text-[#254432]">
              Restoran admini →
            </a>
          </>
        }
      />
    );
  }

  if (!isAuthorizedDevice) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Kirish huquqi tasdiqlanmadi</h1>
          <p className="text-sm text-slate-600">
            Siz kirgan hisob ({user.login || user.email}) “{restaurant.name}” restoraniga biriktirilmagan. Restoran egasidan huquq berishini so‘rang yoki boshqa hisob bilan kiring.
          </p>
          <div className="flex flex-wrap gap-2">
            <BackButton theme="light" fallbackHref="#/" />
            <button
              type="button"
              onClick={signOut}
              className="flex-1 h-9 rounded-lg border border-slate-200 text-xs font-semibold"
            >
              Chiqish
            </button>
            <a
              href="#/"
              className="flex-1 h-9 rounded-lg bg-[#254432] text-white text-xs font-semibold flex items-center justify-center"
            >
              Bosh sahifa
            </a>
          </div>
        </div>
      </div>
    );
  }

  const canOpenAdmin = Boolean(isSuperAdmin || restaurant.ownerUid === user.uid);

  if (!activeStaff) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BackButton
              theme="light"
              fallbackHref={canOpenAdmin ? `#/restaurant/${restaurant.id}` : '#/'}
            />
            <span className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate">
              FOOD · {restaurant.name}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`#/display/${encodeURIComponent(restaurant.staffCode)}`}
              className="text-xs font-semibold text-slate-600 hover:text-[#254432] whitespace-nowrap"
            >
              Mijozlar ekrani
            </a>
            {canOpenAdmin && (
              <a
                href={`#/restaurant/${restaurant.id}`}
                className="text-xs font-semibold text-[#254432] hover:underline whitespace-nowrap"
              >
                Boshqaruv paneli
              </a>
            )}
            <button
              type="button"
              onClick={signOut}
              className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" /> Chiqish
            </button>
          </div>
        </header>

        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="max-w-3xl w-full grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handlePinLogin}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5 text-[#254432]">
              <KeyRound className="w-5 h-5" />
              <h1 className="text-xl font-bold text-slate-900">Xodim kirishi</h1>
            </div>
            <p className="text-xs text-slate-500">
              {restaurant.name} · O‘zingizga berilgan login va PIN-kodni kiriting.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Login</label>
              <input
                type="text"
                required
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="Masalan: oshxona1"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">PIN-kod</label>
              <input
                type="password"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
              />
            </div>
            {pinError && <p className="text-xs text-red-600 font-medium">{pinError}</p>}
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325]"
            >
              Ish joyiga kirish
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="w-5 h-5 text-[#254432]" />
              <h2 className="text-base font-bold">Admin / Tezkor ish oynalari</h2>
            </div>
            <p className="text-xs text-slate-500">
              Siz restoran egasi sifatida istalgan bo‘limga to‘g‘ridan-to‘g‘ri o‘tishingiz mumkin.
            </p>
            <div className="grid grid-cols-1 gap-2">
              {stations.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => quickEnterAsOwnerStation(st)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-left text-sm font-semibold text-slate-800 hover:border-[#254432] hover:bg-[#EDF4EB]/50 flex items-center justify-between"
                >
                  <span>{st.name}</span>
                  <span className="text-xs text-[#254432]">Ochish →</span>
                </button>
              ))}
              <button
                type="button"
                onClick={quickEnterWaiterAsOwner}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-left text-sm font-semibold text-slate-800 hover:border-[#254432] hover:bg-[#EDF4EB]/50 flex items-center justify-between"
              >
                <span>Ofitsiant (Zaldagi stollar)</span>
                <span className="text-xs text-[#254432]">Ochish →</span>
              </button>
            </div>
            {staffList.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-500 mb-1.5">
                  Tez to‘ldirish (xodimlar):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {staffList
                    .filter((s) => s.active)
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setLoginInput(s.login);
                          setPinInput(s.pinCode);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-700 hover:bg-slate-200"
                      >
                        {s.login}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>
    );
  }

  const currentStation =
    stations.find((s) => s.id === activeStationId) ||
    stations.find((s) => s.id === activeStaff.stationId) ||
    stations[0];

  const razdashaStation =
    stations.find((s) => s.stationType === 'razdasha') || currentStation;

  const isWaiterMode = activeStaff.role === 'ofitsiant' && activeStationId === activeStaff.stationId;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton
            theme="light"
            label="Orqaga"
            onClick={() => setActiveStaff(null)}
          />
          {canOpenAdmin ? (
            <a
              href={`#/restaurant/${restaurant.id}`}
              className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate"
            >
              FOOD · {restaurant.name}
            </a>
          ) : (
            <span className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate">
              FOOD · {restaurant.name}
            </span>
          )}
          <span className="hidden sm:inline text-sm font-medium text-slate-600 whitespace-nowrap">
            {isWaiterMode ? 'Ofitsiant oynasi' : currentStation?.name || 'Ish oynasi'} ·{' '}
            {activeStaff.name} ({STAFF_ROLE_LABELS[activeStaff.role]})
          </span>
        </div>

        <div className="flex items-center gap-3">
          {activeStaff.stationIds.length > 1 && (
            <select
              value={activeStationId}
              onChange={(e) => setActiveStationId(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white"
            >
              {activeStaff.stationIds.map((sid) => {
                const st = stations.find((x) => x.id === sid);
                if (!st) return null;
                return (
                  <option key={sid} value={sid}>
                    {st.name}
                  </option>
                );
              })}
            </select>
          )}
          <button
            type="button"
            onClick={() => setActiveStaff(null)}
            className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" /> Xodimni almashtirish
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6">
        {isWaiterMode ? (
          <WaiterView
            restaurant={restaurant}
            tables={tables}
            categories={categories}
            products={products}
            workflows={workflows}
            orders={orders}
            activeStaff={activeStaff}
          />
        ) : currentStation?.stationType === 'kassa' ? (
          <CashierPosView
            restaurant={restaurant}
            station={currentStation}
            stations={stations}
            categories={categories}
            products={products}
            workflows={workflows}
            tables={tables}
            orders={orders}
            payments={payments}
            activeStaff={activeStaff}
          />
        ) : currentStation?.stationType === 'razdasha' ? (
          <RazdashaView
            restaurant={restaurant}
            razdashaStation={razdashaStation}
            stations={stations}
            orders={orders}
            activeStaff={activeStaff}
          />
        ) : currentStation ? (
          <StationKdsView
            restaurant={restaurant}
            station={currentStation}
            categories={categories}
            orders={orders}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Ish turkumi topilmadi.
          </div>
        )}
      </main>
    </div>
  );
}
