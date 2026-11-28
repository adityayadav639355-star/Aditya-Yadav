import { CheckCircle2, Clock, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { Booking } from '../types/travel.ts';
import { DigitalTicketCard } from './DigitalTicketCard.tsx';

interface DigitalTicketModalProps {
  booking: Booking | null;
  isFreshConfirmation?: boolean;
  autoPrint?: boolean;
  onClose: () => void;
  onBackHome?: () => void;
}

export function DigitalTicketModal({
  booking,
  isFreshConfirmation = false,
  autoPrint = false,
  onClose,
  onBackHome,
}: DigitalTicketModalProps) {
  if (!booking) return null;

  const isPending = booking.status === 'Pending';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-[#0A1E36]/70 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-2xl space-y-4 py-2 sm:py-4"
      >
        {isFreshConfirmation && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-5 py-3.5 no-print ${
              isPending
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-3">
              {isPending ? (
                <Clock className="h-5 w-5 shrink-0 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              )}
              <div>
                <p className="font-display text-sm font-bold">
                  {isPending
                    ? `Booking Reserved (Cash Due at Boarding) — ${booking.id}`
                    : `Booking Confirmed — Ticket ${booking.id}`}
                </p>
                <p className="text-xs opacity-90">
                  Your digital ticket has been saved and is also available in My Bookings.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
              aria-label="Close ticket modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

        <DigitalTicketCard
          booking={booking}
          autoPrint={autoPrint}
          titleId="ticket-modal-title"
          onClose={isFreshConfirmation ? undefined : onClose}
          onBackHome={onBackHome}
        />
      </motion.div>
    </div>
  );
}
