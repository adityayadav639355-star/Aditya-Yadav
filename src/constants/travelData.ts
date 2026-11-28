import type { CarTripType, PopularCorridor, TransportType } from '../types/travel.ts';

export const IMAGES = {
  hero: '/src/assets/images/hero_safargo_travel_1795438025827.jpg',
  heroVista: '/src/assets/images/hero_india_expressway_1795783547566.jpg',
  rajasthan: '/src/assets/images/dest_rajasthan_heritage_1795783547505.jpg',
  westernGhats: '/src/assets/images/dest_western_ghats_1795783548009.jpg',
  bus: '/src/assets/images/fleet_luxury_bus_1795438025711.jpg',
  car: '/src/assets/images/fleet_touring_car_1795438026002.jpg',
  auto: '/src/assets/images/fleet_city_auto_1795438024921.jpg',
  corridor: '/src/assets/images/corridor_india_scenic_1795438025513.jpg',
} as const;

export const POPULAR_CORRIDORS: PopularCorridor[] = [
  {
    id: 'corridor-mum-pun',
    from: 'Mumbai',
    to: 'Pune',
    distanceKm: 149,
    duration: '3h 15m',
    startingFare: 520,
    modes: ['bus', 'car'],
    highlight: 'Expressway non-stop Volvo coaches & executive Innova cabs every hour.',
  },
  {
    id: 'corridor-del-jai',
    from: 'Delhi',
    to: 'Jaipur',
    distanceKm: 281,
    duration: '4h 45m',
    startingFare: 890,
    modes: ['bus', 'car'],
    highlight: 'Overnight AC sleepers and private chauffeur sedans via NH-48.',
  },
  {
    id: 'corridor-blr-mys',
    from: 'Bengaluru',
    to: 'Mysuru',
    distanceKm: 143,
    duration: '2h 50m',
    startingFare: 430,
    modes: ['bus', 'car'],
    highlight: 'Scenic 10-lane expressway departures with guaranteed window seating.',
  },
  {
    id: 'corridor-jai-udr',
    from: 'Jaipur',
    to: 'Udaipur',
    distanceKm: 393,
    duration: '6h 20m',
    startingFare: 1050,
    modes: ['bus', 'car'],
    highlight: 'Heritage Mewar corridor with sleeper coaches and touring sedans.',
  },
];

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function todayISODate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatReadableDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function transportLabel(type: TransportType): string {
  if (type === 'bus') return 'Bus';
  if (type === 'car') return 'Car';
  return 'Auto Rickshaw';
}

export function defaultImageFor(type: TransportType): string {
  if (type === 'bus') return IMAGES.bus;
  if (type === 'car') return IMAGES.car;
  return IMAGES.auto;
}

export function calculateCarFare(baseFare: number, tripType: CarTripType): number {
  if (tripType === 'Round Trip') {
    return Math.round(baseFare * 1.8);
  }
  if (tripType === 'Local') {
    return Math.max(450, Math.round(baseFare * 0.65));
  }
  return Math.round(baseFare);
}

export function formatTime24to12(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const mins = match[2];
  if (Number.isNaN(h24) || h24 < 0 || h24 > 23) return hhmm;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${period}`;
}

export function detectUpiProvider(upiId: string): string {
  const trimmed = upiId.trim();
  const at = trimmed.lastIndexOf('@');
  if (at < 0) return '';
  const handle = trimmed.slice(at + 1).toLowerCase();
  if (handle === 'okaxis' || handle === 'okicici' || handle === 'okhdfcbank' || handle === 'oksbi') {
    const bankMap: Record<string, string> = {
      okaxis: 'Axis Bank',
      okicici: 'ICICI Bank',
      okhdfcbank: 'HDFC Bank',
      oksbi: 'SBI',
    };
    return `Google Pay · ${bankMap[handle] || 'Partner Bank'}`;
  }
  if (handle === 'ybl' || handle === 'ibl' || handle === 'axl') return 'PhonePe UPI';
  if (handle === 'paytm' || handle === 'ptsbi' || handle === 'pthdfc' || handle === 'ptaxis' || handle === 'ptyes') {
    return 'Paytm Payments';
  }
  if (handle === 'upi') return 'BHIM / NPCI';
  if (handle === 'apl' || handle === 'rapl' || handle === 'yapl') return 'Amazon Pay UPI';
  if (handle === 'sbi') return 'SBI YONO UPI';
  if (handle === 'icici') return 'ICICI iMobile UPI';
  if (handle === 'hdfcbank') return 'HDFC Bank UPI';
  if (handle === 'kotak') return 'Kotak Bank UPI';
  if (handle === 'airtel') return 'Airtel Payments Bank';
  if (handle === 'jio') return 'JioPay UPI';
  return handle ? `UPI (@${handle})` : '';
}

export function derivePayeeNameFromUpi(upiId: string): string {
  const trimmed = upiId.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0) return 'SafarGo Travels';
  const local = trimmed.slice(0, at);
  // Keep default brand name when local part is mostly numeric (mobile/merchant code)
  const alphaOnly = local.replace(/[^a-zA-Z]/g, '');
  if (alphaOnly.length < 3) return 'SafarGo Travels';
  const words = local
    .split(/[._-]+/)
    .map((w) => w.replace(/\d+$/g, '').trim())
    .filter((w) => w.length >= 2);
  if (words.length === 0) return 'SafarGo Travels';
  const formatted = words
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
  return formatted.length >= 2 ? formatted.slice(0, 80) : 'SafarGo Travels';
}
