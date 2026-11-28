import { AlertCircle, ArrowRight, CheckCircle2, Search, Ticket } from 'lucide-react';
import { useState } from 'react';
import { formatINR, formatReadableDate, transportLabel } from '../constants/travelData.ts';
import type { Booking } from '../types/travel.ts';
import { getStatusDisplay } from './DigitalTicketCard.tsx';
import type { ActivePage } from './Navbar.tsx';

interface MyBookingsPageProps {
  bookings: Booking[];
  loading: boolean;
  onViewTicket: (booking: Booking) => void;
  onBookingRetrieved: (booking: Booking) => void;
  onBookingCancelled: (booking: Booking) => void;
  onNavigate: (page: ActivePage) => void;
}

export function MyBookingsPage({
  bookings,
  loading,
  onViewTicket,
  onBookingRetrieved,
  onBookingCancelled,
  onNavigate,
}: MyBookingsPageProps) {
  const [lookupId, setLookupId] = useState('');
  const [lookupMobile, setLookupMobile] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupSuccess, setLookupSuccess] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupSuccess(null);

    if (!lookupId.trim() || !lookupMobile.trim()) {
      setLookupError('Enter both your Booking ID (e.g., SFG-123456) and 10-digit mobile number.');
      return;
    }

    setLookingUp(true);
    try {
      const res = await fetch('/api/bookings/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: lookupId.trim().toUpperCase(),
          mobileNumber: lookupMobile.trim(),
        }),
      });
      const data = (await res.json()) as { booking?: Booking; error?: string };
      if (!res.ok || !data.booking) {
        setLookupError(data.error || 'No matching booking found.');
        return;
      }
      onBookingRetrieved(data.booking);
      setLookupSuccess(`Ticket ${data.booking.id} retrieved and added to your session.`);
      setLookupId('');
      setLookupMobile('');
    } catch {
      setLookupError('Unable to look up booking right now. Please try again.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleCancelBooking = async (booking: Booking) => {
    setActionError(null);
    setCancellingId(booking.id);
    try {
      const res = await fetch(`/api/my-bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber: booking.mobileNumber }),
      });
      const data = (await res.json()) as { booking?: Booking; error?: string };
      if (!res.ok || !data.booking) {
        setActionError(data.error || 'Could not cancel booking.');
        return;
      }
      onBookingCancelled(data.booking);
      setConfirmCancelId(null);
    } catch {
      setActionError('Network error while cancelling booking.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="min-h-[75vh] bg-slate-50 py-10">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div>
          <p className="text-xs font-semibold text-blue-700">Passenger Self-Service</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-900">
            My Bookings & Digital Tickets
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your tickets remain accessible across page refreshes. For privacy protection,
            passenger details are visible only to you and authorized administrators.
          </p>
        </div>

        {/* Retrieve Ticket by Booking ID + Mobile Number */}
        <form
          onSubmit={handleLookup}
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6"
        >
          <h2 className="font-display text-base font-bold text-[#0F2942]">
            Retrieve a Ticket Using Booking ID & Mobile Number
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Verify both fields to securely load a ticket booked from another device or browser session.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-5">
              <label htmlFor="lookup-id" className="block text-xs font-semibold text-slate-700">
                Booking ID
              </label>
              <input
                id="lookup-id"
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="e.g., SG-2026-1058"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono-tabular text-sm text-slate-900 uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="lookup-mobile" className="block text-xs font-semibold text-slate-700">
                Registered Mobile Number
              </label>
              <input
                id="lookup-mobile"
                type="tel"
                value={lookupMobile}
                onChange={(e) => setLookupMobile(e.target.value)}
                placeholder="10-digit mobile"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={lookingUp}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer min-h-[40px] transition-colors"
              >
                <Search className="h-4 w-4" />
                {lookingUp ? 'Checking...' : 'Find Ticket'}
              </button>
            </div>
          </div>

          {lookupError && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {lookupError}
            </p>
          )}
          {lookupSuccess && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {lookupSuccess}
            </p>
          )}
        </form>

        {actionError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Bookings List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
              >
                <div className="skeleton-shimmer h-3.5 w-40 rounded-md" />
                <div className="skeleton-shimmer h-5 w-64 rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-80 max-w-full rounded-md" />
              </div>
            ))}
          </div>
        ) : bookings.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs">
            <Ticket className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#0F2942]">
              No bookings in your current session
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Book a bus, car, or auto rickshaw, or use the lookup form above with your Booking ID and mobile number.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('bus')}
                className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 cursor-pointer transition-colors"
              >
                Book a Bus
              </button>
              <button
                type="button"
                onClick={() => onNavigate('car')}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Book a Car
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auto')}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Book an Auto
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((b) => {
              const canCancel = b.status === 'Pending' || b.status === 'Confirmed';
              const isConfirmingCancel = confirmCancelId === b.id;
              const { textClass, Icon, iconClass } = getStatusDisplay(b.status);
              return (
                <article
                  key={b.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-shadow hover:shadow-md sm:p-6"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular font-bold text-slate-900">{b.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700">
                          {transportLabel(b.vehicleType)}
                          {b.vehicleType === 'car' && b.tripType ? ` (${b.tripType})` : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 font-semibold ${textClass}`}>
                          <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
                          {b.status}
                        </span>
                      </div>

                      <h3 className="flex flex-wrap items-center gap-2 font-display text-lg font-bold text-slate-900">
                        <span>{b.from}</span>
                        <ArrowRight className="h-4 w-4 text-orange-600" />
                        <span>{b.to}</span>
                      </h3>

                      <p className="text-sm font-medium text-slate-700">
                        {b.vehicleName} ·{' '}
                        <span className="font-mono-tabular">
                          {formatReadableDate(b.journeyDate)} at {b.journeyTime}
                        </span>
                      </p>

                      <p className="text-xs text-slate-500">
                        Passenger: <strong className="text-slate-800">{b.passengerName}</strong> ·{' '}
                        <span className="font-mono-tabular">+91 {b.mobileNumber}</span>
                        {b.seatNumbers.length > 0 && (
                          <>
                            {' '}
                            · Seats:{' '}
                            <strong className="font-mono-tabular text-blue-700">
                              {b.seatNumbers.join(', ')}
                            </strong>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-col items-start gap-3 sm:items-end">
                      <div className="sm:text-right">
                        <div className="text-xs text-slate-500">{b.paymentMethod}</div>
                        <div className="font-mono-tabular text-xl font-bold text-slate-900">
                          {formatINR(b.totalFare)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewTicket(b)}
                          className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                        >
                          View Digital Ticket
                        </button>

                        {canCancel && !isConfirmingCancel && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(b.id)}
                            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-red-300 hover:text-red-700 cursor-pointer whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        )}
                      </div>

                      {isConfirmingCancel && (
                        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs">
                          <span className="text-red-800 font-medium">Cancel this booking?</span>
                          <button
                            type="button"
                            disabled={cancellingId === b.id}
                            onClick={() => handleCancelBooking(b)}
                            className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700 cursor-pointer"
                          >
                            {cancellingId === b.id ? 'Cancelling...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Keep
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
