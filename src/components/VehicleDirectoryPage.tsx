import { ArrowLeftRight, RotateCcw, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  matchesLocationFilter,
  TOTAL_INDIA_DISTRICTS,
  TOTAL_INDIA_STATES,
  type LocationSelection,
} from '../constants/indiaLocations.ts';
import { IMAGES, transportLabel } from '../constants/travelData.ts';
import type { TransportType, Vehicle } from '../types/travel.ts';
import { IndiaLocationPicker } from './IndiaLocationPicker.tsx';
import { VehicleCard } from './VehicleCard.tsx';
import { LoadingRoadSkeleton, TransportIllustration } from './VehicleIllustrations.tsx';

interface VehicleDirectoryPageProps {
  mode: TransportType;
  vehicles: Vehicle[];
  loading: boolean;
  onBookVehicle: (vehicle: Vehicle) => void;
}

const MODE_COPY: Record<
  TransportType,
  { title: string; subtitle: string; heroImg: string; searchHint: string }
> = {
  bus: {
    title: 'Intercity Bus Booking',
    subtitle:
      'Compare AC, Non-AC, Sleeper, and Seater buses across all Indian states and districts.',
    heroImg: IMAGES.bus,
    searchHint: 'Search by bus name, bus number, or route...',
  },
  car: {
    title: 'Executive Car Booking',
    subtitle:
      'Book private chauffeur-driven sedans and SUVs across all Indian states and districts.',
    heroImg: IMAGES.car,
    searchHint: 'Search by car name, model, or route...',
  },
  auto: {
    title: 'City Auto Rickshaw Booking',
    subtitle:
      'Quick, transparent fixed-fare CNG and electric auto rickshaws across Indian cities and districts.',
    heroImg: IMAGES.auto,
    searchHint: 'Search by auto name, auto number, or neighborhood...',
  },
};

const EMPTY_LOC: LocationSelection = { state: '', district: '' };

export function VehicleDirectoryPage({
  mode,
  vehicles,
  loading,
  onBookVehicle,
}: VehicleDirectoryPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [fromLoc, setFromLoc] = useState<LocationSelection>(EMPTY_LOC);
  const [toLoc, setToLoc] = useState<LocationSelection>(EMPTY_LOC);
  const [swapRotation, setSwapRotation] = useState(0);
  const [busTypeFilter, setBusTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'fare-asc' | 'fare-desc' | 'capacity-desc'>('fare-asc');

  const meta = MODE_COPY[mode];

  const modeBaseList = useMemo(
    () => vehicles.filter((v) => v.type === mode),
    [vehicles, mode]
  );

  const modeVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = modeBaseList.filter((v) => {
      if (!matchesLocationFilter(v.from, fromLoc)) return false;
      if (!matchesLocationFilter(v.to, toLoc)) return false;
      if (
        mode === 'bus' &&
        busTypeFilter !== 'all' &&
        !v.subtitleOrModel.toLowerCase().includes(busTypeFilter.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const hay = `${v.name} ${v.registrationNumber ?? ''} ${v.from} ${v.to} ${v.subtitleOrModel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'fare-asc') return a.fare - b.fare;
      if (sortBy === 'fare-desc') return b.fare - a.fare;
      return b.capacity - a.capacity;
    });
  }, [modeBaseList, mode, searchQuery, fromLoc, toLoc, busTypeFilter, sortBy]);

  const hasFilters = Boolean(
    searchQuery ||
      fromLoc.state ||
      fromLoc.district ||
      toLoc.state ||
      toLoc.district ||
      busTypeFilter !== 'all'
  );

  const handleSwap = () => {
    setSwapRotation((r) => r + 180);
    setFromLoc(toLoc);
    setToLoc(fromLoc);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setFromLoc(EMPTY_LOC);
    setToLoc(EMPTY_LOC);
    setBusTypeFilter('all');
  };

  return (
    <div className="bg-slate-50 min-h-[75vh]">
      {/* Header Banner with Mode Illustration */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-[#0A1E36] text-white">
        <img
          src={meta.heroImg}
          alt={meta.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0A1E36]/95 via-[#0F2942]/85 to-blue-900/60"
          aria-hidden="true"
        />
        <div className="relative mx-auto flex max-w-7xl flex-col gap-6 px-4 py-11 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-semibold text-orange-400">
              SafarGo Fleet · {transportLabel(mode)} · {TOTAL_INDIA_STATES} States &amp; UTs ·{' '}
              {TOTAL_INDIA_DISTRICTS} Districts
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {meta.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-sky-100/90 sm:text-base">{meta.subtitle}</p>
          </div>

          <div className="hidden sm:flex items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-5 py-3 backdrop-blur-md shrink-0">
            <TransportIllustration type={mode} className="w-32 h-20" />
          </div>
        </div>
      </section>

      {/* Filter Bar & Grid */}
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-center">
            <div className="relative lg:col-span-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={meta.searchHint}
                aria-label="Search by name, number, or route"
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="lg:col-span-3">
              <IndiaLocationPicker
                compact
                label="From Location (All States & Districts)"
                placeholder="From: All States & Districts"
                value={fromLoc}
                onChange={setFromLoc}
                pinAccent="blue"
              />
            </div>

            <div className="hidden lg:flex lg:col-span-1 lg:justify-center">
              <button
                type="button"
                onClick={handleSwap}
                title="Swap From and To"
                aria-label="Swap From and To locations"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700 hover:border-sky-400 hover:bg-sky-50 cursor-pointer"
              >
                <motion.span
                  animate={{ rotate: swapRotation }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="inline-flex"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </motion.span>
              </button>
            </div>

            <div className="lg:col-span-3">
              <IndiaLocationPicker
                compact
                label="To Location (All States & Districts)"
                placeholder="To: All States & Districts"
                value={toLoc}
                onChange={setToLoc}
                pinAccent="orange"
              />
            </div>

            {mode === 'bus' ? (
              <div className="lg:col-span-1">
                <select
                  value={busTypeFilter}
                  onChange={(e) => setBusTypeFilter(e.target.value)}
                  aria-label="Filter by Bus Type"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="all">Type: All</option>
                  <option value="AC">AC</option>
                  <option value="Non-AC">Non-AC</option>
                  <option value="Sleeper">Sleeper</option>
                  <option value="Seater">Seater</option>
                </select>
              </div>
            ) : null}

            <div className={mode === 'bus' ? 'lg:col-span-1' : 'lg:col-span-2'}>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort vehicles"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                <option value="fare-asc">Lowest Fare</option>
                <option value="fare-desc">Highest Fare</option>
                <option value="capacity-desc">Capacity</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
            <span className="font-mono-tabular font-medium">
              Showing {modeVehicles.length} active {transportLabel(mode).toLowerCase()}(s)
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Filters
              </button>
            )}
          </div>
        </div>

        <div className="mt-8">
          {loading ? (
            <LoadingRoadSkeleton count={3} />
          ) : modeVehicles.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
              <div className="mx-auto w-fit rounded-2xl bg-slate-50 p-4">
                <TransportIllustration type={mode} className="w-28 h-18" />
              </div>
              <h2 className="mt-3 font-display text-lg font-bold text-[#0F2942]">
                No {transportLabel(mode).toLowerCase()} options match those filters
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Clear your state, district, or search filter to see all active departures in our{' '}
                {transportLabel(mode).toLowerCase()} fleet.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                Show All {transportLabel(mode)}s
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {modeVehicles.map((v) => (
                <VehicleCard key={v.id} vehicle={v} onBook={onBookVehicle} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
