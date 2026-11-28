import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatReadableDate, transportLabel } from '../constants/travelData.ts';
import type { Booking } from '../types/travel.ts';

export function buildTicketQrPayload(booking: Booking): string {
  const ref = booking.verificationCode || booking.id;
  return `SAFARGO|${booking.id}|${booking.vehicleType.toUpperCase()}|${booking.journeyDate}|${ref}`;
}

export function formatBookingTimestamp(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fitPdfText(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (!clean || doc.getTextWidth(clean) <= maxWidth) return clean;
  let clipped = clean;
  while (clipped.length > 1 && doc.getTextWidth(`${clipped}...`) > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trimEnd()}...`;
}

export async function downloadTicketPdf(booking: Booking): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Header Band (Royal Blue)
  doc.setFillColor(15, 41, 66); // #0F2942
  doc.rect(0, 0, pageWidth, 40, 'F');

  // Saffron Orange Accent Strip
  doc.setFillColor(234, 88, 12); // #EA580C
  doc.rect(0, 40, pageWidth, 2.5, 'F');

  // Company Title & Heading
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('SafarGo Travels', margin, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('OFFICIAL E-TICKET & BOARDING PASS', margin, 25);
  doc.setFontSize(8.5);
  doc.text(`Issued: ${formatBookingTimestamp(booking.createdAt)}`, margin, 32);

  // Highlighted Booking ID Box on Header Right
  doc.setFillColor(29, 78, 216); // #1D4ED8
  doc.roundedRect(pageWidth - margin - 58, 8, 58, 24, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(219, 234, 254);
  doc.text('BOOKING ID', pageWidth - margin - 4, 15, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(booking.id, pageWidth - margin - 4, 22, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  if (booking.status === 'Confirmed') {
    doc.setTextColor(134, 239, 172);
  } else if (booking.status === 'Pending') {
    doc.setTextColor(253, 224, 71);
  } else if (booking.status === 'Completed') {
    doc.setTextColor(191, 219, 254);
  } else {
    doc.setTextColor(252, 165, 165);
  }
  doc.text(`STATUS: ${booking.status.toUpperCase()}`, pageWidth - margin - 4, 28.5, { align: 'right' });

  // Route Summary Box
  let y = 52;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 32, 3, 3, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('FROM', margin + 8, y + 9);
  doc.text('TO', pageWidth - margin - 8, y + 9, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const routeSideWidth = (contentWidth - 28) / 2;
  doc.text(fitPdfText(doc, booking.from, routeSideWidth), margin + 8, y + 18);
  doc.text(fitPdfText(doc, booking.to, routeSideWidth), pageWidth - margin - 8, y + 18, {
    align: 'right',
  });

  doc.setTextColor(29, 78, 216);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  const scheduleSummary = `${formatReadableDate(booking.journeyDate)}  |  Departure / Pickup: ${booking.journeyTime}`;
  doc.text(fitPdfText(doc, scheduleSummary, contentWidth - 12), pageWidth / 2, y + 26.5, {
    align: 'center',
  });

  // Passenger & Journey Details Grid
  y += 42;
  const rows: Array<[string, string]> = [
    ['Passenger Full Name', booking.passengerName],
    ['Passenger Mobile Number', `+91 ${booking.mobileNumber}`],
    ['Vehicle Category', transportLabel(booking.vehicleType)],
    ['Vehicle Name', `${booking.vehicleName} (${booking.vehicleSubLabel})`],
  ];

  if (booking.vehicleNumber) {
    rows.push(['Vehicle Number', booking.vehicleNumber]);
  }
  if (booking.vehicleType === 'car' && booking.tripType) {
    rows.push(['Trip Type', booking.tripType]);
  }
  rows.push(['Number of Passengers', String(booking.passengerCount)]);
  if (booking.vehicleType === 'bus') {
    rows.push([
      'Allocated Seat(s)',
      booking.seatNumbers.length > 0 ? booking.seatNumbers.join(', ') : 'Assigned at Boarding',
    ]);
  }
  rows.push(['Payment Method', booking.paymentMethod]);
  rows.push(['Total Fare', `Rs. ${booking.totalFare.toLocaleString('en-IN')}`]);
  rows.push(['Booking Date', formatBookingTimestamp(booking.createdAt)]);
  rows.push(['Booking Status', booking.status]);

  doc.setFontSize(10);
  const rowHeight = 9.5;
  const maxValueWidth = contentWidth * 0.56;
  for (let i = 0; i < rows.length; i++) {
    const [label, value] = rows[i];
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 6, contentWidth, rowHeight, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, margin + 4, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(fitPdfText(doc, value, maxValueWidth), pageWidth - margin - 4, y, {
      align: 'right',
    });

    y += rowHeight;
  }

  // QR Verification Box (non-PII verification reference only)
  y += 6;
  const qrPayload = buildTicketQrPayload(booking);
  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      color: { dark: '#0F2942', light: '#FFFFFF' },
    });
  } catch {
    qrDataUrl = null;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 34, 3, 3, 'FD');

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', margin + 4, y + 3, 28, 28);
  }

  const textX = margin + 38;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 41, 66);
  doc.text('TICKET VERIFICATION QR', textX, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Reference: ${booking.verificationCode || booking.id}`, textX, y + 16.5);
  doc.text(
    'Scan to verify Booking ID, transport mode, and travel date.',
    textX,
    y + 22
  );
  doc.text(
    'Privacy note: No personal mobile number is stored in this QR code.',
    textX,
    y + 27.5
  );

  // Footer
  y += 44;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Please carry a valid government photo ID matching the passenger name above during boarding.',
    margin,
    y
  );
  doc.text('24x7 Support: +91 1800-209-4242  |  support@safargotravels.in', margin, y + 5.5);

  doc.save(`SafarGo-Ticket-${booking.id}.pdf`);
}
