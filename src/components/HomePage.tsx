import {
  ArrowLeftRight,
  ArrowRight,
  BusFront,
  Car,
  CheckCircle2,
  Navigation,
  Search,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  formatLocationSelection,
  matchesLocationFilter,
  type LocationSelection,
} from '../constants/indiaLocations.ts';
import {
  IMAGES,
  POPULAR_CORRIDORS,
  formatINR,
  formatTime24to12,
  todayISODate,
  transportLabel,
} from '../constants/travelData.ts';
import type { TransportType, Vehicle } from '../types/travel.ts';
import { IndiaLocationPicker } from './IndiaLocationPicker.tsx';
import type { ActivePage } from './Navbar.tsx';
import { VehicleCard } from './VehicleCard.tsx';
import {
  AutoIllustration,
  BusIllustration,
  CarIllustration,
  LoadingRoadSkeleton,
} from './VehicleIllustrations.tsx';

interface HomePageProps {
  vehicles: Vehicle[];
  loading: boolean;
  onBookVehicle: (vehicle: Vehicle, preferredDate?: string, preferredTime?: string) => void;
  onNavigate: (page: ActivePage) => void;
}

const CORRIDOR_LOCATION_MAP: Record<string, LocationSelection> = {
  Mumbai: { state: 'Maharashtra', district: 'Mumbai City' },
  Pune: { state: 'Maharashtra', district: 'Pune' },
  Delhi: { state: 'Delhi', district: 'New Delhi' },
  Jaipur: { state: 'Rajasthan', district: 'Jaipur' },
  Bengaluru: { state: 'Karnataka', district: 'Bengaluru Urban' },
  Mysuru: { state: 'Karnataka', district: 'Mysuru' },
  Udaipur: { state: 'Rajasthan', district: 'Udaipur' },
};

const CORRIDOR_IMAGES: Record<string, string> = {
  'corridor-mum-pun': IMAGES.westernGhats,
  'corridor-del-jai': IMAGES.hero,
  'corridor-blr-mys': IMAGES.corridor,
  'corridor-jai-udr': IMAGES.rajasthan,
};

const EMPTY_LOC: LocationSelection = { state: '', district: '' };

