import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LogOut, MailCheck, Plus, RefreshCw, Shield, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PasswordLoginCard } from '../components/PasswordLoginCard';
import {
  createRestaurantWithCoreStations,
  deleteAdminRecord,
  deleteRestaurantBySuperAdmin,
  provisionRestaurantAdminAccount,
  saveRestaurantAdmin,
  subscribeAllAdmins,
  subscribeAllRestaurants,
  toggleAdminPaused,
  toggleRestaurantPaused,
  updateRestaurantLimitsBySuperAdmin,
} from '../lib/foodService';
import { normalizeLoginToEmail } from '../lib/firebase';
import {
  SUPER_ADMIN_EMAIL,
  type Restaurant,
  type RestaurantAdmin,
} from '../types/food';

export function SuperAdminPage({ initialTab = 'overview' }: { initialTab?: string }) {
  const {
    user,
    loading,
    isSuperAdmin,
    isSuperAdminPendingVerification,
    resendVerificationEmail,
    refreshAuthUser,
    signOut,
  } = useAuth();
  const [tab, setTab] = useState<'overview' | 'admins' | 'restaurants'>(
    initialTab === 'admins' || initialTab === 'restaurants' ? initialTab : 'overview',
  );

  const [admins, setAdmins] = useState<RestaurantAdmin[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const sentVerifyOnceRef = useRef(false);

  const [adminModal, setAdminModal] = useState<{
    id?: string;
    name: string;
    login: string;
    email: string;
    password: string;
    phone: string;
    restaurantLimit: number;
    stationLimit: number;
    staffLimit: number;
    plan: string;
    paused: boolean;
    alsoCreateRestaurant: boolean;
    restaurantName: string;
    restaurantType: string;
    restaurantAddress: string;
  } | null>(null);
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminSaveError, setAdminSaveError] = useState<string | null>(null);

  const [restLimitModal, setRestLimitModal] = useState<Restaurant | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isSuperAdminPendingVerification || sentVerifyOnceRef.current) return;
    sentVerifyOnceRef.current = true;
    resendVerificationEmail()
      .then(() => {
        setVerifyMessage(`${SUPER_ADMIN_EMAIL} pochtangizga tasdiqlash havolasi yuborildi.`);
      })
      .catch(() => {
        // User can click resend manually if rate-limited
      });
  }, [isSuperAdminPendingVerification]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const u1 = subscribeAllAdmins(setAdmins);
    const u2 = subscribeAllRestaurants(setRestaurants);
    return () => {
      u1();
      u2();
    };
  }, [isSuperAdmin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }

  if (!user) {
    return (
      <PasswordLoginCard
        badge="YOPIQ BOSHQARUV"
        badgeIcon={<Shield className="w-4 h-4" />}
        title="Super Admin kirishi"
        subtitle={`Ushbu panel faqat FOOD platformasi egasi (${SUPER_ADMIN_EMAIL}) uchun mo‘ljallangan.`}
        theme="dark"
        defaultLogin={SUPER_ADMIN_EMAIL}
        loginLabel="Super Admin Email"
        loginPlaceholder={SUPER_ADMIN_EMAIL}
        footer={
          <>
            <a href="#/" className="hover:text-white">
              ← Bosh sahifa
            </a>
            <a href="#/admin" className="hover:text-white">
              Restoran admini kirishi →
            </a>
          </>
        }
      />
    );
  }

  if (isSuperAdminPendingVerification) {
    return (
      <div className="min-h-screen bg-[#0F172A] text-slate-100 flex items-center justify-center p-6">
        <div className="bg-[#1E293B] border border-slate-700 rounded-2xl p-8 max-w-md w-full space-y-5">
          <div className="flex items-center gap-2.5 text-emerald-400">
            <MailCheck className="w-5 h-5" />
            <span className="text-xs font-bold">EMAIL TASDIQLASH</span>
          </div>
          <div>
            <h1 className="text-2xl font-bold">Pochtangizni tasdiqlang</h1>
            <p className="text-sm text-slate-300 mt-2 leading-relaxed">
              Super Admin huquqini faollashtirish uchun <strong>{user.email}</strong> pochtangizga yuborilgan tasdiqlash havolasini oching, so‘ng pastdagi tugmani bosing.
            </p>
          </div>
          {verifyMessage && (
            <p className="text-xs text-emerald-200 bg-emerald-950/60 border border-emerald-800 rounded-xl p-3">
              {verifyMessage}
            </p>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={verifyBusy}
              onClick={async () => {
                setVerifyBusy(true);
                setVerifyMessage(null);
                try {
                  const ok = await refreshAuthUser();
                  if (!ok) {
                    setVerifyMessage('Email hali tasdiqlanmagan. Gmail pochtangizdagi (Spam papkasini ham tekshiring) havolani bosing.');
                  }
                } catch (err) {
                  setVerifyMessage(err instanceof Error ? err.message : 'Tekshirishda xatolik.');
                } finally {
                  setVerifyBusy(false);
                }
              }}
              className="w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              {verifyBusy ? 'Tekshirilmoqda...' : 'Tasdiqladim, kirishni tekshirish'}
            </button>
            <button
              type="button"
              disabled={verifyBusy}
              onClick={async () => {
                setVerifyBusy(true);
                try {
                  await resendVerificationEmail();
                  setVerifyMessage('Tasdiqlash xati qayta yuborildi.');
                } catch (err) {
                  setVerifyMessage(err instanceof Error ? err.message : 'Xat yuborilmadi.');
                } finally {
                  setVerifyBusy(false);
                }
              }}
              className="w-full h-10 rounded-xl border border-slate-600 text-slate-200 text-xs font-semibold hover:bg-slate-800"
            >
              Tasdiqlash xatini qayta yuborish
            </button>
          </div>
          <div className="pt-3 border-t border-slate-700 flex justify-between text-xs text-slate-400">
            <a href="#/" className="hover:text-white">
              ← Bosh sahifa
            </a>
            <button type="button" onClick={signOut} className="hover:text-white">
              Chiqish
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Super Admin huquqi yo‘q</h1>
          <p className="text-sm text-slate-600">
            Siz hozir {user.email} hisobi bilan kirgansiz. Agar restoran administratori bo‘lsangiz, restoran paneliga o‘ting.
          </p>
          <div className="flex gap-2">
            <a
              href="#/owner"
              className="flex-1 h-10 rounded-xl bg-[#254432] text-white text-xs font-bold flex items-center justify-center"
            >
              Restoran paneliga o‘tish
            </a>
            <button
              type="button"
              onClick={signOut}
              className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold"
            >
              Chiqish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminModal || saving) return;
    setSaving(true);
    setAdminSaveError(null);
    try {
      let resolvedEmail = adminModal.email.trim().toLowerCase() || normalizeLoginToEmail(adminModal.login);
      let resolvedLogin = adminModal.login.trim();
      let resolvedOwnerUid: string | undefined;

      if (!adminModal.id) {
        const provisioned = await provisionRestaurantAdminAccount({
          name: adminModal.name,
          loginOrEmail: adminModal.login,
          password: adminModal.password,
        });
        resolvedEmail = provisioned.email;
        resolvedLogin = provisioned.login;
        resolvedOwnerUid = provisioned.uid;
      }

      const adminId = await saveRestaurantAdmin({
        id: adminModal.id,
        name: adminModal.name,
        login: resolvedLogin,
        email: resolvedEmail,
        phone: adminModal.phone,
        ownerUid: resolvedOwnerUid,
        restaurantLimit: adminModal.restaurantLimit,
        stationLimit: adminModal.stationLimit,
        staffLimit: adminModal.staffLimit,
        plan: adminModal.plan,
        paused: adminModal.paused,
      });

      if (!adminModal.id && adminModal.alsoCreateRestaurant && adminModal.restaurantName.trim()) {
        await createRestaurantWithCoreStations({
          adminId,
          ownerUid: resolvedOwnerUid || user.uid,
          name: adminModal.restaurantName,
          restaurantType: adminModal.restaurantType || 'Restoran / Fast-food',
          address: adminModal.restaurantAddress || 'Toshkent',
          stationLimit: adminModal.stationLimit,
          staffLimit: adminModal.staffLimit,
          plan: adminModal.plan,
          actorName: user.displayName || 'Super Admin',
        });
      }
      setAdminModal(null);
    } catch (err) {
      setAdminSaveError(err instanceof Error ? err.message : 'Administrator saqlanmadi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-6">
        <a href="#/" className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap">
          FOOD · Super Admin
        </a>
        <div className="flex items-center gap-4">
          <a
            href="#/owner"
            className="text-xs font-semibold text-[#254432] hover:underline whitespace-nowrap"
          >
            Mening restoranlarim
          </a>
          <button
            type="button"
            onClick={signOut}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" /> Chiqish
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 flex lg:flex-col gap-1">
          {(
            [
              ['overview', 'Platforma boshqaruvi'],
              ['admins', `Adminlar (${admins.length})`],
              ['restaurants', `Restoranlar (${restaurants.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3.5 py-2.5 rounded-lg text-left text-sm font-semibold whitespace-nowrap ${
                tab === k
                  ? 'bg-[#254432] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Adminlar</p>
                  <p className="font-mono-num text-2xl font-bold mt-1">{admins.length}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Restoranlar</p>
                  <p className="font-mono-num text-2xl font-bold mt-1">{restaurants.length}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Faol adminlar</p>
                  <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                    {admins.filter((a) => !a.paused).length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Faol restoranlar</p>
                  <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                    {restaurants.filter((r) => !r.paused).length}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Yangi restoran administratori va limiti
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Administrator uchun login va parol bering hamda restoranlar, ish turkumlari va xodimlar limitini belgilang.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAdminSaveError(null);
                    setShowAdminPass(false);
                    setAdminModal({
                      name: '',
                      login: '',
                      email: '',
                      password: '',
                      phone: '',
                      restaurantLimit: 1,
                      stationLimit: 8,
                      staffLimit: 20,
                      plan: 'Pro',
                      paused: false,
                      alsoCreateRestaurant: true,
                      restaurantName: '',
                      restaurantType: 'Burger, Lavash va Pitsa',
                      restaurantAddress: 'Toshkent',
                    });
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#254432] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Admin yaratish
                </button>
              </div>
            </div>
          )}

          {tab === 'admins' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Restoran administratorlari</h2>
                  <p className="text-xs text-slate-500">
                    Limitlar, tariflar va kirish holatini boshqarish
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAdminSaveError(null);
                    setShowAdminPass(false);
                    setAdminModal({
                      name: '',
                      login: '',
                      email: '',
                      password: '',
                      phone: '',
                      restaurantLimit: 1,
                      stationLimit: 8,
                      staffLimit: 20,
                      plan: 'Pro',
                      paused: false,
                      alsoCreateRestaurant: true,
                      restaurantName: '',
                      restaurantType: 'Restoran / Fast-food',
                      restaurantAddress: 'Toshkent',
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Admin yaratish
                </button>
              </div>

              {admins.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl py-12 text-center text-sm text-slate-500">
                  Hali administrator qo‘shilmagan.
                </div>
              ) : (
                <div className="space-y-3">
                  {admins.map((a) => (
                    <div
                      key={a.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{a.name}</h3>
                          <span
                            className={`text-xs font-bold ${
                              a.paused ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {a.paused ? 'To‘xtatilgan' : 'Faol'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                          Login: {a.login || a.email} · Tarif: {a.plan} · Limitlar: {a.restaurantLimit} restoran /{' '}
                          {a.stationLimit} turkum / {a.staffLimit} xodim
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAdminSaveError(null);
                            setAdminModal({
                              id: a.id,
                              name: a.name,
                              login: a.login || a.email,
                              email: a.email,
                              password: '',
                              phone: a.phone || '',
                              restaurantLimit: a.restaurantLimit,
                              stationLimit: a.stationLimit,
                              staffLimit: a.staffLimit,
                              plan: a.plan,
                              paused: a.paused,
                              alsoCreateRestaurant: false,
                              restaurantName: '',
                              restaurantType: '',
                              restaurantAddress: '',
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          Tahrirlash
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAdminPaused(a)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-amber-700"
                        >
                          {a.paused ? 'Faollashtirish' : 'Pauza'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteAdminRecord(a.id)}
                          className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700"
                        >
                          O‘chirish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'restaurants' && (
            <div className="space-y-3">
              {restaurants.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl py-12 text-center text-sm text-slate-500">
                  Hozircha restoranlar yaratilmagan.
                </div>
              ) : (
                restaurants.map((r) => {
                  const adm = admins.find((a) => a.id === r.adminId);
                  return (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{r.name}</h3>
                          <span
                            className={`text-xs font-bold ${
                              r.paused ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {r.paused ? 'Bloklangan' : 'Faol'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                          Admin: {adm?.name || 'Egasi'} · Kod: {r.staffCode} · Tarif: {r.plan} ·
                          Limit: {r.stationLimit} bo‘lim / {r.staffLimit} xodim
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`#/restaurant/${r.id}`}
                          className="px-3 py-1.5 rounded-lg bg-[#254432] text-white text-xs font-semibold"
                        >
                          Ochish
                        </a>
                        <button
                          type="button"
                          onClick={() => setRestLimitModal(r)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          Limitlar
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleRestaurantPaused(r)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-amber-700"
                        >
                          {r.paused ? 'Faollashtirish' : 'Bloklash'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteRestaurantBySuperAdmin(r.id)}
                          className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700"
                        >
                          O‘chirish
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </main>
      </div>

      {/* Create / Edit Admin Modal */}
      {adminModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                {adminModal.id ? 'Adminni tahrirlash' : 'Yangi restoran administratori'}
              </h3>
              <button
                type="button"
                onClick={() => setAdminModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAdmin} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Administrator ismi
                  </label>
                  <input
                    required
                    value={adminModal.name}
                    onChange={(e) => setAdminModal({ ...adminModal, name: e.target.value })}
                    placeholder="Masalan: Sardor Karimov"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Login (yoki Email)
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(adminModal.id)}
                    value={adminModal.login}
                    onChange={(e) => setAdminModal({ ...adminModal, login: e.target.value })}
                    placeholder="Masalan: oshmarkaz"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>
              </div>
              {!adminModal.id && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kirish paroli (kamida 6 ta belgi)
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={adminModal.password}
                      onChange={(e) => setAdminModal({ ...adminModal, password: e.target.value })}
                      placeholder="••••••"
                      className="w-full h-10 px-3 pr-10 rounded-xl border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Telefon</label>
                  <input
                    value={adminModal.phone}
                    onChange={(e) => setAdminModal({ ...adminModal, phone: e.target.value })}
                    placeholder="998901234567"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tarif</label>
                  <input
                    required
                    value={adminModal.plan}
                    onChange={(e) => setAdminModal({ ...adminModal, plan: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Restoran limiti
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={adminModal.restaurantLimit}
                    onChange={(e) =>
                      setAdminModal({ ...adminModal, restaurantLimit: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Ish turkumi limiti
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={adminModal.stationLimit}
                    onChange={(e) =>
                      setAdminModal({ ...adminModal, stationLimit: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Xodim limiti
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={adminModal.staffLimit}
                    onChange={(e) =>
                      setAdminModal({ ...adminModal, staffLimit: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
              </div>

              {!adminModal.id && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={adminModal.alsoCreateRestaurant}
                      onChange={(e) =>
                        setAdminModal({
                          ...adminModal,
                          alsoCreateRestaurant: e.target.checked,
                        })
                      }
                    />
                    Ushbu admin uchun darhol restoran ham ochish
                  </label>
                  {adminModal.alsoCreateRestaurant && (
                    <div className="space-y-2">
                      <input
                        required
                        value={adminModal.restaurantName}
                        onChange={(e) =>
                          setAdminModal({ ...adminModal, restaurantName: e.target.value })
                        }
                        placeholder="Restoran nomi (masalan: FOOD Burger)"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        value={adminModal.restaurantAddress}
                        onChange={(e) =>
                          setAdminModal({ ...adminModal, restaurantAddress: e.target.value })
                        }
                        placeholder="Manzil"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {adminSaveError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {adminSaveError}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
              >
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Restaurant Limit Modal */}
      {restLimitModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Limitlar · {restLimitModal.name}</h3>
              <button
                type="button"
                onClick={() => setRestLimitModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              className="space-y-3 text-sm"
              onSubmit={async (e) => {
                e.preventDefault();
                await updateRestaurantLimitsBySuperAdmin(restLimitModal, {
                  stationLimit: restLimitModal.stationLimit,
                  staffLimit: restLimitModal.staffLimit,
                  plan: restLimitModal.plan,
                });
                setRestLimitModal(null);
              }}
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tarif</label>
                <input
                  value={restLimitModal.plan}
                  onChange={(e) =>
                    setRestLimitModal({ ...restLimitModal, plan: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Ish turkumi limiti
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={restLimitModal.stationLimit}
                    onChange={(e) =>
                      setRestLimitModal({
                        ...restLimitModal,
                        stationLimit: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Xodim limiti
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={restLimitModal.staffLimit}
                    onChange={(e) =>
                      setRestLimitModal({
                        ...restLimitModal,
                        staffLimit: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#254432] text-white font-bold"
              >
                Saqlash
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
