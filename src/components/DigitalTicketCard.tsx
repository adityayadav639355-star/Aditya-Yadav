import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Download,
  Printer,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { formatINR, formatReadableDate, transportLabel } from '../constants/travelData.ts';
import type { Booking, BookingStatus } from '../types/travel.ts';
import {
  buildTicketQrPayload,
  downloadTicketPdf,
  formatBookingTimestamp,
} from '../utils/ticketPdf.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface DigitalTicketCardProps {
  booking: Booking;
  autoPrint?: boolean;
  onClose?: () => void;
  onBackHome?: () => void;
  titleId?: string;
}

export function getStatusDisplay(status: BookingStatus) {
  switch (status) {
    case 'Confirmed':
      return {
        textClass: 'text-emerald-700',
        badgeClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
        Icon: CheckCircle2,
        iconClass: 'text-emerald-600',
      };
    case 'Pending':
      return {
        textClass: 'text-amber-700',
        badgeClass: 'bg-amber-50 border-amber-200 text-amber-800',
        Icon: Clock,
        iconClass: 'text-amber-600',
      };
    case 'Completed':
      return {
        textClass: 'text-blue-700',
        badgeClass: 'bg-blue-50 border-blue-200 text-blue-800',
        Icon: BadgeCheck,
        iconClass: 'text-blue-600',
      };
    case 'Cancelled':
      return {
        textClass: 'text-red-700',
        badgeClass: 'bg-red-50 border-red-200 text-red-800',
        Icon: XCircle,
        iconClass: 'text-red-600',
      };
  }
}

