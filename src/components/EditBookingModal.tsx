import { AlertCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { calculateCarFare, formatINR, transportLabel } from '../constants/travelData.ts';
import type { Booking, BookingStatus, CarTripType, PaymentMethod } from '../types/travel.ts';

interface EditBookingModalProps {
  booking: Booking | null;
  adminToken: string | null;
  maxCapacity?: number;
  onClose: () => void;
  onSaved: (updated: Booking) => void;
}

const STATUS_OPTIONS: BookingStatus[] = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];
const PAYMENT_OPTIONS: PaymentMethod[] = ['UPI', 'Cash', 'Demo Payment'];
const CAR_TRIP_OPTIONS: CarTripType[] = ['One Way', 'Round Trip', 'Local'];

export function EditBookingModal({
  booking,
  adminToken,
  maxCapacity = 12,
  onClose,
  onSaved,
}: EditBookingModalProps) {
  const [passengerName, setPassengerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [journeyDate, setJourneyDate] = useState('');
  const [journeyTime, setJourneyTime] = useState('');
  const [passengerCount, setPassengerCount] = useState(1);
  const [seatInput, setSeatInput] = useState('');
  const [tripType, setTripType] = useState<CarTripType>('One Way');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [status, setStatus] = useState<BookingStatus>('Confirmed');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!booking) return;
    setPassengerName(booking.passengerName);
    setMobileNumber(booking.mobileNumber);
    setFrom(booking.from);
    setTo(booking.to);
    setJourneyDate(booking.journeyDate);
    setJourneyTime(booking.journeyTime);
    setPassengerCount(booking.passengerCount);
    setSeatInput(booking.seatNumbers.join(', '));
    setTripType(booking.tripType || 'One Way');
    setPaymentMethod(booking.paymentMethod);
    setStatus(booking.status);
    setError(null);
  }, [booking]);

  if (!booking) return null;

  const isBus = booking.vehicleType === 'bus';
  const isCar = booking.vehicleType === 'car';
  const paxLimit = isBus ? 12 : Math.min(12, Math.max(1, maxCapacity));

  const previewFare = isBus
    ? booking.farePerUnit * passengerCount
    : isCar
    ? calculateCarFare(booking.farePerUnit, tripType)
    : booking.farePerUnit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setError(null);

    if (passengerName.trim().length < 2) {
      setError('Passenger full name must be at least 2 characters.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(mobileNumber.trim())) {
      setError('Enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    if (from.trim().length < 2 || to.trim().length < 2) {
      setError('Enter valid From and To locations.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
      setError('Please select a valid journey date.');
      return;
    }

    const parsedSeats = seatInput
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (isBus && parsedSeats.length > 0 && parsedSeats.length !== passengerCount) {
      setError(
        `Seat numbers (${parsedSeats.length}) must match passenger count (${passengerCount}), or clear seats to auto-assign.`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          passengerName: passengerName.trim(),
          mobileNumber: mobileNumber.trim(),
          from: from.trim(),
          to: to.trim(),
          journeyDate,
          journeyTime: journeyTime.trim(),
          passengerCount: Number(passengerCount),
          tripType: isCar ? tripType : undefined,
          seatNumbers: isBus && parsedSeats.length > 0 ? parsedSeats : undefined,
          paymentMethod,
          status,
        }),
      });
      const data = (await res.json()) as { booking?: Booking; error?: string };
      if (!res.ok || !data.booking) {
        setError(data.error || 'Could not update booking.');
        return;
      }
      onSaved(data.booking);
    } catch {
      setError('Network error while saving booking changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-booking-title"
    >
      <div className="my-auto flex w-full max-w-xl max-h-[calc(100dvh-1.5rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-[#0F2942] px-4 py-4 sm:px-6 text-white">
          <div className="min-w-0">
            <p className="text-xs font-medium text-orange-400 truncate">
              {transportLabel(booking.vehicleType)} · {booking.vehicleName}
            </p>
            <h2 id="edit-booking-title" className="font-display text-lg font-bold">
              Edit Booking <span className="font-mono-tabular">{booking.id}</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            aria-label="Close edit booking modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-4 p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="eb-name" className="block text-xs font-semibold text-slate-700">
                Passenger Full Name *
              </label>
              <input
                id="eb-name"
                type="text"
                required
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="eb-mobile" className="block text-xs font-semibold text-slate-700">
                Mobile Number *
              </label>
              <input
                id="eb-mobile"
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="10-digit Indian mobile"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="eb-from" className="block text-xs font-semibold text-slate-700">
                From *
              </label>
              <input
                id="eb-from"
                type="text"
                required
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="eb-to" className="block text-xs font-semibold text-slate-700">
                To *
              </label>
              <input
                id="eb-to"
                type="text"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="eb-date" className="block text-xs font-semibold text-slate-700">
                Journey Date *
              </label>
              <input
                id="eb-date"
                type="date"
                required
                value={journeyDate}
                onChange={(e) => setJourneyDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="eb-time" className="block text-xs font-semibold text-slate-700">
                Pickup / Departure *
              </label>
              <input
                id="eb-time"
                type="text"
                required
                value={journeyTime}
                onChange={(e) => setJourneyTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="eb-pax" className="block text-xs font-semibold text-slate-700">
                Passengers (max {paxLimit}) *
              </label>
              <input
                id="eb-pax"
                type="number"
                required
                min={1}
                max={paxLimit}
                value={passengerCount}
                onChange={(e) => setPassengerCount(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="eb-payment" className="block text-xs font-semibold text-slate-700">
                Payment Method *
              </label>
              <select
                id="eb-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {PAYMENT_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="eb-status" className="block text-xs font-semibold text-slate-700">
                Booking Status *
              </label>
              <select
                id="eb-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as BookingStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isCar && (
            <div>
              <label htmlFor="eb-triptype" className="block text-xs font-semibold text-slate-700">
                Car Trip Type
              </label>
              <select
                id="eb-triptype"
                value={tripType}
                onChange={(e) => setTripType(e.target.value as CarTripType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CAR_TRIP_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isBus && (
            <div>
              <label htmlFor="eb-seats" className="block text-xs font-semibold text-slate-700">
                Seat Number(s) (comma-separated, or clear to auto-assign)
              </label>
              <input
                id="eb-seats"
                type="text"
                value={seatInput}
                onChange={(e) => setSeatInput(e.target.value)}
                placeholder="e.g., 1A, 1B"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 uppercase"
              />
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3">
            <span className="text-xs font-semibold text-blue-900">
              Recalculated Fare
            </span>
            <span className="font-mono-tabular text-lg font-extrabold text-blue-700">
              {formatINR(previewFare)}
            </span>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
