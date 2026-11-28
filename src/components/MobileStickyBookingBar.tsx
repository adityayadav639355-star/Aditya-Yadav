import { ArrowRight } from 'lucide-react';
import { formatINR, transportLabel } from '../constants/travelData.ts';
import type { TransportType, Vehicle } from '../types/travel.ts';
import type { ActivePage } from './Navbar.tsx';

interface MobileStickyBookingBarProps {
  activePage: ActivePage;
  vehicles: Vehicle[];
  onQuickBook: (vehicle: Vehicle) => void;
  onFocusSearch: () => void;
}

export function MobileStickyBookingBar({
  activePage,
  vehicles,
  onQuickBook,
  onFocusSearch,
}: MobileStickyBookingBarProps) {
  if (
    activePage !== 'home' &&
    activePage !== 'bus' &&
    activePage !== 'car' &&
    activePage !== 'auto'
  ) {
    return null;
  }

  const modeFilter: TransportType | null =
    activePage === 'bus' || activePage === 'car' || activePage === 'auto'
      ? activePage
      : null;

  const eligibleVehicles = vehicles.filter((v) => {
    if (modeFilter && v.type !== modeFilter) return false;
    if (v.type === 'bus' && v.availableSeats <= 0) return false;
    return v.active;
  });

  const lowestFareVehicle =
    eligibleVehicles.length > 0
      ? [...eligibleVehicles].sort((a, b) => a.fare - b.fare)[0]
      : null;

  const handleAction = () => {
    if (modeFilter && lowestFareVehicle) {
      onQuickBook(lowestFareVehicle);
      return;
    }
    onFocusSearch();
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur-md shadow-[0_-6px_20px_rgba(15,41,66,0.08)] md:hidden no-print">
      <div className="mx-auto flex max-w-md items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-medium text-slate-500">
            {modeFilter ? `${transportLabel(modeFilter)}s from` : 'Bus, Car & Auto from'}
          </div>
          <div className="font-mono-tabular text-sm font-extrabold text-[#0F2942]">
            {lowestFareVehicle ? formatINR(lowestFareVehicle.fare) : '₹140'}
            <span className="ml-1 font-sans text-[11px] font-normal text-slate-500">
              instant ticket
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAction}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <span>{modeFilter ? `Book ${transportLabel(modeFilter)}` : 'Book a Ride'}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
