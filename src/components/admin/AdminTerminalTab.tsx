import React, { useRef, useState } from 'react';
import { Play, Terminal, Trash2 } from 'lucide-react';
import {
  saveCategory,
  saveIngredient,
  saveProduct,
  saveTable,
  stockInIngredient,
} from '../../lib/foodService';
import {
  formatUzs,
  type Ingredient,
  type IngredientUnit,
  type MenuCategory,
  type Product,
  type Restaurant,
  type RestaurantTable,
  type Station,
} from '../../types/food';

interface AdminTerminalTabProps {
  restaurant: Restaurant;
  actorName: string;
  categories: MenuCategory[];
  products: Product[];
  ingredients: Ingredient[];
  tables: RestaurantTable[];
  stations: Station[];
  onNotice: (msg: string) => void;
}

interface LogEntry {
  id: string;
  kind: 'cmd' | 'ok' | 'info' | 'err';
  text: string;
}

const VALID_UNITS: IngredientUnit[] = ['dona', 'g', 'kg', 'ml', 'l', 'porsiya'];

function tokenizeArgs(line: string): string[] {
  const tokens: string[] = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    tokens.push(match[1] ?? match[2] ?? match[3] ?? '');
  }
  return tokens;
}

const HELP_LINES = [
  'Mavjud buyruqlar (bir nechta buyruqni yangi qatordan yozishingiz mumkin):',
  '  turkum qosh "<nomi>" [tartib]                     — Yangi menyu turkumi qo‘shish',
  '  turkumlar                                         — Barcha turkumlarni ko‘rish',
  '  mahsulot qosh "<nomi>" "<turkum>" <narx> [daq]    — Yangi mahsulot qo‘shish',
  '  mahsulot narx "<nomi>" <yangi_narx>               — Mahsulot narxini o‘zgartirish',
  '  mahsulot holat "<nomi>" <mavjud|tugagan>          — Mavjudlik holatini almashtirish',
  '  mahsulotlar                                       — Mahsulotlar ro‘yxati',
  '  masalliq qosh "<nomi>" <birlik> <miqdor> [min]    — Yangi masalliq (dona|g|kg|ml|l|porsiya)',
  '  kirim "<masalliq>" <miqdor> ["izoh"]              — Do‘kondan omborga kirim qilish',
  '  ombor                                             — Ombordagi qoldiqlarni ko‘rish',
  '  retsept "<mahsulot>" "<masalliq>" <miqdor>        — Mahsulotga masalliq biriktirish',
  '  stol qosh <raqam> [o‘rindiq_soni]                 — Yangi stol va QR-kod yaratish',
  '  holat                                             — Restoran statistikasi',
  '  tozala                                            — Terminal oynasini tozalash',
];

const QUICK_TEMPLATES = [
  { label: 'Yordam', cmd: 'yordam' },
  { label: 'Turkum qo‘shish', cmd: 'turkum qosh "Fast-Food"' },
  { label: 'Mahsulot qo‘shish', cmd: 'mahsulot qosh "Hot-dog Double" "Lavashlar" 28000 8' },
  { label: 'Masalliq qo‘shish', cmd: 'masalliq qosh "Lavash xamiri" dona 100 20' },
  { label: 'Omborga kirim', cmd: 'kirim "Lavash xamiri" 100 "Yangi partiya"' },
  { label: 'Retsept biriktirish', cmd: 'retsept "Hot-dog Klassik" "Sosiska" 2' },
];

