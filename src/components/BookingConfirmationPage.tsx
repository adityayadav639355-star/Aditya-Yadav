import { ArrowLeft, Clock, Ticket } from 'lucide-react';
import { motion } from 'motion/react';
import { formatINR, formatReadableDate, transportLabel } from '../constants/travelData.ts';
import type { Booking } from '../types/travel.ts';
import { DigitalTicketCard } from './DigitalTicketCard.tsx';
import type { ActivePage } from './Navbar.tsx';

interface BookingConfirmationPageProps {
  booking: Booking | null;
  onNavigate: (page: ActivePage) => void;
}

export function BookingConfirmationPage({ booking, onNavigate }: BookingConfirmationPageProps) {
  if (!booking) {
    return (
      <div className="min-h-[70vh] bg-slate-50 py-16">
        <div className="mx-auto max-w-xl px-4 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-300" />
          <h1 className="mt-3 font-display text-2xl font-bold text-slate-900">
            No recent booking selected
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Select a bus, car, or auto rickshaw to make a reservation, or open My Bookings to view
            existing tickets.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              Back to Home
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              My Bookings
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isPending = booking.status === 'Pending';

  return (
    <div className="min-h-[80vh] bg-slate-50 py-10">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Animated Success Confirmation Header */}
        <motion.section
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className={`rounded-2xl border p-6 shadow-sm no-print ${
            isPending
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-white text-slate-900'
          }`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              {isPending ? (
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"
                >
                  <Clock className="h-6 w-6" />
                </motion.div>
              ) : (
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                  <motion.div
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                    className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200"
                  >
                    <svg viewBox="0 0 36 36" className="h-8 w-8" aria-hidden="true">
                      <motion.circle
                        cx="18"
                        cy="18"
                        r="14"
                        fill="none"
                        stroke="#059669"
                        strokeWidth="2.4"
                        initial={{ pathLength: 0, opacity: 0.4 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.45, ease: 'easeOut' }}
                      />
                      <motion.path
                        d="M11.5 18.5L16 23L24.5 14"
                        fill="none"
                        stroke="#059669"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.35, delay: 0.2, ease: 'easeOut' }}
                      />
                    </svg>
                  </motion.div>
                </div>
              )}

              <div>
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${
                    isPending ? 'text-amber-800' : 'text-emerald-700'
                  }`}
                >
                  {isPending ? 'Booking Saved · Cash Payment Pending' : 'Booking Confirmed'}
                </p>
                <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-[#0F2942]">
                  {isPending
                    ? 'Your trip is reserved — pay cash at boarding'
                    : 'Your SafarGo e-ticket is ready'}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  {transportLabel(booking.vehicleType)} booking for{' '}
                  <strong className="text-slate-900">{booking.passengerName}</strong> ({booking.from} →{' '}
                  {booking.to} on{' '}
                  <span className="font-mono-tabular">
                    {formatReadableDate(booking.journeyDate)} · {booking.journeyTime}
                  </span>
                  ) has been saved to your account.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 px-4 py-3 text-left sm:text-right border border-slate-200 shrink-0">
              <div className="text-[11px] font-medium text-slate-500">Booking ID</div>
              <div className="font-mono-tabular text-lg font-extrabold text-[#0F2942]">
                {booking.id}
              </div>
              <div className="font-mono-tabular text-xs font-bold text-orange-600">
                {formatINR(booking.totalFare)}
              </div>
            </div>
          </div>
        </motion.section>

        {/* Animated Embedded Printable Digital Ticket */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        >
          <DigitalTicketCard
            booking={booking}
            titleId="confirmation-ticket-id"
            onBackHome={() => onNavigate('home')}
          />
        </motion.div>

        {/* Next Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 no-print">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            <Ticket className="h-4 w-4" />
            Go to My Bookings
          </button>
        </div>
      </div>
    </div>
  );
}
