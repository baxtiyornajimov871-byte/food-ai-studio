import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Store, LogOut, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BackButton } from '../components/BackButton';
import { PasswordLoginCard } from '../components/PasswordLoginCard';
import {
  createRestaurantWithCoreStations,
  seedDemoRestaurantForUser,
  subscribeOwnerRestaurants,
} from '../lib/foodService';
import type { Restaurant } from '../types/food';

export function OwnerHomePage() {
  const {
    user,
    adminRecord,
    adminChecked,
    loading,
    isSuperAdmin,
    signOut,
  } = useAuth();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('Burger, Lavash va Pitsa');
  const [newAddress, setNewAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    return subscribeOwnerRestaurants(user.uid, setRestaurants);
  }, [user]);

  const restaurantLimit = isSuperAdmin ? 100 : adminRecord?.restaurantLimit || 1;
  const stationLimit = isSuperAdmin ? 100 : adminRecord?.stationLimit || 8;
  const staffLimit = isSuperAdmin ? 500 : adminRecord?.staffLimit || 25;
  const planName = isSuperAdmin ? 'Enterprise' : adminRecord?.plan || 'Standart';
  const isPaused = Boolean(adminRecord?.paused);

  const handleSeedDemo = async () => {
    if (!user || creatingDemo) return;
    if (!isSuperAdmin && (!adminRecord || adminRecord.paused)) {
      setErrorMsg('Sizga Super Admin tomonidan restoran yaratish ruxsati berilmagan.');
      return;
    }
    setCreatingDemo(true);
    setErrorMsg(null);
    try {
      const restId = await seedDemoRestaurantForUser({
        ownerUid: user.uid,
        ownerEmail: user.email || '',
        ownerName: user.displayName || 'Restoran egasi',
        adminId: adminRecord?.id,
        isSuperAdmin,
      });
      window.location.hash = `#/restaurant/${restId}`;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo restoran yaratilmadi.');
    } finally {
      setCreatingDemo(false);
    }
  };

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    if (!isSuperAdmin && (!adminRecord || adminRecord.paused)) {
      setErrorMsg('Sizga Super Admin tomonidan restoran yaratish ruxsati berilmagan.');
      return;
    }
    if (restaurants.length >= restaurantLimit) {
      setErrorMsg('Sizga ajratilgan restoranlar limiti tugadi.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const restId = await createRestaurantWithCoreStations({
        adminId: adminRecord?.id || `self_${user.uid.slice(0, 18)}`,
        ownerUid: user.uid,
        name: newName,
        restaurantType: newType,
        address: newAddress,
        stationLimit,
        staffLimit,
        plan: planName,
        actorName: user.displayName || user.email || 'Admin',
      });
      setShowNewModal(false);
      setNewName('');
      setNewAddress('');
      window.location.hash = `#/restaurant/${restId}`;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restoran yaratilmadi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || (user && !adminChecked)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }

  if (!user) {
    return (
      <PasswordLoginCard
        badge="FOOD PLATFORMASI"
        title="Restoran admin kirishi"
        subtitle="Super Admin tomonidan sizga berilgan login va parol bilan kiring."
        theme="cream"
        footer={
          <>
            <a href="#/" className="hover:text-[#254432]">
              ← Bosh sahifa
            </a>
            <a href="#/super-admin" className="hover:text-[#254432]">
              Super Admin kirishi →
            </a>
          </>
        }
      />
    );
  }

  if (!isSuperAdmin && !adminRecord) {
    return (
      <div className="min-h-screen bg-[#F5F1E9] flex items-center justify-center p-6">
        <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-8 max-w-md w-full space-y-4">
          <h1 className="text-xl font-bold text-[#26352B]">Kirish ruxsati berilmagan</h1>
          <p className="text-sm text-[#5B685E] leading-relaxed">
            Ushbu hisobga ({user.login || user.email}) Super Admin tomonidan administrator ruxsati biriktirilmagan yoki o‘chirilgan. Kirish uchun Super Admin bilan bog‘laning.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={signOut}
              className="flex-1 h-10 rounded-xl bg-[#254432] text-white text-xs font-bold"
            >
              Boshqa login bilan kirish
            </button>
            <a
              href="#/"
              className="h-10 px-4 rounded-xl border border-[#E7E0D5] text-xs font-semibold flex items-center"
            >
              Bosh sahifa
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton theme="light" fallbackHref="#/" />
          <a href="#/" className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate">
            FOOD · Restoran boshqaruvi
          </a>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline text-xs text-slate-500">{user.login || user.email}</span>
          {isSuperAdmin && (
            <a
              href="#/super"
              className="text-xs font-semibold text-[#254432] hover:underline whitespace-nowrap"
            >
              Super Admin paneli
            </a>
          )}
          <button
            type="button"
            onClick={signOut}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {isPaused && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
            Sizning administrator hisobingiz vaqtincha to‘xtatilgan. Platforma egasiga murojaat qiling.
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Mening restoranlarim</h1>
            <p className="text-xs text-slate-500 mt-1 font-mono-num">
              Tarif: {planName} · Restoranlar: {restaurants.length}/{restaurantLimit} · Bo‘limlar limiti:{' '}
              {stationLimit} · Xodimlar limiti: {staffLimit}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={creatingDemo || isPaused || restaurants.length >= restaurantLimit}
              onClick={handleSeedDemo}
              className="px-4 py-2.5 rounded-xl border border-[#254432] text-[#254432] text-xs font-bold hover:bg-[#EDF4EB] disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {creatingDemo ? 'Yaratilmoqda...' : 'Demo restoran yaratish'}
            </button>
            <button
              type="button"
              disabled={isPaused || restaurants.length >= restaurantLimit}
              onClick={() => setShowNewModal(true)}
              className="px-4 py-2.5 rounded-xl bg-[#254432] text-white text-xs font-bold hover:bg-[#1B3325] disabled:bg-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Yangi restoran
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {errorMsg}
          </div>
        )}

        {restaurants.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-4">
            <Store className="w-10 h-10 text-[#254432] mx-auto opacity-80" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Hali restoran yaratilmagan</h2>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Tayyor menyu, 6 ta stol QR-kodi, Kassa, Oshxona, Bar va Razdasha bilan sinab ko‘rish uchun “Demo restoran yaratish” tugmasini bosing.
              </p>
            </div>
            <button
              type="button"
              disabled={creatingDemo || isPaused}
              onClick={handleSeedDemo}
              className="px-5 py-2.5 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] inline-flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {creatingDemo ? 'Tayyorlanmoqda...' : '1 bosishda Demo restoran yaratish'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {restaurants.map((r) => (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{r.name}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.restaurantType} · {r.address}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        r.paused
                          ? 'text-red-700'
                          : r.isOpen
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {r.paused ? 'Bloklangan' : r.isOpen ? 'Ochiq' : 'Yopiq'}
                    </span>
                  </div>
                  <p className="text-xs font-mono-num text-slate-400 mt-3">
                    Kod: {r.staffCode} · Tarif: {r.plan}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                  <a
                    href={`#/restaurant/${r.id}`}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#254432] text-white text-xs font-bold text-center hover:bg-[#1B3325] whitespace-nowrap"
                  >
                    Boshqaruv paneli →
                  </a>
                  <a
                    href={`#/order/${encodeURIComponent(r.staffCode)}`}
                    className="py-2 px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    Onlayn menyu
                  </a>
                  <a
                    href={`#/staff/${encodeURIComponent(r.staffCode)}`}
                    className="py-2 px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    Kassa / Xodimlar
                  </a>
                  <a
                    href={`#/display/${encodeURIComponent(r.staffCode)}`}
                    className="py-2 px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    Mijozlar ekrani
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Yangi restoran yaratish</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRestaurant} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Restoran nomi
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Masalan: FOOD Choyxona"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Restoran turi
                </label>
                <input
                  required
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Manzil</label>
                <input
                  required
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Shahar, ko‘cha"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <p className="text-xs text-slate-500">
                Yaratilganda “Kassa” va “Razdasha” ish turkumlari avtomatik qo‘shiladi.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
              >
                {submitting ? 'Yaratilmoqda...' : 'Yaratish'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
