import { Calendar, Clock, Users } from 'lucide-react';
import { useState } from 'react';
import { formatINR, transportLabel } from '../constants/travelData.ts';
import type { Vehicle } from '../types/travel.ts';
import { TransportIllustration } from './VehicleIllustrations.tsx';

interface VehicleCardProps {
  vehicle: Vehicle;
  onBook: (vehicle: Vehicle) => void;
}

export function VehicleCard({ vehicle, onBook }: VehicleCardProps) {
  const [imgError, setImgError] = useState(false);
  const isBus = vehicle.type === 'bus';
  const isSoldOut = isBus && vehicle.availableSeats <= 0;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-lg">
      {/* 4:3 Vehicle Media */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {!imgError && vehicle.imageUrl ? (
          <>
            <img
              src={vehicle.imageUrl}
              alt={`${vehicle.name} — ${vehicle.subtitleOrModel}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0F2942]/45 to-transparent"
              aria-hidden="true"
            />
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0F2942] via-blue-900 to-sky-900 p-6 text-white">
            <TransportIllustration type={vehicle.type} className="w-32 h-20" />
            <span className="font-display text-sm font-semibold text-center text-sky-100">
              {vehicle.name}
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          {/* Clean unboxed metadata kicker */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
            <span className="font-semibold text-blue-700">{transportLabel(vehicle.type)}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{vehicle.subtitleOrModel}</span>
            {vehicle.registrationNumber && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-slate-600">{vehicle.registrationNumber}</span>
              </>
            )}
          </div>

          <h3 className="mt-1.5 font-display text-lg font-bold tracking-tight text-[#0F2942] group-hover:text-blue-700 transition-colors">
            {vehicle.name}
          </h3>

          {/* Route Line with animated directional connector */}
          <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <span className="truncate">{vehicle.from}</span>
            <div className="flex flex-1 items-center gap-1 min-w-[36px]" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600 shrink-0" />
              <svg className="h-2 w-full" preserveAspectRatio="none" viewBox="0 0 60 6">
                <line
                  x1="0"
                  y1="3"
                  x2="60"
                  y2="3"
                  stroke="#94A3B8"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  className="group-hover:stroke-orange-500 animate-route-dash transition-colors"
                />
              </svg>
              <span className="h-1.5 w-1.5 rounded-full bg-orange-600 shrink-0" />
            </div>
            <span className="truncate text-right">{vehicle.to}</span>
          </div>

          {/* Schedule & Capacity */}
          <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              <span className="font-mono-tabular truncate">
                {vehicle.departureTime}
                {isBus ? ` – ${vehicle.arrivalTime}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <Users className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              <span
                className={`font-mono-tabular ${
                  isSoldOut ? 'font-semibold text-red-600' : 'font-medium text-slate-700'
                }`}
              >
                {isBus
                  ? `${vehicle.availableSeats} / ${vehicle.capacity} seats`
                  : `Up to ${vehicle.capacity} pax`}
              </span>
            </div>
          </div>

          {/* Operating days / date for Bus, or est. duration for Car/Auto */}
          {isBus && vehicle.scheduleDays ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                Operates: <strong className="font-medium text-slate-700">{vehicle.scheduleDays}</strong>
              </span>
            </p>
          ) : !isBus ? (
            <p className="mt-1.5 text-xs text-slate-500">
              Est. duration:{' '}
              <span className="font-medium text-slate-700">{vehicle.arrivalTime}</span>
            </p>
          ) : null}

          {/* Amenities as clean typographic list */}
          {vehicle.amenities.length > 0 && (
            <p className="mt-2.5 truncate text-xs text-slate-500">
              {vehicle.amenities.join(' · ')}
            </p>
          )}
        </div>

        {/* Footer CTA + Fare */}
        <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              {isBus
                ? 'Ticket price / seat'
                : vehicle.type === 'auto'
                ? 'Estimated fare'
                : 'Trip fare'}
            </div>
            <div className="font-mono-tabular text-xl font-extrabold text-[#0F2942]">
              {formatINR(vehicle.fare)}
            </div>
          </div>

          <button
            type="button"
            disabled={isSoldOut}
            onClick={() => onBook(vehicle)}
            className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${
              isSoldOut
                ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                : 'cursor-pointer bg-orange-600 text-white shadow-xs hover:bg-orange-700 active:scale-[0.98]'
            }`}
          >
            {isSoldOut ? 'Sold Out' : 'Book Now'}
          </button>
        </div>
      </div>
    </article>
  );
}
