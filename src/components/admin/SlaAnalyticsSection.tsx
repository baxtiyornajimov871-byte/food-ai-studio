import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Gauge, TrendingUp } from 'lucide-react';
import {
  computeSlaInfo,
  SLA_STATUS_LABELS,
  toTimestampMillis,
  type Order,
  type SlaStatus,
} from '../../types/food';

const SLA_COLORS: Record<SlaStatus, string> = {
  on_time: '#16A34A',
  late_5: '#D97706',
  late_5_plus: '#DC2626',
};

interface SlaAnalyticsSectionProps {
  title: string;
  orders: Order[];
}

interface OrderSpeedPoint {
  orderNumber: string;
  customerName: string;
  actualMin: number;
  targetMin: number;
  overdueMin: number;
  slaStatus: SlaStatus;
}

interface HourlyPoint {
  hourLabel: string;
  on_time: number;
  late_5: number;
  late_5_plus: number;
}

export function SlaAnalyticsSection({ title, orders }: SlaAnalyticsSectionProps) {
  const [chartMode, setChartMode] = useState<'orders' | 'hourly'>('orders');

  const metrics = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled');
    const now = Date.now();

    let onTime = 0;
    let late5 = 0;
    let late5Plus = 0;
    let totalActualMin = 0;
    let totalTargetMin = 0;
    let totalOverdueMin = 0;
    let delayedCount = 0;

    const evaluatedOrders: Array<OrderSpeedPoint & { ts: number }> = [];
    const hourlyMap = new Map<number, { on_time: number; late_5: number; late_5_plus: number }>();

    valid.forEach((o) => {
      const start = o.prepStartedAt || toTimestampMillis(o.createdAt) || now;
      const targetMin = Math.max(1, Number(o.prepMinutes) || 10);
      const info = computeSlaInfo({
        startedAtMs: start,
        prepMinutes: targetMin,
        completedAtMs: o.readyAtMs,
        nowMs: now,
      });

      const resolvedStatus: SlaStatus = o.slaStatus || info.status;
      if (resolvedStatus === 'late_5_plus') late5Plus += 1;
      else if (resolvedStatus === 'late_5') late5 += 1;
      else onTime += 1;

      const actualMin = Math.round((info.elapsedMs / 60_000) * 10) / 10;
      const overdueMin = Math.max(0, Math.round((info.overdueMs / 60_000) * 10) / 10);

      totalActualMin += actualMin;
      totalTargetMin += targetMin;
      if (resolvedStatus !== 'on_time') {
        delayedCount += 1;
        totalOverdueMin += Math.max(0.1, overdueMin);
      }

      evaluatedOrders.push({
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        actualMin: Math.min(actualMin, Math.max(targetMin * 2.5, 45)),
        targetMin,
        overdueMin,
        slaStatus: resolvedStatus,
        ts: start,
      });

      const hour = new Date(start).getHours();
      const bucket = hourlyMap.get(hour) || { on_time: 0, late_5: 0, late_5_plus: 0 };
      bucket[resolvedStatus] += 1;
      hourlyMap.set(hour, bucket);
    });

    const total = onTime + late5 + late5Plus;
    const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

    const onTimePct = pct(onTime);
    const late5Pct = pct(late5);
    const late5PlusPct = pct(late5Plus);
    const delayedPct = total > 0 ? Math.round(((late5 + late5Plus) / total) * 100) : 0;

    // Weighted SLA efficiency: on_time=100%, late_5=60%, late_5_plus=15%
    const efficiencyScore =
      total > 0 ? Math.round((onTime * 100 + late5 * 60 + late5Plus * 15) / total) : 0;

    const avgPrepMin = total > 0 ? Math.round((totalActualMin / total) * 10) / 10 : 0;
    const avgTargetMin = total > 0 ? Math.round((totalTargetMin / total) * 10) / 10 : 0;
    const avgOverdueMin =
      delayedCount > 0 ? Math.round((totalOverdueMin / delayedCount) * 10) / 10 : 0;

    const pieData = [
      { key: 'on_time' as SlaStatus, name: 'Vaqtida', value: onTime, pct: onTimePct },
      { key: 'late_5' as SlaStatus, name: '≤5 daq kechikdi', value: late5, pct: late5Pct },
      { key: 'late_5_plus' as SlaStatus, name: '5+ daq kechikdi', value: late5Plus, pct: late5PlusPct },
    ];

    const recentSpeedData = evaluatedOrders
      .sort((a, b) => a.ts - b.ts)
      .slice(-12);

    const hourlyData: HourlyPoint[] = Array.from(hourlyMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([h, counts]) => ({
        hourLabel: `${String(h).padStart(2, '0')}:00`,
        ...counts,
      }));

    return {
      total,
      onTime,
      late5,
      late5Plus,
      onTimePct,
      late5Pct,
      late5PlusPct,
      delayedCount,
      delayedPct,
      efficiencyScore,
      avgPrepMin,
      avgTargetMin,
      avgOverdueMin,
      pieData,
      recentSpeedData,
      hourlyData,
    };
  }, [orders]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Buyurtmalarning tayyorlash tezligi, kechikish foizlari va umumiy samaradorlik tahlili
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 font-mono-num">
          <span>
            Jami buyurtmalar: <strong className="text-slate-900">{metrics.total} ta</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>
            O‘rtacha tezlik:{' '}
            <strong className="text-slate-900">
              {metrics.avgPrepMin} / {metrics.avgTargetMin} daq
            </strong>
          </span>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-[#254432]" />
              Umumiy samaradorlik
            </p>
            <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
              Kechikish ulushi: {metrics.delayedPct}%
            </p>
          </div>
          <span
            className={`font-mono-num text-2xl font-extrabold ${
              metrics.efficiencyScore >= 80
                ? 'text-emerald-700'
                : metrics.efficiencyScore >= 55
                  ? 'text-amber-700'
                  : metrics.total === 0
                    ? 'text-slate-400'
                    : 'text-red-700'
            }`}
          >
            {metrics.efficiencyScore}%
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-emerald-900">Vaqtida bajarildi</p>
            <p className="text-[11px] text-emerald-700 font-mono-num mt-0.5">
              {metrics.onTime} ta buyurtma
            </p>
          </div>
          <span className="font-mono-num text-2xl font-extrabold text-emerald-700">
            {metrics.onTimePct}%
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-amber-900">5 daqiqagacha kechikdi</p>
            <p className="text-[11px] text-amber-800 font-mono-num mt-0.5">
              {metrics.late5} ta buyurtma
            </p>
          </div>
          <span className="font-mono-num text-2xl font-extrabold text-amber-800">
            {metrics.late5Pct}%
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-red-900">5+ daqiqa kechikdi</p>
            <p className="text-[11px] text-red-700 font-mono-num mt-0.5">
              {metrics.late5Plus} ta · o‘rt. +{metrics.avgOverdueMin} daq
            </p>
          </div>
          <span className="font-mono-num text-2xl font-extrabold text-red-700">
            {metrics.late5PlusPct}%
          </span>
        </div>
      </div>

      {/* Charts Grid */}
      {metrics.total === 0 ? (
        <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 text-center space-y-1.5">
          <Clock className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Grafiklar uchun buyurtmalar hali mavjud emas
          </p>
          <p className="text-xs text-slate-500">
            Buyurtmalar tushib tayyorlanishi bilan bu yerda real vaqtda tezlik va kechikish
            grafiklari shakllanadi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch pt-1">
          {/* Left Chart: Donut Share */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-slate-800">
                Ijro intizomi va kechikish ulushi
              </h4>
              <span className="text-[11px] font-mono-num text-slate-500">
                {metrics.total} ta jami
              </span>
            </div>

            <div className="relative h-[220px] w-full">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={metrics.pieData.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={86}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {metrics.pieData
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.key} fill={SLA_COLORS[entry.key]} />
                      ))}
                  </Pie>
                  <Tooltip content={<PieSlaTooltip />} />
                </PieChart>
              </ResponsiveContainer>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-mono-num text-2xl font-extrabold text-slate-900">
                  {metrics.efficiencyScore}%
                </span>
                <span className="text-[11px] font-medium text-slate-500">Samaradorlik</span>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
              {metrics.pieData.map((row) => (
                <div key={row.key} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: SLA_COLORS[row.key] }}
                    />
                    {row.name}
                  </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {row.value} ta ({row.pct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Chart: Per-order Speed vs Target OR Hourly Distribution */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#254432]" />
                  {chartMode === 'orders'
                    ? 'Oxirgi buyurtmalar ijro tezligi (daqiqa)'
                    : 'Soatlik buyurtmalar kechikish taqsimoti'}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {chartMode === 'orders'
                    ? 'Kulrang — belgilangan me’yor, rangli ustun — haqiqiy tayyorlash vaqti'
                    : 'Kun soatlari kesimida vaqtida va kechikkan buyurtmalar soni'}
                </p>
              </div>

              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => setChartMode('orders')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    chartMode === 'orders'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Buyurtmalar
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('hourly')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    chartMode === 'hourly'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Soatlik
                </button>
              </div>
            </div>

            <div className="h-[250px] w-full">
              {chartMode === 'orders' ? (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart
                    data={metrics.recentSpeedData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="orderNumber"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      unit=" d"
                    />
                    <Tooltip content={<OrderSpeedTooltip />} />
                    <Bar
                      dataKey="targetMin"
                      name="Me’yor (daq)"
                      fill="#CBD5E1"
                      radius={[4, 4, 0, 0]}
                      barSize={14}
                    />
                    <Bar
                      dataKey="actualMin"
                      name="Amaldagi (daq)"
                      radius={[4, 4, 0, 0]}
                      barSize={16}
                    >
                      {metrics.recentSpeedData.map((entry, idx) => (
                        <Cell
                          key={`${entry.orderNumber}-${idx}`}
                          fill={SLA_COLORS[entry.slaStatus]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart
                    data={metrics.hourlyData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="hourLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<HourlyTooltip />} />
                    <Bar
                      dataKey="on_time"
                      stackId="sla"
                      fill={SLA_COLORS.on_time}
                      radius={[0, 0, 0, 0]}
                      barSize={22}
                    />
                    <Bar
                      dataKey="late_5"
                      stackId="sla"
                      fill={SLA_COLORS.late_5}
                      radius={[0, 0, 0, 0]}
                      barSize={22}
                    />
                    <Bar
                      dataKey="late_5_plus"
                      stackId="sla"
                      fill={SLA_COLORS.late_5_plus}
                      radius={[4, 4, 0, 0]}
                      barSize={22}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              <span>
                Samaradorlik formulasi: Vaqtida (100%) · ≤5 daq kechikish (60%) · 5+ daq (15%)
              </span>
              <span className="font-mono-num">
                Kechikkanlar: {metrics.delayedCount} / {metrics.total}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function PieSlaTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: { name: string; value: number; pct: number } }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs">
      <p className="font-bold text-slate-900">{item.name}</p>
      <p className="font-mono-num text-slate-600 mt-0.5">
        {item.value} ta buyurtma ({item.pct}%)
      </p>
    </div>
  );
}

function OrderSpeedTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: OrderSpeedPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs space-y-1">
      <p className="font-bold text-slate-900 font-mono-num">
        {item.orderNumber} · {item.customerName}
      </p>
      <p className="font-mono-num text-slate-600">
        Me’yor: <strong>{item.targetMin} daq</strong> · Amaldagi:{' '}
        <strong>{item.actualMin} daq</strong>
      </p>
      <p
        className="font-semibold"
        style={{ color: SLA_COLORS[item.slaStatus] }}
      >
        {SLA_STATUS_LABELS[item.slaStatus]}
        {item.overdueMin > 0 ? ` (+${item.overdueMin} daq)` : ''}
      </p>
    </div>
  );
}

function HourlyTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey: string; value: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const getVal = (k: string) => payload.find((p) => p.dataKey === k)?.value || 0;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs space-y-1">
      <p className="font-bold text-slate-900 font-mono-num">Soat {label}</p>
      <p className="font-mono-num text-emerald-700">Vaqtida: {getVal('on_time')} ta</p>
      <p className="font-mono-num text-amber-700">≤5 daq kechikdi: {getVal('late_5')} ta</p>
      <p className="font-mono-num text-red-700">5+ daq kechikdi: {getVal('late_5_plus')} ta</p>
    </div>
  );
}
