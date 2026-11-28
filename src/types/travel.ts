export type TransportType = 'bus' | 'car' | 'auto';

export type BusCategory = 'AC' | 'Non-AC' | 'Sleeper' | 'Seater';

export type PaymentMethod = 'Cash' | 'UPI' | 'Demo Payment';

export type BookingStatus = 'Pending' | 'Confirmed' | 'Cancelled' | 'Completed';

export type CarTripType = 'One Way' | 'Round Trip' | 'Local';

export interface SeatAvailability {
  vehicleId: string;
  date: string;
  capacity: number;
  availableSeats: number;
  seatLabels: string[];
  bookedSeats: string[];
}

export interface Vehicle {
  id: string;
  type: TransportType;
  name: string;
  registrationNumber?: string;
  subtitleOrModel: string;
  from: string;
  to: string;
  departureTime: string;
  arrivalTime: string;
  scheduleDays?: string;
  capacity: number;
  availableSeats: number;
  fare: number;
  imageUrl: string;
  amenities: string[];
  driverName?: string;
  driverContact?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  vehicleId: string;
  vehicleType: TransportType;
  vehicleName: string;
  vehicleSubLabel: string;
  vehicleNumber?: string;
  passengerName: string;
  mobileNumber: string;
  from: string;
  to: string;
  journeyDate: string;
  journeyTime: string;
  passengerCount: number;
  seatNumbers: string[];
  tripType?: CarTripType;
  farePerUnit: number;
  totalFare: number;
  paymentMethod: PaymentMethod;
  upiReference?: string;
  status: BookingStatus;
  verificationCode?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface UpiPaymentSettings {
  upiId: string;
  payeeName: string;
  qrImageUrl: string;
  configured: boolean;
  pspProvider?: string;
  upiUri?: string;
  qrMode?: 'auto' | 'custom' | 'none';
  directPayEnabled?: boolean;
  dynamicAmountQrEnabled?: boolean;
  deepLinkEnabled?: boolean;
  updatedAt?: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  contact: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface AdminStats {
  totalBookings: number;
  busBookings: number;
  carBookings: number;
  autoBookings: number;
  todaysBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  totalRevenue: number;
  busCount: number;
  carCount: number;
  autoCount: number;
}

export interface AdminMobileRequestSummary {
  id: string;
  mobileHint: string;
  actionType: 'access' | 'password_change';
  status: 'Pending' | 'Approved' | 'Consumed' | 'Dismissed';
  createdAt: string;
  expiresAt: string;
  approvedAt?: string;
  hasRequestedPassword?: boolean;
}

export interface PopularCorridor {
  id: string;
  from: string;
  to: string;
  distanceKm: number;
  duration: string;
  startingFare: number;
  modes: TransportType[];
  highlight: string;
}
