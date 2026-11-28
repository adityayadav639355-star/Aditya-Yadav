import { ChevronDown, MapPin, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  INDIA_STATES_AND_DISTRICTS,
  TOTAL_INDIA_DISTRICTS,
  TOTAL_INDIA_STATES,
  type LocationSelection,
} from '../constants/indiaLocations.ts';

interface IndiaLocationPickerProps {
  label: string;
  placeholder: string;
  value: LocationSelection;
  onChange: (next: LocationSelection) => void;
  /** Optional accent color for the pin icon */
  pinAccent?: 'blue' | 'orange';
  /** Compact inline layout (for table filter toolbars) vs labeled field */
  compact?: boolean;
}

export function IndiaLocationPicker({
  label,
  placeholder,
  value,
  onChange,
  pinAccent = 'blue',
  compact = false,
}: IndiaLocationPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [browsingState, setBrowsingState] = useState<string>(value.state || '');
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (value.state) {
      setBrowsingState(value.state);
    }
  }, [value.state]);

  useEffect(() => {
    if (!open) return;
    if (containerRef.current && typeof window !== 'undefined') {
      const rect = containerRef.current.getBoundingClientRect();
      setAlignRight(rect.left + 440 > window.innerWidth - 16 && rect.right > 320);
    }
    const timer = setTimeout(() => searchInputRef.current?.focus(), 20);
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    const matchedStates: Array<{ state: string; type: string; count: number }> = [];
    const matchedDistricts: Array<{ state: string; district: string }> = [];

    for (const entry of INDIA_STATES_AND_DISTRICTS) {
      if (entry.state.toLowerCase().includes(q)) {
        matchedStates.push({
          state: entry.state,
          type: entry.type,
          count: entry.districts.length,
        });
      }
      for (const dist of entry.districts) {
        if (dist.toLowerCase().includes(q)) {
          matchedDistricts.push({ state: entry.state, district: dist });
        }
      }
    }

    return {
      states: matchedStates.slice(0, 12),
      districts: matchedDistricts.slice(0, 60),
    };
  }, [query]);

  const activeStateEntry = useMemo(
    () => INDIA_STATES_AND_DISTRICTS.find((s) => s.state === browsingState) || null,
    [browsingState]
  );

  const hasSelection = Boolean(value.state || value.district);
  const displayValue = value.district
    ? `${value.district}, ${value.state}`
    : value.state
    ? `${value.state} (All Districts)`
    : placeholder;

  const selectAllIndia = () => {
    onChange({ state: '', district: '' });
    setBrowsingState('');
    setQuery('');
    setOpen(false);
  };

  const selectStateOnly = (stateName: string) => {
    onChange({ state: stateName, district: '' });
    setBrowsingState(stateName);
    setQuery('');
    setOpen(false);
  };

  const selectDistrict = (stateName: string, districtName: string) => {
    onChange({ state: stateName, district: districtName });
    setBrowsingState(stateName);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      {!compact && (
        <span className="block text-xs font-semibold text-slate-700 mb-1.5">{label}</span>
      )}

      <div className="relative flex items-center min-w-0">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={label}
          className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-white text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 ${
            compact ? 'py-2 pl-8 pr-8 text-xs font-semibold' : 'py-2.5 pl-9 pr-9 text-sm'
          } ${
            open
              ? 'border-blue-600 ring-2 ring-blue-600/15'
              : 'border-slate-300 hover:border-slate-400'
          } ${hasSelection ? 'text-slate-900 font-medium' : 'text-slate-500'}`}
        >
          <MapPin
            className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
              pinAccent === 'orange' ? 'text-orange-500' : 'text-blue-600'
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate">{displayValue}</span>
          <ChevronDown
            className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {hasSelection && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectAllIndia();
            }}
            aria-label={`Clear ${label}`}
            className="absolute right-8 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={`absolute z-50 mt-2 w-full sm:w-[440px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl ${
            alignRight ? 'right-0' : 'left-0'
          }`}
        >
          {/* Search Header */}
          <div className="border-b border-slate-200 bg-slate-50 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${TOTAL_INDIA_STATES} States & ${TOTAL_INDIA_DISTRICTS} Districts...`}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>All India Coverage: {TOTAL_INDIA_STATES} States/UTs · {TOTAL_INDIA_DISTRICTS} Districts</span>
              <button
                type="button"
                onClick={selectAllIndia}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                All India
              </button>
            </div>
          </div>

          {/* Results or 2-Pane State + District Browser */}
          {searchResults ? (
            <div className="max-h-72 overflow-y-auto p-2 space-y-2">
              {searchResults.states.length === 0 && searchResults.districts.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-slate-500">
                  No Indian state or district matched "{query}".
                </div>
              ) : (
                <>
                  {searchResults.states.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                        States & Union Territories
                      </div>
                      {searchResults.states.map((s) => (
                        <button
                          key={s.state}
                          type="button"
                          onClick={() => selectStateOnly(s.state)}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900">{s.state}</span>
                          <span className="font-mono-tabular text-[11px] text-slate-500">
                            {s.type} · {s.count} districts
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.districts.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                        Districts
                      </div>
                      {searchResults.districts.map((d) => (
                        <button
                          key={`${d.state}-${d.district}`}
                          type="button"
                          onClick={() => selectDistrict(d.state, d.district)}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50 cursor-pointer"
                        >
                          <span className="font-medium text-slate-900">{d.district}</span>
                          <span className="text-[11px] text-slate-500">{d.state}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              {/* Left Column: All 36 States & Union Territories */}
              <div className="max-h-72 overflow-y-auto p-1.5">
                <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                  1. Select State / UT ({TOTAL_INDIA_STATES})
                </div>
                {INDIA_STATES_AND_DISTRICTS.map((entry) => {
                  const active = browsingState === entry.state;
                  return (
                    <button
                      key={entry.code}
                      type="button"
                      onClick={() => setBrowsingState(entry.state)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-700 text-white font-semibold'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{entry.state}</span>
                      <span
                        className={`font-mono-tabular text-[10px] shrink-0 ml-2 ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {entry.districts.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Column: Districts of selected State */}
              <div className="max-h-72 overflow-y-auto p-1.5 bg-slate-50/40">
                {activeStateEntry ? (
                  <>
                    <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                      2. Select District in {activeStateEntry.state}
                    </div>
                    <button
                      type="button"
                      onClick={() => selectStateOnly(activeStateEntry.state)}
                      className={`mb-1 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold cursor-pointer ${
                        value.state === activeStateEntry.state && !value.district
                          ? 'border-orange-500 bg-orange-50 text-orange-800'
                          : 'border-slate-200 bg-white text-blue-700 hover:bg-blue-50'
                      }`}
                    >
                      <span>All Districts in {activeStateEntry.state}</span>
                      <span className="font-mono-tabular text-[10px]">
                        {activeStateEntry.districts.length}
                      </span>
                    </button>

                    {activeStateEntry.districts.map((dist) => {
                      const isDistSelected =
                        value.state === activeStateEntry.state && value.district === dist;
                      return (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => selectDistrict(activeStateEntry.state, dist)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer transition-colors ${
                            isDistSelected
                              ? 'bg-orange-600 text-white font-semibold'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <span className="truncate">{dist}</span>
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <div className="flex h-full min-h-[160px] flex-col items-center justify-center p-4 text-center text-xs text-slate-500">
                    <p className="font-semibold text-slate-700">Choose a State or Union Territory</p>
                    <p className="mt-1">
                      Or use the search box above to jump directly to any Indian district.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
