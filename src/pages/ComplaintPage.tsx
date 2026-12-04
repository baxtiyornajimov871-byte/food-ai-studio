import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MessageSquareWarning, Star } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { getRestaurantByStaffCode, submitPublicComplaint } from '../lib/foodService';
import {
  COMPLAINT_CATEGORY_LABELS,
  type ComplaintCategory,
  type Restaurant,
} from '../types/food';

interface ComplaintPageProps {
  staffCode: string;
  initialTableNumber?: string;
}

export function ComplaintPage({ staffCode, initialTableNumber }: ComplaintPageProps) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [category, setCategory] = useState<ComplaintCategory>('taom_sifati');
  const [rating, setRating] = useState<number>(4);
  const [tableNumber, setTableNumber] = useState(initialTableNumber || '');
  const [orderNumber, setOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    getRestaurantByStaffCode(staffCode)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setLoadError('Restoran topilmadi yoki vaqtincha yopiq.');
          setRestaurant(null);
        } else {
          setRestaurant(res);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Sahifa yuklanmadi.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [staffCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurant || submitting) return;
    setFormError(null);

    if (message.trim().length < 3) {
      setFormError('Iltimos, fikr yoki shikoyatingizni yozing (kamida 3 ta belgi).');
      return;
    }

    setSubmitting(true);
    try {
      await submitPublicComplaint({
        restaurantId: restaurant.id,
        staffCode: restaurant.staffCode,
        tableNumber: tableNumber.trim() || undefined,
        orderNumber: orderNumber.trim() || undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.replace(/\D/g, '') || undefined,
        category,
        rating,
        message: message.trim(),
      });
      setSubmitted(true);
      setMessage('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Yuborishda xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F1E9] flex items-center justify-center p-6 text-sm text-[#5B685E]">
        Yuklanmoqda...
      </div>
    );
  }

  if (loadError || !restaurant) {
    return (
      <div className="min-h-screen bg-[#F5F1E9] text-[#26352B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-8 text-center">
          <AlertCircle className="w-10 h-10 text-[#9A3A32] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Sahifa topilmadi</h1>
          <p className="text-sm text-[#5B685E] mb-6">{loadError || 'Restoran topilmadi.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <BackButton theme="cream" fallbackHref="#/" />
            <a
              href="#/"
              className="inline-flex px-4 py-1.5 rounded-xl bg-[#254432] text-white text-xs font-semibold whitespace-nowrap"
            >
              Bosh sahifaga qaytish
            </a>
          </div>
        </div>
      </div>
    );
  }

  const menuHref = initialTableNumber
    ? `#/table/${encodeURIComponent(restaurant.staffCode)}/${encodeURIComponent(initialTableNumber)}`
    : `#/order/${encodeURIComponent(restaurant.staffCode)}`;

  return (
    <div className="min-h-screen bg-[#F5F1E9] text-[#26352B]">
      <header className="max-w-3xl mx-auto px-4 sm:px-6 py-4 border-b border-[#E3DDD1] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton theme="cream" fallbackHref={menuHref} />
          <a
            href={menuHref}
            className="font-display text-lg font-extrabold text-[#254432] whitespace-nowrap truncate"
          >
            FOOD · {restaurant.name}
          </a>
        </div>
        <nav className="flex items-center gap-5 text-sm font-medium text-[#526055]">
          <a href={menuHref} className="hover:text-[#254432] whitespace-nowrap">
            Menyu
          </a>
          <a
            href={`#/display/${encodeURIComponent(restaurant.staffCode)}`}
            className="hover:text-[#254432] whitespace-nowrap"
          >
            Jonli ekran
          </a>
        </nav>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {submitted ? (
          <div className="bg-[#FFFEFA] border border-[#C9DEC6] rounded-2xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EDF4EB] text-[#254432] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#26352B]">
              Murojaatingiz qabul qilindi
            </h1>
            <p className="text-sm text-[#5B685E] max-w-md mx-auto leading-relaxed">
              Fikringiz va shikoyatingiz restoran boshqaruvi paneliga yuborildi. Xizmat sifatini
              yaxshilashda yordam berganingiz uchun rahmat.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                href={menuHref}
                className="px-5 py-2.5 rounded-xl bg-[#254432] text-white text-sm font-bold whitespace-nowrap"
              >
                Menyuga qaytish
              </a>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-5 py-2.5 rounded-xl border border-[#D8D1C4] text-sm font-semibold text-[#26352B] whitespace-nowrap"
              >
                Yana murojaat yuborish
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-[#FFFEFA] border border-[#E7E0D5] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2 pb-4 border-b border-[#EAE4D9]">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A3A32]">
                <MessageSquareWarning className="w-4 h-4" />
                Mijozlar murojaati va sifat nazorati
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#26352B]">
                Shikoyat yoki taklif qoldiring
              </h1>
              <p className="text-sm text-[#5B685E] leading-relaxed">
                Taom sifati, kutish vaqti yoki xizmat bo‘yicha fikringiz bevosita{' '}
                <strong className="text-[#26352B]">{restaurant.name}</strong> rahbariyatiga yetkaziladi.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[#4E5C50] mb-2">
                  Umumiy baho (1 dan 5 gacha)
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setRating(num)}
                      className={`h-11 px-3.5 rounded-xl border inline-flex items-center gap-1.5 text-sm font-bold transition-colors ${
                        rating >= num
                          ? 'border-[#BD7655] bg-[#FDF5F0] text-[#9A4E2C]'
                          : 'border-[#E1DBD0] bg-[#FFFEFA] text-[#7B867C]'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${rating >= num ? 'fill-[#BD7655] text-[#BD7655]' : ''}`}
                      />
                      <span className="font-mono-num">{num}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4E5C50] mb-2">
                  Murojaat yo‘nalishi
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(COMPLAINT_CATEGORY_LABELS) as ComplaintCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold text-left transition-colors ${
                        category === cat
                          ? 'border-[#254432] bg-[#EDF4EB] text-[#254432]'
                          : 'border-[#E1DBD0] bg-[#FFFEFA] text-[#4E5C50] hover:bg-[#F8F6F0]'
                      }`}
                    >
                      {COMPLAINT_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                    Stol raqami <span className="font-normal text-[#7B867C]">(ixtiyoriy)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="Masalan: 4"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm font-mono-num focus:outline-none focus:border-[#BD7655]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                    Buyurtma raqami <span className="font-normal text-[#7B867C]">(ixtiyoriy)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    placeholder="Masalan: #104"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm font-mono-num focus:outline-none focus:border-[#BD7655]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                    Ismingiz <span className="font-normal text-[#7B867C]">(ixtiyoriy)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ismingiz"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm focus:outline-none focus:border-[#BD7655]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                    Telefon raqamingiz <span className="font-normal text-[#7B867C]">(javob uchun)</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={12}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="998901234567"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm font-mono-num focus:outline-none focus:border-[#BD7655]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4E5C50] mb-1.5">
                  Shikoyat yoki taklif matni *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Vaziyatni qisqacha tushuntiring — bu bizga xizmatni yaxshilashga yordam beradi."
                  className="w-full p-3.5 rounded-xl bg-[#FFFEFA] border border-[#D8D1C4] text-sm focus:outline-none focus:border-[#BD7655]"
                />
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-[#FDF0EE] border border-[#E8C5C0] text-[#9A3A32] text-xs font-medium">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:bg-[#B0B9B0] transition-colors"
              >
                {submitting ? 'Yuborilmoqda...' : 'Murojaatni yuborish'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
