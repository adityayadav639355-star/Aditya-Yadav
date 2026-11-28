import {
  AlertCircle,
  Armchair,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INDIA_STATES_AND_DISTRICTS } from '../constants/indiaLocations.ts';
import {
  calculateCarFare,
  formatINR,
  todayISODate,
  transportLabel,
} from '../constants/travelData.ts';
import { TransportIllustration } from './VehicleIllustrations.tsx';
import type {
  Booking,
  CarTripType,
  PaymentMethod,
  SeatAvailability,
  UpiPaymentSettings,
  Vehicle,
} from '../types/travel.ts';

interface BookingModalProps {
  vehicle: Vehicle | null;
  initialDate?: string;
  initialTime?: string;
  upiSettings?: UpiPaymentSettings | null;
  onClose: () => void;
  onSuccess: (booking: Booking) => void;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  desc: string;
  Icon: typeof Wallet;
}> = [
  { id: 'UPI', label: 'UPI', desc: 'Instant GPay / PhonePe / Paytm', Icon: Smartphone },
  { id: 'Cash', label: 'Cash', desc: 'Pay directly at boarding', Icon: Wallet },
  {
    id: 'Demo Payment',
    label: 'Demo Payment',
    desc: 'Instant test card authorization',
    Icon: CreditCard,
  },
];

const CAR_TRIP_OPTIONS: Array<{
  id: CarTripType;
  label: string;
  desc: string;
}> = [
  { id: 'One Way', label: 'One Way', desc: 'Direct point-to-point drop (1× fare)' },
  { id: 'Round Trip', label: 'Round Trip', desc: 'Outstation return journey (1.8× fare)' },
  { id: 'Local', label: 'Local', desc: 'City / local transfer package' },
];

function createSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sfg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BookingModal({
  vehicle,
  initialDate,
  initialTime,
  upiSettings,
  onClose,
  onSuccess,
}: BookingModalProps) {
  const [passengerName, setPassengerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [journeyDate, setJourneyDate] = useState(initialDate || todayISODate());
  const [journeyTime, setJourneyTime] = useState('');
  const [passengerCount, setPassengerCount] = useState(1);
  const [tripType, setTripType] = useState<CarTripType>('One Way');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [upiHandle, setUpiHandle] = useState('');
  const [generatedMerchantQr, setGeneratedMerchantQr] = useState('');
  const [copiedUpiId, setCopiedUpiId] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Bus interactive seat layout state
  const [seatData, setSeatData] = useState<SeatAvailability | null>(null);
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);

  // Prevents accidental double submissions / duplicate bookings
  const [idempotencyKey, setIdempotencyKey] = useState<string>(createSubmissionKey);
  const submitLockRef = useRef(false);

  const allIndianDistricts = useMemo(
    () =>
      Array.from(
        new Set(INDIA_STATES_AND_DISTRICTS.flatMap((s) => s.districts))
      ).sort(),
    []
  );

  useEffect(() => {
    if (!vehicle) return;
    setFrom(vehicle.from);
    setTo(vehicle.to);
    setJourneyDate(initialDate && initialDate >= todayISODate() ? initialDate : todayISODate());
    setJourneyTime(
      vehicle.type === 'bus' ? vehicle.departureTime : initialTime?.trim() || '09:00 AM'
    );
    setPassengerCount(1);
    setTripType('One Way');
    setSelectedSeats([]);
    setSeatData(null);
    setError(null);
    setIdempotencyKey(createSubmissionKey());
    submitLockRef.current = false;
  }, [vehicle, initialDate, initialTime]);

  useEffect(() => {
    if (!vehicle || vehicle.type !== 'bus') return;
    let cancelled = false;
    setLoadingSeats(true);
    setSelectedSeats([]);

    fetch(
      `/api/vehicles/${encodeURIComponent(vehicle.id)}/seats?date=${encodeURIComponent(
        journeyDate
      )}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SeatAvailability | null) => {
        if (!cancelled && data) {
          setSeatData(data);
        }
      })
      .catch(() => {
        // Fallback smoothly to auto-assignment if offline
      })
      .finally(() => {
        if (!cancelled) setLoadingSeats(false);
      });

    return () => {
      cancelled = true;
    };
  }, [vehicle, journeyDate]);

  const isBus = vehicle ? vehicle.type === 'bus' : false;
  const isCar = vehicle ? vehicle.type === 'car' : false;
  const totalFare = !vehicle
    ? 0
    : isBus
    ? vehicle.fare * passengerCount
    : isCar
    ? calculateCarFare(vehicle.fare, tripType)
    : vehicle.fare;

  const merchantUpiId = upiSettings?.upiId?.trim() || '';
  const merchantPayeeName = upiSettings?.payeeName?.trim() || 'SafarGo Travels';
  const merchantQrImage = upiSettings?.qrImageUrl?.trim() || '';
  const hasMerchantUpi = Boolean(merchantUpiId || merchantQrImage);

  const upiIntentUrl = useMemo(() => {
    if (!merchantUpiId || !vehicle) return '';
    const note = `SafarGo ${transportLabel(vehicle.type)} - ${vehicle.name}`.slice(0, 50);
    return `upi://pay?pa=${encodeURIComponent(merchantUpiId)}&pn=${encodeURIComponent(
      merchantPayeeName
    )}&am=${totalFare.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
  }, [merchantUpiId, merchantPayeeName, totalFare, vehicle]);

  useEffect(() => {
    if (!upiIntentUrl || merchantQrImage) {
      setGeneratedMerchantQr('');
      return;
    }
    let active = true;
    QRCode.toDataURL(upiIntentUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0F2942', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setGeneratedMerchantQr(url);
      })
      .catch(() => {
        if (active) setGeneratedMerchantQr('');
      });
    return () => {
      active = false;
    };
  }, [upiIntentUrl, merchantQrImage]);

  if (!vehicle) return null;

  const isSoldOut = isBus && vehicle.availableSeats <= 0;
  const maxPassengers = isBus ? Math.max(1, Math.min(vehicle.availableSeats, 12)) : vehicle.capacity;

  const bookedSet = new Set(seatData?.bookedSeats ?? []);

  const seatRows: Array<Array<string | null>> = [];
  if (isBus && seatData && seatData.seatLabels.length > 0) {
    for (let i = 0; i < seatData.seatLabels.length; i += 4) {
      const chunk = seatData.seatLabels.slice(i, i + 4);
      seatRows.push([chunk[0] ?? null, chunk[1] ?? null, chunk[2] ?? null, chunk[3] ?? null]);
    }
  }

  const toggleSeat = (seat: string) => {
    if (bookedSet.has(seat)) return;
    setError(null);
    setSelectedSeats((prev) => {
      let next: string[];
      if (prev.includes(seat)) {
        next = prev.filter((s) => s !== seat);
      } else {
        if (prev.length >= maxPassengers) {
          setError(`You can select up to ${maxPassengers} seat(s) for this booking.`);
          return prev;
        }
        next = [...prev, seat];
      }
      if (next.length >= 1) {
        setPassengerCount(next.length);
      }
      return next;
    });
  };

  const handlePassengerCountChange = (nextCount: number) => {
    setPassengerCount(nextCount);
    setError(null);
    setSelectedSeats((prev) => (prev.length > nextCount ? prev.slice(0, nextCount) : prev));
  };

  const normalizeMobile = (raw: string): string => {
    let digits = raw.replace(/[\s\-()]/g, '');
    if (digits.startsWith('+91')) digits = digits.slice(3);
    else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
    else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
    return digits;
  };

  function isInvalidUpiOrRef(val: string): boolean {
    const trimmed = val.trim();
    if (!trimmed) return true;
    const isVpa = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(trimmed);
    if (isVpa) return false;
    if (hasMerchantUpi) {
      return !/^[a-zA-Z0-9._-]{6,64}$/.test(trimmed);
    }
    return true;
  }

  const handleCopyMerchantUpi = async () => {
    if (!merchantUpiId) return;
    try {
      await navigator.clipboard.writeText(merchantUpiId);
      setCopiedUpiId(true);
      window.setTimeout(() => setCopiedUpiId(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setError(null);

    if (isSoldOut) {
      setError('This bus currently has no available seats.');
      return;
    }

    const trimmedName = passengerName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter the passenger full name (at least 2 characters).');
      return;
    }

    const cleanedMobile = normalizeMobile(mobileNumber);
    if (!/^[6-9]\d{9}$/.test(cleanedMobile)) {
      setError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }

    if (from.trim().length < 2 || to.trim().length < 2) {
      setError('Pickup and destination locations are required.');
      return;
    }

    if (!journeyDate || journeyDate < todayISODate()) {
      setError('Please select today or a future journey date.');
      return;
    }

    if (!journeyTime.trim()) {
      setError('Please enter a pickup or departure time.');
      return;
    }

    if (passengerCount < 1 || passengerCount > maxPassengers) {
      setError(`Select between 1 and ${maxPassengers} passenger(s).`);
      return;
    }

    if (isBus && selectedSeats.length > 0 && selectedSeats.length !== passengerCount) {
      setError(
        `You selected ${selectedSeats.length} seat(s) for ${passengerCount} passenger(s). Select ${passengerCount} seats or clear seat selection for auto-assignment.`
      );
      return;
    }

    if (paymentMethod === 'UPI' && isInvalidUpiOrRef(upiHandle)) {
      setError(
        hasMerchantUpi
          ? 'Enter your UPI ID (e.g., name@okaxis) or your UPI transaction / UTR reference number after paying.'
          : 'Enter a valid UPI ID (e.g., name@okaxis) or switch to Cash / Demo Payment.'
      );
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: vehicle.id,
          passengerName: trimmedName,
          mobileNumber: cleanedMobile,
          from: from.trim(),
          to: to.trim(),
          journeyDate,
          journeyTime: journeyTime.trim(),
          passengerCount,
          selectedSeats: isBus && selectedSeats.length === passengerCount ? selectedSeats : undefined,
          tripType: isCar ? tripType : undefined,
          paymentMethod,
          upiReference: paymentMethod === 'UPI' ? upiHandle.trim() : undefined,
          idempotencyKey,
        }),
      });
      const data = (await response.json()) as { booking?: Booking; error?: string };
      if (!response.ok || !data.booking) {
        setError(data.error || 'Could not complete your booking. Please verify details.');
        submitLockRef.current = false;
        return;
      }
      onSuccess(data.booking);
    } catch {
      setError('Network error while confirming booking. Please try again.');
      submitLockRef.current = false;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-slate-200 bg-gradient-to-r from-[#0A1E36] via-[#0F2942] to-[#1D4ED8] px-4 py-4 sm:px-6 sm:py-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="hidden sm:flex items-center justify-center rounded-xl border border-white/15 bg-white/10 p-2 shrink-0">
                <TransportIllustration type={vehicle.type} className="w-16 h-11" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-orange-400 truncate">
                  {transportLabel(vehicle.type)} Booking · {vehicle.subtitleOrModel}
                  {vehicle.registrationNumber ? ` · ${vehicle.registrationNumber}` : ''}
                </p>
                <h2 id="booking-modal-title" className="mt-0.5 font-display text-lg sm:text-xl font-bold truncate">
                  {vehicle.name}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
              aria-label="Close booking form"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-3.5 flex items-center gap-3 rounded-xl border border-white/10 bg-white/10 px-3.5 py-2 text-xs text-sky-100">
            <span className="font-semibold text-white truncate">{from || vehicle.from}</span>
            <div className="flex flex-1 items-center gap-1 min-w-[40px]" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              <svg className="h-2 w-full" viewBox="0 0 60 6" preserveAspectRatio="none">
                <line
                  x1="0"
                  y1="3"
                  x2="60"
                  y2="3"
                  stroke="#7DD3FC"
                  strokeWidth="1.6"
                  strokeDasharray="4 4"
                  className="animate-route-dash"
                />
              </svg>
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
            </div>
            <span className="font-semibold text-white truncate">{to || vehicle.to}</span>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-5 p-4 sm:p-6">
          {isSoldOut && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>All seats on this bus are currently booked. Please select another departure.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Passenger Info */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bk-name" className="block text-xs font-semibold text-slate-700">
                Passenger Full Name *
              </label>
              <input
                id="bk-name"
                type="text"
                required
                maxLength={80}
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="bk-mobile" className="block text-xs font-semibold text-slate-700">
                Mobile Number (10-digit India) *
              </label>
              <input
                id="bk-mobile"
                type="tel"
                required
                maxLength={14}
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="e.g., 9876543210"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          {/* Car Trip Type Selector */}
          {isCar && (
            <div>
              <span className="block text-xs font-semibold text-slate-700">Car Trip Type *</span>
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {CAR_TRIP_OPTIONS.map((opt) => {
                  const active = tripType === opt.id;
                  const optionFare = calculateCarFare(vehicle.fare, opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTripType(opt.id)}
                      className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{opt.label}</span>
                        <span className="font-mono-tabular text-xs font-bold text-blue-700">
                          {formatINR(optionFare)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Route */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bk-from" className="block text-xs font-semibold text-slate-700">
                From Location *
              </label>
              <input
                id="bk-from"
                list={isBus ? undefined : 'bk-india-districts'}
                type="text"
                required
                maxLength={80}
                readOnly={isBus}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className={`mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                  isBus ? 'bg-slate-50 text-slate-600' : ''
                }`}
              />
            </div>

            <div>
              <label htmlFor="bk-to" className="block text-xs font-semibold text-slate-700">
                To Location *
              </label>
              <input
                id="bk-to"
                list={isBus ? undefined : 'bk-india-districts'}
                type="text"
                required
                maxLength={80}
                readOnly={isBus}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className={`mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                  isBus ? 'bg-slate-50 text-slate-600' : ''
                }`}
              />
            </div>
            {!isBus && (
              <datalist id="bk-india-districts">
                {allIndianDistricts.map((dist) => (
                  <option key={dist} value={dist} />
                ))}
              </datalist>
            )}
          </div>

          {/* Date, Time, Passengers */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="bk-date" className="block text-xs font-semibold text-slate-700">
                Journey Date *
              </label>
              <input
                id="bk-date"
                type="date"
                required
                min={todayISODate()}
                value={journeyDate}
                onChange={(e) => setJourneyDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="bk-time" className="block text-xs font-semibold text-slate-700">
                {isBus ? 'Departure Time *' : 'Pickup Time *'}
              </label>
              <input
                id="bk-time"
                type="text"
                required
                readOnly={isBus}
                value={journeyTime}
                onChange={(e) => setJourneyTime(e.target.value)}
                placeholder="e.g., 09:00 AM"
                className={`mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                  isBus ? 'bg-slate-50 text-slate-600' : ''
                }`}
              />
            </div>

            <div>
              <label htmlFor="bk-pax" className="block text-xs font-semibold text-slate-700">
                Passengers (Max {maxPassengers}) *
              </label>
              <select
                id="bk-pax"
                value={passengerCount}
                onChange={(e) => handlePassengerCountChange(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {Array.from({ length: maxPassengers }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Passenger' : 'Passengers'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bus Interactive Seat Layout Selection */}
          {isBus && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Armchair className="h-4 w-4 text-blue-700" />
                    Select Coach Seat(s)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedSeats.length > 0
                      ? `Selected: ${selectedSeats.join(', ')} (${selectedSeats.length}/${passengerCount} seats)`
                      : `${vehicle.availableSeats} of ${vehicle.capacity} seats available · Click seats to choose or leave unselected for auto-assignment`}
                  </p>
                </div>

                {selectedSeats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSeats([])}
                    className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Clear Seats
                  </button>
                )}
              </div>

              {/* Seat Legend */}
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white" />
                  Available
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-blue-700 bg-blue-700" />
                  Selected
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-slate-200 bg-slate-200" />
                  Booked
                </span>
              </div>

              {loadingSeats ? (
                <div className="h-28 animate-pulse rounded-lg bg-white border border-slate-200" />
              ) : seatRows.length > 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-3 max-h-52 overflow-y-auto">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Left Window (A / B)</span>
                    <span>Front · Driver</span>
                    <span>Right Window (C / D)</span>
                  </div>
                  <div className="space-y-1.5">
                    {seatRows.map((row, rowIdx) => (
                      <div key={rowIdx} className="grid grid-cols-5 gap-1.5 items-center">
                        {[row[0], row[1]].map((seat, idx) =>
                          seat ? (
                            <SeatButton
                              key={seat}
                              seat={seat}
                              booked={bookedSet.has(seat)}
                              selected={selectedSeats.includes(seat)}
                              onToggle={() => toggleSeat(seat)}
                            />
                          ) : (
                            <span key={`l-${idx}`} />
                          )
                        )}
                        <div className="text-center font-mono-tabular text-[10px] text-slate-300">
                          {rowIdx + 1}
                        </div>
                        {[row[2], row[3]].map((seat, idx) =>
                          seat ? (
                            <SeatButton
                              key={seat}
                              seat={seat}
                              booked={bookedSet.has(seat)}
                              selected={selectedSeats.includes(seat)}
                              onToggle={() => toggleSeat(seat)}
                            />
                          ) : (
                            <span key={`r-${idx}`} />
                          )
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Payment Method */}
          <div>
            <span className="block text-xs font-semibold text-slate-700">Payment Method *</span>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {PAYMENT_OPTIONS.map(({ id, label, desc, Icon }) => {
                const selected = paymentMethod === id;
                const displayDesc =
                  id === 'Cash' && isBus ? 'Instant confirmation · Pay at boarding' : desc;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        selected ? 'text-blue-700' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{displayDesc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'UPI' && (
              <div className="mt-3 space-y-3">
                {hasMerchantUpi && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 sm:p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                      {(merchantQrImage || generatedMerchantQr) && (
                        <div className="flex h-36 w-36 shrink-0 items-center justify-center self-center sm:self-start rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
                          <img
                            src={merchantQrImage || generatedMerchantQr}
                            alt={`UPI QR code for ${merchantPayeeName}`}
                            className="h-full w-full object-contain"
                          />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <span className="inline-flex items-center rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-800">
                            Direct UPI Payment{upiSettings?.pspProvider ? ` · ${upiSettings.pspProvider}` : ''}
                          </span>
                          <div className="mt-1 text-sm font-bold text-slate-900">
                            Pay {formatINR(totalFare)} to {merchantPayeeName}
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Scan the QR code or use the UPI ID below in GPay, PhonePe, Paytm, or
                            BHIM to pay directly into our account.
                          </p>
                        </div>

                        {merchantUpiId && (
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-slate-900 break-all">
                              {merchantUpiId}
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyMerchantUpi}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {copiedUpiId ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy UPI ID
                                </>
                              )}
                            </button>
                            {upiIntentUrl && (
                              <a
                                href={upiIntentUrl}
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Pay in UPI App
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="bk-upi" className="block text-xs font-semibold text-slate-700">
                      {hasMerchantUpi
                        ? 'Your UPI ID or 12-Digit UTR / Transaction Ref *'
                        : 'UPI ID *'}
                    </label>
                    {upiHandle.trim() && !isInvalidUpiOrRef(upiHandle) && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Accepted
                      </span>
                    )}
                  </div>
                  <input
                    id="bk-upi"
                    type="text"
                    value={upiHandle}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (/^upi:\/\/pay/i.test(raw.trim())) {
                        try {
                          const pa = new URL(raw.trim()).searchParams.get('pa')?.trim();
                          if (pa) {
                            setUpiHandle(pa);
                            return;
                          }
                        } catch {
                          // fallback to sanitized string
                        }
                      }
                      setUpiHandle(raw.replace(/\s+/g, ''));
                    }}
                    placeholder={
                      hasMerchantUpi
                        ? 'e.g., 412345678901 or aarav@okicici'
                        : 'e.g., aarav@okicici'
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>
            )}

            {paymentMethod === 'Cash' && isBus && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Cash selected — your bus booking and seat(s) are <strong>Confirmed</strong> immediately. Pay the fare at boarding.
                </span>
              </div>
            )}

            {paymentMethod === 'Cash' && !isBus && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Cash bookings are recorded as <strong>Pending</strong> until settled with the driver at pickup.
                </span>
              </div>
            )}

            {paymentMethod === 'Demo Payment' && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700" />
                <span>Demo payment mode will authorize the fare instantaneously without charging a card.</span>
              </div>
            )}
          </div>

          {/* Summary Bar & Actions */}
          <div className="flex flex-col gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {isBus
                  ? `${formatINR(vehicle.fare)} × ${passengerCount} seat(s)${
                      selectedSeats.length > 0 ? ` (${selectedSeats.join(', ')})` : ''
                    }`
                  : isCar
                  ? `${tripType} Car Fare`
                  : 'Estimated Auto Fare'}
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-slate-900">
                {formatINR(totalFare)}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isSoldOut}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{submitting ? 'Confirming Booking...' : 'Confirm Booking'}</span>
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

function SeatButton({
  seat,
  booked,
  selected,
  onToggle,
}: {
  seat: string;
  booked: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={booked}
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={`Seat ${seat}${booked ? ' booked' : selected ? ' selected' : ' available'}`}
      className={`rounded-md border px-2 py-1.5 font-mono-tabular text-[11px] font-semibold transition-colors ${
        booked
          ? 'cursor-not-allowed border-slate-200 bg-slate-200 text-slate-400 line-through'
          : selected
          ? 'cursor-pointer border-blue-700 bg-blue-700 text-white shadow-xs'
          : 'cursor-pointer border-slate-300 bg-white text-slate-800 hover:border-blue-500 hover:bg-blue-50'
      }`}
    >
      {seat}
    </button>
  );
}