export function DigitalTicketCard({
  booking,
  autoPrint = false,
  onClose,
  onBackHome,
  titleId,
}: DigitalTicketCardProps) {
  const { badgeClass, Icon, iconClass } = getStatusDisplay(booking.status);
  const [printSize, setPrintSize] = useState<'a4' | 'compact'>('a4');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrReady, setQrReady] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const printedTicketRef = useRef<string | null>(null);

  const qrPayload = buildTicketQrPayload(booking);

  useEffect(() => {
    let active = true;
    setQrReady(false);
    QRCode.toDataURL(qrPayload, {
      width: 180,
      margin: 1,
      color: { dark: '#0F2942', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl('');
          setQrReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!autoPrint || !qrReady) return;
    const key = `${booking.id}|${booking.status}`;
    if (printedTicketRef.current === key) return;
    printedTicketRef.current = key;
    const timer = window.setTimeout(() => {
      window.print();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoPrint, qrReady, booking.id, booking.status]);

  const handleDownloadPdf = async () => {
    setPdfError(null);
    setDownloading(true);
    try {
      await downloadTicketPdf(booking);
    } catch {
      setPdfError('Could not generate PDF in this browser. Try Print Ticket -> Save as PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      id="printable-ticket"
      data-print-size={printSize}
      className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
    >
      {/* 1. Ticket Top Header (Royal Blue + Orange accent strip) */}
      <div className="border-b-4 border-orange-600 bg-[#0F2942] px-4 py-4 sm:px-6 sm:py-5 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start justify-between gap-4">
            <div>
              <BrandLogo inverted />
              <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-orange-400">
                Official Travel E-Ticket &amp; Boarding Pass
              </p>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white sm:hidden no-print cursor-pointer"
                aria-label="Close ticket"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Highlighted Booking ID Box */}
            <div className="rounded-xl border border-blue-400/35 bg-blue-700/80 px-4 py-2 text-left sm:text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-100">
                Booking ID
              </div>
              <div
                id={titleId}
                className="font-mono-tabular text-lg font-extrabold tracking-tight text-white"
              >
                {booking.id}
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white no-print cursor-pointer"
                aria-label="Close ticket"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Route & Schedule Strip */}
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              From
            </div>
            <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900 break-words">
              {booking.from}
            </div>
          </div>

          <div className="flex items-center gap-2 text-orange-600 shrink-0">
            <span className="hidden h-px w-10 bg-slate-300 sm:inline-block" />
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
              {transportLabel(booking.vehicleType)}
              <ArrowRight className="h-4 w-4" />
            </span>
            <span className="hidden h-px w-10 bg-slate-300 sm:inline-block" />
          </div>

          <div className="min-w-0 sm:text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              To
            </div>
            <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900 break-words">
              {booking.to}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
            <span>
              Journey Date:{' '}
              <strong className="font-mono-tabular text-slate-900">
                {formatReadableDate(booking.journeyDate)}
              </strong>
            </span>
            <span>
              {booking.vehicleType === 'bus' ? 'Departure' : 'Pickup Time'}:{' '}
              <strong className="font-mono-tabular text-blue-700">{booking.journeyTime}</strong>
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-semibold ${badgeClass}`}
          >
            <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
            {booking.status}
          </span>
        </div>
      </div>

      {/* 3. Passenger & Journey Information */}
      <div className="px-4 py-5 sm:px-6 sm:py-6 space-y-6">
        {/* Passenger Section */}
        <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
            Passenger Information
          </h3>
          <div className="mt-2.5 grid grid-cols-1 gap-4 sm:grid-cols-2 ticket-compact-stack">
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Passenger Full Name</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 break-words">
                {booking.passengerName}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Passenger Mobile Number</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
                +91 {booking.mobileNumber}
              </div>
            </div>
          </div>
        </div>

        {/* Journey & Vehicle Details Grid */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Journey &amp; Vehicle Details
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-6 sm:grid-cols-3 ticket-compact-stack">
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Vehicle Category</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 break-words">
                {transportLabel(booking.vehicleType)}
                {booking.vehicleType === 'car' && booking.tripType ? ` (${booking.tripType})` : ''}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-xs text-slate-500">
                {booking.vehicleType === 'bus'
                  ? 'Bus Name'
                  : booking.vehicleType === 'car'
                  ? 'Car Name'
                  : 'Auto Name'}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 break-words">
                {booking.vehicleName}
              </div>
              <div className="text-xs text-slate-500 break-words">{booking.vehicleSubLabel}</div>
            </div>

            {booking.vehicleNumber && (
              <div className="min-w-0">
                <div className="text-xs text-slate-500">Vehicle Number</div>
                <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 break-words">
                  {booking.vehicleNumber}
                </div>
              </div>
            )}

            <div className="min-w-0">
              <div className="text-xs text-slate-500">Number of Passengers</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900">
                {booking.passengerCount}
              </div>
            </div>

            {booking.vehicleType === 'bus' && (
              <div className="min-w-0">
                <div className="text-xs text-slate-500">Seat Number(s)</div>
                <div className="mt-0.5 font-mono-tabular text-sm font-bold text-blue-700 break-words">
                  {booking.seatNumbers.length > 0
                    ? booking.seatNumbers.join(', ')
                    : 'Assigned at Boarding'}
                </div>
              </div>
            )}

            <div className="min-w-0">
              <div className="text-xs text-slate-500">Payment Method</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {booking.paymentMethod}
              </div>
              {booking.upiReference && (
                <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-500 break-all">
                  Ref: {booking.upiReference}
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="text-xs text-slate-500">Booking Date</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900">
                {formatBookingTimestamp(booking.createdAt)}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-xs text-slate-500">Total Fare</div>
              <div className="mt-0.5 font-mono-tabular text-lg font-extrabold text-orange-600">
                {formatINR(booking.totalFare)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Perforated Stub Divider + Non-PII QR Verification Block */}
      <div className="relative border-t-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 sm:px-6 sm:py-5">
        <span
          aria-hidden="true"
          className="absolute -left-3 -top-3 h-6 w-6 rounded-full border border-slate-200 bg-white"
        />
        <span
          aria-hidden="true"
          className="absolute -right-3 -top-3 h-6 w-6 rounded-full border border-slate-200 bg-white"
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Verification QR code for ticket ${booking.id}`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="font-mono-tabular text-[10px] text-slate-400">QR</span>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F2942]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-blue-700" />
                <span>Verified Digital Boarding Reference</span>
              </div>
              <div className="font-mono-tabular text-xs font-semibold text-slate-700 break-all">
                Ref: {booking.verificationCode || booking.id}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Scan QR to verify Booking ID, transport category, and travel date. Carry a valid
                government photo ID during travel.
              </p>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 sm:text-right shrink-0">
            <div className="font-semibold text-slate-700">SafarGo 24x7 Support</div>
            <div className="font-mono-tabular">+91 1800-209-4242</div>
          </div>
        </div>
      </div>

      {pdfError && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 sm:px-6 no-print"
        >
          {pdfError}
        </div>
      )}

      {/* 5. Print Size Selector & Ticket Action Bar (Never Printed) */}
      <div className="flex flex-col gap-3 border-t border-slate-200 bg-white px-4 py-4 sm:px-6 sm:flex-row sm:items-center sm:justify-between no-print">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Print format:</span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setPrintSize('a4')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                printSize === 'a4'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A4 Paper
            </button>
            <button
              type="button"
              onClick={() => setPrintSize('compact')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                printSize === 'compact'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Compact Ticket
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4 text-slate-600" />
            Print Ticket
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {downloading ? 'Preparing PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
