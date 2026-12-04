import { useEffect, useState } from 'react';
import { ArrowRight, QrCode, ShieldCheck, Store, Users } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FoodImage } from './components/FoodImage';
import { AuthProvider } from './context/AuthContext';
import { subscribePublicRestaurants } from './lib/foodService';
import { initNavigationHistory } from './lib/navigation';
import { FOOD_IMAGES } from './lib/images';
import { ComplaintPage } from './pages/ComplaintPage';
import { DisplayScreenPage } from './pages/DisplayScreenPage';
import { OwnerHomePage } from './pages/OwnerHomePage';
import { PublicMenuPage } from './pages/PublicMenuPage';
import { RestaurantAdminPage } from './pages/RestaurantAdminPage';
import { StaffWorkspacePage } from './pages/StaffWorkspacePage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import type { Restaurant } from './types/food';

function getHashPath(): string {
  const raw = window.location.hash.slice(1) || '/';
  return raw.split('?')[0] || '/';
}

initNavigationHistory();

function PlatformLanding() {
  const [publicRestaurants, setPublicRestaurants] = useState<Restaurant[]>([]);

  useEffect(() => {
    return subscribePublicRestaurants((list) => setPublicRestaurants(list.slice(0, 6)));
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F1E9] text-[#26352B]">
      <header className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 border-b border-[#E3DDD1] flex items-center justify-between gap-8">
        <a href="#/" className="font-display text-xl font-extrabold text-[#254432] whitespace-nowrap shrink-0">
          FOOD
        </a>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#526055]">
          <button
            type="button"
            onClick={() =>
              document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' })
            }
            className="hover:text-[#254432] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Restoranlar
          </button>
          <a href="#/owner" className="hover:text-[#254432] whitespace-nowrap shrink-0">
            Restoran Admin
          </a>
          <a href="#/super-admin" className="hover:text-[#254432] whitespace-nowrap shrink-0">
            Super Admin
          </a>
        </nav>
        <a
          href="#/owner"
          className="px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-bold hover:bg-[#1B3325] transition-colors whitespace-nowrap shrink-0"
        >
          Kabinetga kirish
        </a>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
        <section className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-semibold text-[#315B3B] mb-3">
                Yagona restoran boshqaruv va onlayn buyurtma tizimi
              </p>
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] text-[#26352B] max-w-xl">
                QR menyu, kassa, oshxona va razdasha — bitta sinxron tizimda.
              </h1>
              <p className="mt-4 text-base text-[#5B685E] max-w-lg leading-relaxed">
                Mijoz stol QR-kodi yoki onlayn menyudan buyurtma beradi — kassa qabul qiladi, oshxona va bar alohida tayyorlaydi, razdasha esa tayyor holda topshiradi.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href="#/owner"
                className="px-5 py-3 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] inline-flex items-center gap-2 whitespace-nowrap"
              >
                Restoran boshqaruvini ochish <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#/super-admin"
                className="px-5 py-3 rounded-xl border border-[#D8D1C4] text-[#26352B] text-sm font-semibold hover:bg-[#F5F1E9] whitespace-nowrap"
              >
                Super Admin
              </a>
            </div>
          </div>
          <div className="lg:col-span-5 min-h-[260px]">
            <FoodImage
              src={FOOD_IMAGES.hero}
              alt="FOOD restoran platformasi"
              className="w-full h-full object-cover"
            />
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-6 space-y-2">
            <QrCode className="w-6 h-6 text-[#254432]" />
            <h2 className="text-base font-bold">QR-kod va Onlayn menyu</h2>
            <p className="text-sm text-[#5B685E] leading-relaxed">
              Stol QR-kodi orqali stol raqami avtomatik aniqlanadi va buyurtma darhol kassaga tushadi.
            </p>
          </div>
          <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-6 space-y-2">
            <Store className="w-6 h-6 text-[#254432]" />
            <h2 className="text-base font-bold">Kassa, Oshxona va Razdasha</h2>
            <p className="text-sm text-[#5B685E] leading-relaxed">
              Mahsulotlar turkumlar bo‘yicha ish bo‘limlariga taqsimlanadi va holat real vaqtda yangilanadi.
            </p>
          </div>
          <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-6 space-y-2">
            <Users className="w-6 h-6 text-[#254432]" />
            <h2 className="text-base font-bold">Admin va Super Admin</h2>
            <p className="text-sm text-[#5B685E] leading-relaxed">
              Har bir restoran ma’lumotlari alohida himoyalangan, tarif va xodim limitlari nazoratda.
            </p>
          </div>
        </section>

        <section id="restaurants" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-[#26352B]">Faol restoranlar</h2>
            <span className="text-xs text-[#5B685E]">
              {publicRestaurants.length} ta restoran
            </span>
          </div>

          {publicRestaurants.length === 0 ? (
            <div className="bg-[#FFFEFA] border border-dashed border-[#DFD8CC] rounded-2xl p-10 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-[#254432] mx-auto opacity-75" />
              <p className="text-sm text-[#5B685E]">
                Hozircha restoranlar yaratilmagan. Kabinetga kirib 1 bosishda Demo Restoran yarating.
              </p>
              <a
                href="#/owner"
                className="inline-flex px-4 py-2 rounded-xl bg-[#254432] text-white text-xs font-bold"
              >
                Kabinetga o‘tish
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {publicRestaurants.map((r) => (
                <div
                  key={r.id}
                  className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-[#26352B]">{r.name}</h3>
                      <span className="text-xs font-semibold text-[#315B3B]">
                        {r.isOpen ? 'Ochiq' : 'Yopiq'}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B685E] mt-1">
                      {r.restaurantType} · {r.address}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-3 border-t border-[#EAE4D9]">
                    <a
                      href={`#/order/${encodeURIComponent(r.staffCode)}`}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#254432] text-white text-xs font-bold text-center whitespace-nowrap"
                    >
                      Onlayn menyu
                    </a>
                    <a
                      href={`#/staff/${encodeURIComponent(r.staffCode)}`}
                      className="py-2 px-3 rounded-xl border border-[#D8D1C4] text-xs font-semibold text-[#26352B] whitespace-nowrap"
                    >
                      Xodimlar
                    </a>
                    <a
                      href={`#/display/${encodeURIComponent(r.staffCode)}`}
                      className="py-2 px-3 rounded-xl border border-[#D8D1C4] text-xs font-semibold text-[#26352B] whitespace-nowrap"
                    >
                      Ekran
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function AppRouter() {
  const [path, setPath] = useState<string>(getHashPath);

  useEffect(() => {
    const onHash = () => setPath(getHashPath());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (path === '/super-admin' || path === '/super') {
    return <SuperAdminPage initialTab="overview" />;
  }
  if (path === '/super/admins') {
    return <SuperAdminPage initialTab="admins" />;
  }
  if (path === '/super/restaurants') {
    return <SuperAdminPage initialTab="restaurants" />;
  }
  if (path === '/admin' || path === '/owner' || path.startsWith('/owner/')) {
    return <OwnerHomePage />;
  }
  if (path.startsWith('/restaurant/')) {
    const parts = path.split('/');
    const restaurantId = decodeURIComponent(parts[2] || '');
    const subTab = parts[3] || 'overview';
    return <RestaurantAdminPage restaurantId={restaurantId} initialTab={subTab} />;
  }
  if (path.startsWith('/table/')) {
    const parts = path.split('/');
    const code = decodeURIComponent(parts[2] || '');
    const tableNum = decodeURIComponent(parts[3] || '');
    return <PublicMenuPage staffCode={code} mode="table" lockedTableNumber={tableNum} />;
  }
  if (path.startsWith('/qr/')) {
    const code = decodeURIComponent(path.split('/')[2] || '');
    return <PublicMenuPage staffCode={code} mode="qr" />;
  }
  if (path.startsWith('/order/')) {
    const code = decodeURIComponent(path.split('/')[2] || '');
    return <PublicMenuPage staffCode={code} mode="online" />;
  }
  if (path.startsWith('/staff/')) {
    const code = decodeURIComponent(path.split('/')[2] || '');
    return <StaffWorkspacePage staffCode={code} />;
  }
  if (path.startsWith('/display/')) {
    const code = decodeURIComponent(path.split('/')[2] || '');
    return <DisplayScreenPage staffCode={code} />;
  }
  if (path.startsWith('/complaint/')) {
    const parts = path.split('/');
    const code = decodeURIComponent(parts[2] || '');
    const tableNum = parts[3] ? decodeURIComponent(parts[3]) : undefined;
    return <ComplaintPage staffCode={code} initialTableNumber={tableNum} />;
  }

  return <PlatformLanding />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