export function AdminTerminalTab({
  restaurant,
  actorName,
  categories,
  products,
  ingredients,
  tables,
  stations,
  onNotice,
}: AdminTerminalTabProps) {
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 'init_1',
      kind: 'info',
      text: `FOOD Buyruqlar Terminali · ${restaurant.name}. Boshlash uchun "yordam" yozing yoki tezkor tugmadan foydalaning.`,
    },
  ]);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const appendLog = (kind: LogEntry['kind'], text: string) => {
    setLogs((prev) => [
      ...prev,
      { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, kind, text },
    ]);
  };

  const executeSingleCommand = async (rawLine: string): Promise<void> => {
    const line = rawLine.trim();
    if (!line) return;
    appendLog('cmd', `> ${line}`);

    const args = tokenizeArgs(line);
    if (args.length === 0) return;

    const c0 = args[0].toLowerCase();
    const c1 = (args[1] || '').toLowerCase();

    if (c0 === 'tozala' || c0 === 'clear') {
      setLogs([]);
      return;
    }

    if (c0 === 'yordam' || c0 === 'help' || c0 === '?') {
      appendLog('info', HELP_LINES.join('\n'));
      return;
    }

    if (c0 === 'holat' || c0 === 'status') {
      appendLog(
        'info',
        [
          `Restoran: ${restaurant.name} (${restaurant.isOpen ? 'Ochiq' : 'Yopiq'})`,
          `Turkumlar: ${categories.length} | Mahsulotlar: ${products.length} | Masalliqlar: ${ingredients.length}`,
          `Stollar: ${tables.length} | Ish turkumlari: ${stations.length}`,
        ].join('\n'),
      );
      return;
    }

    if (c0 === 'turkumlar') {
      if (categories.length === 0) {
        appendLog('info', 'Turkumlar hozircha bo‘sh.');
        return;
      }
      appendLog(
        'info',
        categories.map((c, i) => `${i + 1}. ${c.name} (tartib: ${c.sortOrder})`).join('\n'),
      );
      return;
    }

    if (c0 === 'mahsulotlar') {
      if (products.length === 0) {
        appendLog('info', 'Mahsulotlar hozircha bo‘sh.');
        return;
      }
      appendLog(
        'info',
        products
          .map((p) => {
            const catName = categories.find((c) => c.id === p.categoryId)?.name || '—';
            return `• ${p.name} [${catName}] — ${formatUzs(p.price)} (${p.prepMinutes} daq, ${
              p.available ? 'Mavjud' : 'Tugagan'
            })`;
          })
          .join('\n'),
      );
      return;
    }

    if (c0 === 'ombor') {
      if (ingredients.length === 0) {
        appendLog('info', 'Ombor hozircha bo‘sh.');
        return;
      }
      appendLog(
        'info',
        ingredients
          .map(
            (i) =>
              `• ${i.name}: ${i.stockQty} ${i.unit} (min: ${i.minStockQty} ${i.unit})${
                i.supplierName ? ` · ${i.supplierName}` : ''
              }`,
          )
          .join('\n'),
      );
      return;
    }

    // --- Mutations ---
    if (c0 === 'turkum' && (c1 === 'qosh' || c1 === "qo'sh" || c1 === 'add')) {
      const name = args[2];
      const sortOrder = Number(args[3]) || categories.length + 1;
      if (!name) {
        appendLog('err', 'Xato: Turkum nomini kiriting. Masalan: turkum qosh "Desertlar"');
        return;
      }
      await saveCategory(restaurant, { name, sortOrder, active: true });
      appendLog('ok', `Turkum qo‘shildi: "${name}"`);
      onNotice(`Turkum qo‘shildi: ${name}`);
      return;
    }

    if (c0 === 'mahsulot' && (c1 === 'qosh' || c1 === "qo'sh" || c1 === 'add')) {
      const name = args[2];
      const catQuery = (args[3] || '').toLowerCase();
      const price = Number(args[4]);
      const prepMinutes = Number(args[5]) || 10;

      if (!name || !catQuery || Number.isNaN(price) || price < 0) {
        appendLog(
          'err',
          'Xato: Format: mahsulot qosh "<nomi>" "<turkum_nomi>" <narx> [tayyorlash_daq]',
        );
        return;
      }

      const cat = categories.find((c) => c.name.toLowerCase().includes(catQuery));
      if (!cat) {
        appendLog(
          'err',
          `Turkum topilmadi ("${args[3]}"). Mavjud turkumlar: ${
            categories.map((c) => c.name).join(', ') || 'yo‘q'
          }`,
        );
        return;
      }

      const defaultStation = stations.find((s) => s.stationType === 'oshxona') || stations[0];
      await saveProduct(restaurant, {
        categoryId: cat.id,
        name,
        price,
        prepMinutes: Math.max(1, prepMinutes),
        stationId: defaultStation?.id,
        available: true,
        active: true,
        popular: false,
        modifiers: [],
      });
      appendLog('ok', `Mahsulot qo‘shildi: "${name}" (${cat.name}, ${formatUzs(price)}, ${prepMinutes} daq)`);
      onNotice(`Mahsulot qo‘shildi: ${name}`);
      return;
    }

    if (c0 === 'mahsulot' && c1 === 'narx') {
      const nameQuery = (args[2] || '').toLowerCase();
      const newPrice = Number(args[3]);
      const prod = products.find((p) => p.name.toLowerCase().includes(nameQuery));
      if (!prod || Number.isNaN(newPrice) || newPrice < 0) {
        appendLog('err', 'Xato: mahsulot narx "<nomi>" <yangi_narx>');
        return;
      }
      await saveProduct(restaurant, { ...prod, price: newPrice });
      appendLog('ok', `"${prod.name}" narxi ${formatUzs(newPrice)} ga yangilandi.`);
      return;
    }

    if (c0 === 'mahsulot' && c1 === 'holat') {
      const nameQuery = (args[2] || '').toLowerCase();
      const stateArg = (args[3] || '').toLowerCase();
      const prod = products.find((p) => p.name.toLowerCase().includes(nameQuery));
      if (!prod || !['mavjud', 'tugagan'].includes(stateArg)) {
        appendLog('err', 'Xato: mahsulot holat "<nomi>" <mavjud|tugagan>');
        return;
      }
      const available = stateArg === 'mavjud';
      await saveProduct(restaurant, {
        ...prod,
        available,
        isManualAvailable: available,
      });
      appendLog('ok', `"${prod.name}" qo‘lda holati: ${available ? 'Mavjud' : 'Tugagan'}`);
      return;
    }

    if (c0 === 'masalliq' && (c1 === 'qosh' || c1 === "qo'sh" || c1 === 'add')) {
      const name = args[2];
      const unitRaw = (args[3] || 'dona').toLowerCase() as IngredientUnit;
      const stockQty = Number(args[4]);
      const minStockQty = Number(args[5]) || 10;
      const supplierName = args[6];
      if (!name || !VALID_UNITS.includes(unitRaw) || Number.isNaN(stockQty)) {
        appendLog(
          'err',
          'Xato: masalliq qosh "<nomi>" <dona|g|kg|ml|l|porsiya> <miqdor> [min_miqdor] ["yetkazuvchi"]',
        );
        return;
      }
      await saveIngredient(restaurant, {
        name,
        unit: unitRaw,
        stockQty,
        minStockQty,
        supplierName,
        actorName,
      });
      appendLog('ok', `Masalliq yaratildi: "${name}" (${stockQty} ${unitRaw})`);
      onNotice(`Masalliq qo‘shildi: ${name}`);
      return;
    }

    if (c0 === 'kirim') {
      const ingQuery = (args[1] || '').toLowerCase();
      const qty = Number(args[2]);
      const note = args[3];
      const ing = ingredients.find((i) => i.name.toLowerCase().includes(ingQuery));
      if (!ing || Number.isNaN(qty) || qty <= 0) {
        appendLog('err', 'Xato: kirim "<masalliq_nomi>" <miqdor> ["izoh"]');
        return;
      }
      await stockInIngredient(restaurant, ing.id, { qty, note, actorName });
      appendLog('ok', `Kirim qilindi: ${ing.name} +${qty} ${ing.unit}`);
      onNotice(`${ing.name}: +${qty} ${ing.unit} kirim`);
      return;
    }

    if (c0 === 'retsept') {
      const prodQuery = (args[1] || '').toLowerCase();
      const ingQuery = (args[2] || '').toLowerCase();
      const qty = Number(args[3]);
      const prod = products.find((p) => p.name.toLowerCase().includes(prodQuery));
      const ing = ingredients.find((i) => i.name.toLowerCase().includes(ingQuery));
      if (!prod || !ing || Number.isNaN(qty) || qty <= 0) {
        appendLog(
          'err',
          'Xato: retsept "<mahsulot_nomi>" "<masalliq_nomi>" <miqdor> (masalan: retsept "Hot-dog" "Sosiska" 2)',
        );
        return;
      }
      const existingRecipe = [...(prod.recipe || [])];
      const idx = existingRecipe.findIndex((r) => r.ingredientId === ing.id);
      if (idx >= 0) {
        existingRecipe[idx] = {
          ingredientId: ing.id,
          ingredientName: ing.name,
          qty,
          unit: ing.unit,
        };
      } else {
        existingRecipe.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          qty,
          unit: ing.unit,
        });
      }
      await saveProduct(restaurant, { ...prod, recipe: existingRecipe });
      appendLog('ok', `Retsept yangilandi: ${prod.name} → ${ing.name} (${qty} ${ing.unit})`);
      return;
    }

    if (c0 === 'stol' && (c1 === 'qosh' || c1 === "qo'sh" || c1 === 'add')) {
      const num = args[2];
      const capacity = Number(args[3]) || 4;
      if (!num || !/^\d{1,4}$/.test(num)) {
        appendLog('err', 'Xato: Stol raqami 1–4 xonali son bo‘lishi kerak. Masalan: stol qosh 7 4');
        return;
      }
      await saveTable(restaurant, {
        number: num,
        name: `${num}-stol`,
        capacity,
        active: true,
      });
      appendLog('ok', `Stol yaratildi: ${num}-stol (${capacity} o‘rin)`);
      return;
    }

    appendLog(
      'err',
      `Noma’lum buyruq: "${line}". Mavjud buyruqlar ro‘yxati uchun "yordam" yozing.`,
    );
  };

  const handleRun = async () => {
    const trimmed = input.trim();
    if (!trimmed || running) return;
    setRunning(true);
    setHistory((prev) => [trimmed, ...prev.slice(0, 39)]);
    setHistoryIdx(-1);
    setInput('');

    const lines = trimmed
      .split(/\n|;/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      for (const l of lines) {
        await executeSingleCommand(l);
      }
    } catch (err) {
      appendLog('err', err instanceof Error ? err.message : 'Buyruqni bajarishda xatolik.');
    } finally {
      setRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleRun();
      return;
    }
    if (e.key === 'ArrowUp' && !input.includes('\n')) {
      if (history.length === 0) return;
      e.preventDefault();
      const nextIdx = Math.min(history.length - 1, historyIdx + 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx] || '');
    } else if (e.key === 'ArrowDown' && !input.includes('\n')) {
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setInput('');
      } else {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx] || '');
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Admin buyruqlar terminali
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Buyruqlar orqali menyu turkumi, mahsulot, masalliq kirimi, retsept va stollarni
              tezkor yarating.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLogs([])}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Oynani tozalash
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => {
                setInput(tpl.cmd);
                inputRef.current?.focus();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Console Window */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden text-slate-100">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-2 font-mono-num">
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            food-admin · {restaurant.staffCode}
          </span>
          <span>Enter — bajarish · Shift+Enter — yangi qator</span>
        </div>

        <div className="p-4 h-80 overflow-y-auto font-mono-num text-xs space-y-2 leading-relaxed">
          {logs.length === 0 ? (
            <p className="text-slate-500">
              Terminal bo‘sh. Buyruq yozing yoki &quot;yordam&quot; buyrug‘ini kiriting.
            </p>
          ) : (
            logs.map((entry) => (
              <pre
                key={entry.id}
                className={`whitespace-pre-wrap break-words ${
                  entry.kind === 'cmd'
                    ? 'text-sky-300 font-semibold'
                    : entry.kind === 'ok'
                      ? 'text-emerald-400'
                      : entry.kind === 'err'
                        ? 'text-red-400'
                        : 'text-slate-300'
                }`}
              >
                {entry.text}
              </pre>
            ))
          )}
        </div>

        <div className="p-3 bg-slate-900 border-t border-slate-800 flex items-end gap-2">
          <span className="font-mono-num text-emerald-400 text-sm pb-2 pl-1 select-none">$</span>
          <textarea
            ref={inputRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder='Masalan: mahsulot qosh "Hot-dog Super" "Lavashlar" 32000 7'
            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
          />
          <button
            type="button"
            disabled={running || !input.trim()}
            onClick={() => void handleRun()}
            className="h-10 px-4 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" /> {running ? 'Bajarilmoqda' : 'Bajarish'}
          </button>
        </div>
      </div>
    </div>
  );
}
