import { useMemo, useState } from 'react';
import { formatINR } from '../constants/travelData.ts';
import type { Booking, TransportType } from '../types/travel.ts';

interface AdminChartsProps {
  bookings: Booking[];
}

const MODE_META: {
  type: TransportType;
  label: string;
  barColor: string;
  dotColor: string;
}[] = [
  { type: 'bus', label: 'Bus', barColor: '#1D4ED8', dotColor: 'bg-blue-700' },
  { type: 'car', label: 'Car', barColor: '#0F2942', dotColor: 'bg-[#0F2942]' },
  { type: 'auto', label: 'Auto Rickshaw', barColor: '#EA580C', dotColor: 'bg-orange-600' },
];

function shortDateLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function AdminCharts({ bookings }: AdminChartsProps) {
  const [trendMetric, setTrendMetric] = useState<'revenue' | 'bookings'>('revenue');

  const modeSummary = useMemo(() => {
    const map: Record<TransportType, { count: number; revenue: number }> = {
      bus: { count: 0, revenue: 0 },
      car: { count: 0, revenue: 0 },
      auto: { count: 0, revenue: 0 },
    };

    for (const b of bookings) {
      map[b.vehicleType].count += 1;
      if (b.status === 'Confirmed' || b.status === 'Completed') {
        map[b.vehicleType].revenue += b.totalFare;
      }
    }

    const maxRevenue = Math.max(1, ...Object.values(map).map((m) => m.revenue));
    const maxCount = Math.max(1, ...Object.values(map).map((m) => m.count));
    const totalCount = Math.max(1, bookings.length);

    return { map, maxRevenue, maxCount, totalCount };
  }, [bookings]);

  const statusBreakdown = useMemo(() => {
    const counts = { Confirmed: 0, Pending: 0, Completed: 0, Cancelled: 0 };
    for (const b of bookings) {
      counts[b.status] += 1;
    }
    const total = Math.max(1, bookings.length);
    return [
      { label: 'Confirmed', count: counts.Confirmed, pct: Math.round((counts.Confirmed / total) * 100), color: 'bg-emerald-600' },
      { label: 'Pending', count: counts.Pending, pct: Math.round((counts.Pending / total) * 100), color: 'bg-amber-500' },
      { label: 'Completed', count: counts.Completed, pct: Math.round((counts.Completed / total) * 100), color: 'bg-blue-700' },
      { label: 'Cancelled', count: counts.Cancelled, pct: Math.round((counts.Cancelled / total) * 100), color: 'bg-red-500' },
    ];
  }, [bookings]);

  const dailySeries = useMemo(() => {
    // Build a 7-day timeline anchored on today, plus include any upcoming journey dates if today window has few points
    const dateTotals = new Map<string, { bookings: number; revenue: number }>();
    for (const b of bookings) {
      const key = b.journeyDate || b.createdAt.slice(0, 10);
      const curr = dateTotals.get(key) ?? { bookings: 0, revenue: 0 };
      curr.bookings += 1;
      if (b.status === 'Confirmed' || b.status === 'Completed') {
        curr.revenue += b.totalFare;
      }
      dateTotals.set(key, curr);
    }

    const today = new Date();
    const windowDates: string[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const d = new Date(today);
      d.setDate(today.getDate() + offset);
      windowDates.push(d.toISOString().slice(0, 10));
    }

    // Merge active booking dates if outside the default 7-day window
    const combinedDates = Array.from(new Set([...windowDates, ...dateTotals.keys()]))
      .sort()
      .slice(-7);

    const points = combinedDates.map((date) => {
      const val = dateTotals.get(date) ?? { bookings: 0, revenue: 0 };
      return {
        date,
        label: shortDateLabel(date),
        bookings: val.bookings,
        revenue: val.revenue,
      };
    });

    const maxBookings = Math.max(1, ...points.map((p) => p.bookings));
    const maxRevenue = Math.max(1, ...points.map((p) => p.revenue));
    return { points, maxBookings, maxRevenue };
  }, [bookings]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Chart 1: Revenue & Bookings by Transport Mode */}
      <section className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Bookings &amp; Revenue by Transport Mode
            </h3>
            <p className="text-xs text-slate-500">
              Live breakdown across Bus, Car, and Auto Rickshaw bookings
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" />
              Revenue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
              Volume
            </span>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {MODE_META.map((mode) => {
            const data = modeSummary.map[mode.type];
            const revPct = Math.round((data.revenue / modeSummary.maxRevenue) * 100);
            const countPct = Math.round((data.count / modeSummary.maxCount) * 100);
            const sharePct = Math.round((data.count / modeSummary.totalCount) * 100);

            return (
              <div key={mode.type} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                    <span className={`h-2.5 w-2.5 rounded-xs ${mode.dotColor}`} />
                    <span>{mode.label}</span>
                    <span className="font-mono-tabular text-[11px] font-normal text-slate-500">
                      ({data.count} bookings · {bookings.length ? `${sharePct}%` : '0%'})
                    </span>
                  </div>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {formatINR(data.revenue)}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-3 w-full overflow-hidden rounded-md bg-slate-100">
                    <div
                      className="h-full rounded-md transition-all duration-500"
                      style={{
                        width: `${data.revenue > 0 ? Math.max(4, revPct) : 0}%`,
                        backgroundColor: mode.barColor,
                      }}
                    />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-md bg-slate-100">
                    <div
                      className="h-full rounded-md bg-slate-400 transition-all duration-500"
                      style={{
                        width: `${data.count > 0 ? Math.max(4, countPct) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Status Distribution Strip */}
        <div className="mt-6 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Booking Status Distribution</span>
            <span className="font-mono-tabular text-slate-500">{bookings.length} total</span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {statusBreakdown.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span className={`h-2 w-2 rounded-xs ${item.color}`} />
                  {item.label}
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono-tabular text-base font-bold text-slate-900">
                    {item.count}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {bookings.length ? `${item.pct}%` : '0%'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chart 2: Daily Trend SVG Bar Chart */}
      <section className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Schedule Revenue &amp; Booking Activity
            </h3>
            <p className="text-xs text-slate-500">
              7-day journey schedule breakdown
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setTrendMetric('revenue')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                trendMetric === 'revenue'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Revenue (₹)
            </button>
            <button
              type="button"
              onClick={() => setTrendMetric('bookings')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                trendMetric === 'bookings'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bookings
            </button>
          </div>
        </div>

        <div className="mt-5">
          <svg
            viewBox="0 0 560 210"
            className="w-full h-52 overflow-visible"
            role="img"
            aria-label="7-day bookings and revenue bar chart"
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = 170 - step * 135;
              const maxVal =
                trendMetric === 'revenue' ? dailySeries.maxRevenue : dailySeries.maxBookings;
              const labelVal = Math.round(maxVal * step);
              return (
                <g key={step}>
                  <line
                    x1={46}
                    y1={y}
                    x2={550}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={step === 0 ? undefined : '3 3'}
                    strokeWidth={1}
                  />
                  <text
                    x={40}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px]"
                    style={{ fontFamily: 'JetBrains Mono, monospace' }}
                  >
                    {trendMetric === 'revenue'
                      ? labelVal >= 1000
                        ? `₹${(labelVal / 1000).toFixed(1)}k`
                        : `₹${labelVal}`
                      : labelVal}
                  </text>
                </g>
              );
            })}

            {/* Bars */}
            {dailySeries.points.map((pt, i) => {
              const slotWidth = 504 / dailySeries.points.length;
              const barWidth = Math.min(36, slotWidth * 0.52);
              const x = 46 + i * slotWidth + (slotWidth - barWidth) / 2;
              const val = trendMetric === 'revenue' ? pt.revenue : pt.bookings;
              const maxVal =
                trendMetric === 'revenue' ? dailySeries.maxRevenue : dailySeries.maxBookings;
              const rawHeight = (val / maxVal) * 135;
              const height = val > 0 ? Math.max(6, rawHeight) : 2;
              const y = 170 - height;

              return (
                <g key={pt.date}>
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={height}
                    rx={4}
                    fill={
                      val === 0
                        ? '#E2E8F0'
                        : trendMetric === 'revenue'
                        ? '#1D4ED8'
                        : '#EA580C'
                    }
                  >
                    <title>
                      {`${pt.label}: ${pt.bookings} booking(s), ${formatINR(pt.revenue)}`}
                    </title>
                  </rect>

                  {val > 0 && (
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      className="fill-slate-700 text-[10px] font-semibold"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {trendMetric === 'revenue'
                        ? val >= 1000
                          ? `${(val / 1000).toFixed(1)}k`
                          : val
                        : val}
                    </text>
                  )}

                  <text
                    x={x + barWidth / 2}
                    y={192}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px]"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>Confirmed &amp; Completed bookings contribute to revenue</span>
          <span className="font-mono-tabular font-semibold text-blue-700">
            Active dates: {dailySeries.points.filter((p) => p.bookings > 0).length}
          </span>
        </div>
      </section>
    </div>
  );
}