export function HomePage({ vehicles, loading, onBookVehicle, onNavigate }: HomePageProps) {
  const [fromLoc, setFromLoc] = useState<LocationSelection>(EMPTY_LOC);
  const [toLoc, setToLoc] = useState<LocationSelection>(EMPTY_LOC);
  const [swapRotation, setSwapRotation] = useState(0);
  const [journeyDate, setJourneyDate] = useState(todayISODate());
  const [pickupTime, setPickupTime] = useState('09:00');
  const [selectedMode, setSelectedMode] = useState<'all' | TransportType>('all');
  const [hasSearched, setHasSearched] = useState(false);

  const [appliedSearch, setAppliedSearch] = useState<{
    from: LocationSelection;
    to: LocationSelection;
    mode: 'all' | TransportType;
    date: string;
    time: string;
  }>({
    from: EMPTY_LOC,
    to: EMPTY_LOC,
    mode: 'all',
    date: todayISODate(),
    time: '09:00 AM',
  });

  const [fleetFilter, setFleetFilter] = useState<'all' | TransportType>('all');

  const searchResults = useMemo(() => {
    if (!hasSearched) return [];
    return vehicles.filter((v) => {
      if (appliedSearch.mode !== 'all' && v.type !== appliedSearch.mode) return false;
      if (!matchesLocationFilter(v.from, appliedSearch.from)) return false;
      if (!matchesLocationFilter(v.to, appliedSearch.to)) return false;
      return true;
    });
  }, [vehicles, hasSearched, appliedSearch]);

  const featuredVehicles = useMemo(() => {
    const list = fleetFilter === 'all' ? vehicles : vehicles.filter((v) => v.type === fleetFilter);
    return list.slice(0, 6);
  }, [vehicles, fleetFilter]);

  const modeSummary = useMemo(() => {
    const calc = (type: TransportType) => {
      const subset = vehicles.filter((v) => v.type === type);
      const minFare = subset.length > 0 ? Math.min(...subset.map((v) => v.fare)) : null;
      return { count: subset.length, minFare };
    };
    return {
      bus: calc('bus'),
      car: calc('car'),
      auto: calc('auto'),
    };
  }, [vehicles]);

  const handleSwapLocations = () => {
    setSwapRotation((r) => r + 180);
    setFromLoc(toLoc);
    setToLoc(fromLoc);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch({
      from: fromLoc,
      to: toLoc,
      mode: selectedMode,
      date: journeyDate || todayISODate(),
      time: formatTime24to12(pickupTime || '09:00'),
    });
    setHasSearched(true);
    const el = document.getElementById('search-results-section');
    if (el) {
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  };

  const handleSelectCorridor = (from: string, to: string) => {
    const mappedFrom = CORRIDOR_LOCATION_MAP[from] || { state: '', district: from };
    const mappedTo = CORRIDOR_LOCATION_MAP[to] || { state: '', district: to };
    setFromLoc(mappedFrom);
    setToLoc(mappedTo);
    setSelectedMode('all');
    setAppliedSearch({
      from: mappedFrom,
      to: mappedTo,
      mode: 'all',
      date: journeyDate || todayISODate(),
      time: formatTime24to12(pickupTime || '09:00'),
    });
    setHasSearched(true);
    const el = document.getElementById('search-results-section');
    if (el) {
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  };

  const fromDisplay =
    fromLoc.district || fromLoc.state ? formatLocationSelection(fromLoc) : 'Any Origin';
  const toDisplay =
    toLoc.district || toLoc.state ? formatLocationSelection(toLoc) : 'Any Destination';

  return (
    <div className="bg-white">
      {/* 1. Scenic Hero Section with Glassmorphism Booking Search Panel */}
      <section className="relative bg-[#0A1E36]">
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src={IMAGES.heroVista}
            alt="Scenic multi-lane Indian expressway winding through misty Western Ghats hills at golden hour"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0A1E36]/80 via-[#0F2942]/65 to-[#0A1E36]/92" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl"
          >
            <p className="text-sm font-semibold tracking-wide text-orange-400">
              Intercity Bus · Executive Car · City Auto Rickshaw
            </p>
            <h1
              className="mt-3 font-display font-extrabold tracking-tight text-white"
              style={{
                fontSize: 'clamp(2.25rem, 4.2vw, 3.75rem)',
                lineHeight: 1.07,
                textWrap: 'balance',
              }}
            >
              Travel across India with confirmed seats and upfront fares.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-sky-100/90 sm:text-lg">
              Reserve AC sleeper coaches, chauffeur-driven touring cars, and zero-surge city auto
              rickshaws across 700+ Indian districts with instant printable digital tickets.
            </p>
          </motion.div>

          {/* Glassmorphism Booking Search Panel */}
          <motion.form
            id="hero-booking-panel"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSearchSubmit}
            className="mt-9 rounded-2xl border border-white/40 bg-white/90 p-4 shadow-[0_24px_64px_-16px_rgba(10,30,54,0.55)] backdrop-blur-xl sm:p-6"
          >
            {/* Mode Switcher + Animated Route Indicator */}
            <div className="mb-5 flex flex-col gap-3 border-b border-slate-200/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1">
                {(
                  [
                    { id: 'all', label: 'All Modes', Icon: Search },
                    { id: 'bus', label: 'Bus', Icon: BusFront },
                    { id: 'car', label: 'Car', Icon: Car },
                    { id: 'auto', label: 'Auto Rickshaw', Icon: Navigation },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = selectedMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedMode(id)}
                      className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active ? 'text-white' : 'text-slate-700 hover:text-[#0F2942]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hero-mode-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-[#1D4ED8] shadow-xs"
                          aria-hidden="true"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Animated Route Preview Bar */}
              <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-600">
                <span className="max-w-[120px] sm:max-w-[130px] truncate font-semibold text-[#0F2942]">
                  {fromDisplay}
                </span>
                <div className="flex w-16 items-center gap-1 shrink-0" aria-hidden="true">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                  <svg className="h-2 w-full" viewBox="0 0 48 6" preserveAspectRatio="none">
                    <line
                      x1="0"
                      y1="3"
                      x2="48"
                      y2="3"
                      stroke="#0284C7"
                      strokeWidth="1.8"
                      strokeDasharray="4 4"
                      className="animate-route-dash"
                    />
                  </svg>
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
                </div>
                <span className="max-w-[130px] truncate font-semibold text-[#0F2942]">
                  {toDisplay}
                </span>
              </div>
            </div>

            {/* Route, Date, Time & Search Grid */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-3">
                <IndiaLocationPicker
                  label="From Location (All India)"
                  placeholder="Select State or District"
                  value={fromLoc}
                  onChange={setFromLoc}
                  pinAccent="blue"
                />
              </div>

              {/* Animated Swap Button */}
              <div className="hidden lg:flex lg:col-span-1 lg:items-center lg:justify-center lg:pb-0.5">
                <button
                  type="button"
                  onClick={handleSwapLocations}
                  title="Swap origin and destination"
                  aria-label="Swap origin and destination"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-700 shadow-xs hover:border-sky-400 hover:bg-sky-50 cursor-pointer transition-colors"
                >
                  <motion.span
                    animate={{ rotate: swapRotation }}
                    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                    className="inline-flex"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </motion.span>
                </button>
              </div>

              <div className="lg:col-span-3 min-w-0">
                <div className="flex items-center justify-between lg:block min-w-0">
                  <div className="flex-1 min-w-0">
                    <IndiaLocationPicker
                      label="To Location (All India)"
                      placeholder="Select State or District"
                      value={toLoc}
                      onChange={setToLoc}
                      pinAccent="orange"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    aria-label="Swap origin and destination"
                    className="ml-2 mt-5 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-700 lg:hidden cursor-pointer shrink-0"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="search-date" className="block text-xs font-semibold text-slate-700">
                  Journey Date
                </label>
                <input
                  id="search-date"
                  type="date"
                  min={todayISODate()}
                  value={journeyDate}
                  onChange={(e) => setJourneyDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="lg:col-span-1">
                <label htmlFor="search-time" className="block text-xs font-semibold text-slate-700">
                  Pickup
                </label>
                <input
                  id="search-time"
                  type="time"
                  value={pickupTime}
                  onChange={(e) => setPickupTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-700 active:scale-[0.98] cursor-pointer min-h-[42px] transition-all whitespace-nowrap"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Search Trips
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      </section>

      {/* Search Results Section (appears when user submits a search) */}
      {hasSearched && (
        <motion.section
          id="search-results-section"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="border-b border-slate-200 bg-slate-50 py-12"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-blue-700">Search Results</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2942]">
                  {appliedSearch.from.state || appliedSearch.from.district
                    ? formatLocationSelection(appliedSearch.from)
                    : 'Any Origin'}{' '}
                  →{' '}
                  {appliedSearch.to.state || appliedSearch.to.district
                    ? formatLocationSelection(appliedSearch.to)
                    : 'Any Destination'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Showing {searchResults.length}{' '}
                  {appliedSearch.mode === 'all'
                    ? 'vehicles'
                    : `${transportLabel(appliedSearch.mode).toLowerCase()} options`}{' '}
                  for{' '}
                  <span className="font-mono-tabular">
                    {appliedSearch.date} · {appliedSearch.time}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setHasSearched(false);
                  setFromLoc(EMPTY_LOC);
                  setToLoc(EMPTY_LOC);
                  setSelectedMode('all');
                }}
                className="self-start rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Clear Search
              </button>
            </div>

            {searchResults.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center">
                <p className="font-display text-lg font-semibold text-slate-900">
                  No direct routes matched your search filter
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  Try clearing one location field or browse all active Buses, Cars, and Auto Rickshaws below.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('bus')}
                    className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Browse All Buses
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('car')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Browse All Cars
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('auto')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Browse City Autos
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {searchResults.map((v) => (
                  <VehicleCard
                    key={v.id}
                    vehicle={v}
                    onBook={(veh) => onBookVehicle(veh, appliedSearch.date, appliedSearch.time)}
                  />
                ))}
              </div>
            )}
          </div>
        </motion.section>
      )}

      {/* 2. Fleet Mode Showcase with Bus, Car & Auto Illustrations */}
      <section className="mx-auto max-w-7xl px-4 pt-14 pb-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-blue-700">Three Ways to Travel</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2942] sm:text-3xl">
              Choose the ride that fits your journey
            </h2>
          </div>
          <p className="text-sm text-slate-600">
            Dedicated fleet networks with transparent pricing and instant ticket PDFs.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('bus')}
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-sky-50/70 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <span className="text-xs font-semibold text-blue-700">
                {modeSummary.bus.count} active buses
              </span>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2942]">
                Intercity Buses
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                AC sleepers, Volvo coaches &amp; interactive coach seat selection.
              </p>
              <div className="mt-3 flex items-center gap-2 text-xs font-bold text-orange-600">
                <span>
                  {modeSummary.bus.minFare
                    ? `From ${formatINR(modeSummary.bus.minFare)}`
                    : 'Explore Buses'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
            <BusIllustration className="w-24 h-16 sm:w-28 sm:h-18 shrink-0 transition-transform duration-200 group-hover:scale-105" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('car')}
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-blue-50/60 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <span className="text-xs font-semibold text-blue-700">
                {modeSummary.car.count} executive cars
              </span>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2942]">
                Executive Cars
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                One Way, Round Trip, and Local chauffeur sedans &amp; SUVs.
              </p>
              <div className="mt-3 flex items-center gap-2 text-xs font-bold text-orange-600">
                <span>
                  {modeSummary.car.minFare
                    ? `From ${formatINR(modeSummary.car.minFare)}`
                    : 'Explore Cars'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
            <CarIllustration className="w-24 h-16 sm:w-28 sm:h-18 shrink-0 transition-transform duration-200 group-hover:scale-105" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('auto')}
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-orange-50/50 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <span className="text-xs font-semibold text-orange-600">
                {modeSummary.auto.count} city autos
              </span>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2942]">
                City Auto Rickshaws
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Zero-surge metro, station &amp; neighborhood last-mile rides.
              </p>
              <div className="mt-3 flex items-center gap-2 text-xs font-bold text-orange-600">
                <span>
                  {modeSummary.auto.minFare
                    ? `From ${formatINR(modeSummary.auto.minFare)}`
                    : 'Explore Autos'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
            <AutoIllustration className="w-24 h-16 sm:w-28 sm:h-18 shrink-0 transition-transform duration-200 group-hover:scale-105" />
          </button>
        </div>
      </section>

      {/* 3. Scenic Popular Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-orange-600">Popular Corridors</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2942] sm:text-3xl">
              High-frequency Indian travel routes
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-600">
            Select a scenic route below to inspect live bus departures and private car availability.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POPULAR_CORRIDORS.map((corridor) => {
            const imgSrc = CORRIDOR_IMAGES[corridor.id] || IMAGES.corridor;
            return (
              <button
                key={corridor.id}
                type="button"
                onClick={() => handleSelectCorridor(corridor.from, corridor.to)}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-lg cursor-pointer"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img
                      src={imgSrc}
                      alt={`${corridor.from} to ${corridor.to} scenic route`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#0A1E36]/80 via-[#0A1E36]/20 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-xs text-white">
                      <span className="font-mono-tabular font-semibold">
                        {corridor.distanceKm} km · {corridor.duration}
                      </span>
                    </div>
                  </div>

                  <div className="p-4">
                    <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#0F2942]">
                      <span>{corridor.from}</span>
                      <ArrowRight className="h-4 w-4 text-orange-600 transition-transform group-hover:translate-x-1" />
                      <span>{corridor.to}</span>
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {corridor.highlight}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
                  <div>
                    <span className="text-[11px] text-slate-500">From </span>
                    <span className="font-mono-tabular text-base font-extrabold text-blue-700">
                      {formatINR(corridor.startingFare)}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#0F2942] group-hover:text-orange-600">
                    View Trips →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Available Vehicles */}
      <section
        id="available-fleet-section"
        className="border-t border-slate-200 bg-slate-50 py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-semibold text-blue-700">Live Fleet Inventory</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2942] sm:text-3xl">
                Available vehicles ready to book
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
              {(
                [
                  { id: 'all', label: 'All Fleet' },
                  { id: 'bus', label: 'Buses' },
                  { id: 'car', label: 'Cars' },
                  { id: 'auto', label: 'Auto Rickshaws' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFleetFilter(tab.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    fleetFilter === tab.id
                      ? 'bg-[#0F2942] text-white'
                      : 'text-slate-600 hover:text-[#0F2942]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8">
            {loading ? (
              <LoadingRoadSkeleton count={3} />
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {featuredVehicles.map((v) => (
                  <VehicleCard
                    key={v.id}
                    vehicle={v}
                    onBook={(veh) =>
                      onBookVehicle(veh, journeyDate, formatTime24to12(pickupTime || '09:00'))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. Why Choose SafarGo (Balanced 2-column split) */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-xs font-semibold text-orange-600">Why Choose SafarGo</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2942] sm:text-3xl">
                Built for dependable Indian road journeys
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Every booking across our bus, car, and auto rickshaw network follows strict fare
                transparency, verified vehicle onboarding, and instant digital ticketing.
              </p>

              <div className="mt-8 space-y-6 border-t border-slate-200 pt-6">
                <div>
                  <h3 className="font-display text-base font-bold text-[#0F2942]">
                    01. Confirmed Seat &amp; Fixed Fare Guarantees
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Bus tickets automatically lock and display your exact seat number, while car and
                    auto rides quote upfront fixed fares with zero surge surprises.
                  </p>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold text-[#0F2942]">
                    02. Instant Printable &amp; PDF Digital Tickets
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Every confirmed trip generates a unique SafarGo Booking ID with A4 &amp; compact
                    print formatting and downloadable PDF boarding passes.
                  </p>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold text-[#0F2942]">
                    03. Private Passenger Information Protection
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Passenger mobile numbers and booking records are strictly protected and never
                    exposed on public vehicle feeds or QR verification payloads.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('bookings')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                View My Bookings
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Contact Support Desk
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[340px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
              <img
                src={IMAGES.corridor}
                alt="Scenic Indian coastal mountain highway route served by SafarGo Travels"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover lg:h-full"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A1E36]/90 via-[#0A1E36]/45 to-transparent p-6 text-white">
                <p className="font-display text-lg font-bold">
                  Pan-India Intercity &amp; Last-Mile Coverage
                </p>
                <p className="mt-1 text-xs text-sky-100/90">
                  24x7 passenger assistance · Verified drivers &amp; GPS-tracked coaches
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
