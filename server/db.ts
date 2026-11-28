import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AdminMobileRequestSummary,
  AdminStats,
  Booking,
  BookingStatus,
  CarTripType,
  ContactInquiry,
  PaymentMethod,
  TransportType,
  UpiPaymentSettings,
  Vehicle,
} from '../src/types/travel.ts';

export type { AdminMobileRequestSummary };

export interface AdminCredential {
  salt: string;
  hash: string;
  claimedAt: string;
  envFingerprint?: string;
  recoverySalt?: string;
  recoveryHash?: string;
  recoveryCreatedAt?: string;
  recoveryMobileSalt?: string;
  recoveryMobileHash?: string;
  recoveryMobileHint?: string;
  recoveryMobileEnc?: string;
  recoveryMobileUpdatedAt?: string;
}

interface LegacyDatabaseSchema {
  vehicles?: Vehicle[];
  bookings?: Booking[];
  inquiries?: ContactInquiry[];
  adminCredential?: AdminCredential | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SQLITE_FILE = path.join(DATA_DIR, 'safargo.db');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'safargo-db.json');

const BUS_IMG = '/src/assets/images/fleet_luxury_bus_1795438025711.jpg';
const CAR_IMG = '/src/assets/images/fleet_touring_car_1795438026002.jpg';
const AUTO_IMG = '/src/assets/images/fleet_city_auto_1795438024921.jpg';

export function defaultImageForType(type: TransportType): string {
  if (type === 'bus') return BUS_IMG;
  if (type === 'car') return CAR_IMG;
  return AUTO_IMG;
}

function createInitialSeedVehicles(): Vehicle[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'BUS-101',
      type: 'bus',
      name: 'SafarGo Royal Volvo 9600',
      registrationNumber: 'MH-12-SF-9600',
      subtitleOrModel: 'Sleeper',
      from: 'Mumbai',
      to: 'Pune',
      departureTime: '06:30 AM',
      arrivalTime: '09:45 AM',
      scheduleDays: 'Daily',
      capacity: 36,
      availableSeats: 28,
      fare: 649,
      imageUrl: BUS_IMG,
      amenities: ['AC Cabin', 'Wi-Fi', 'USB Charging', 'Live GPS'],
      driverName: 'Rajesh Kulkarni',
      driverContact: '9820112233',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'BUS-102',
      type: 'bus',
      name: 'Deccan Express Multi-Axle',
      registrationNumber: 'MH-04-DE-4412',
      subtitleOrModel: 'AC',
      from: 'Mumbai',
      to: 'Pune',
      departureTime: '04:15 PM',
      arrivalTime: '07:30 PM',
      scheduleDays: 'Daily',
      capacity: 44,
      availableSeats: 31,
      fare: 520,
      imageUrl: BUS_IMG,
      amenities: ['Pushback Seats', 'Reading Lamp', 'Water Bottle'],
      driverName: 'Sandeep Patil',
      driverContact: '9822445566',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'BUS-103',
      type: 'bus',
      name: 'Pink City Goldliner',
      registrationNumber: 'RJ-14-PG-7820',
      subtitleOrModel: 'Sleeper',
      from: 'Delhi',
      to: 'Jaipur',
      departureTime: '10:30 PM',
      arrivalTime: '04:15 AM',
      scheduleDays: 'Daily',
      capacity: 32,
      availableSeats: 19,
      fare: 890,
      imageUrl: BUS_IMG,
      amenities: ['AC Cabin', 'Blanket & Pillow', 'Charging Port', 'CCTV'],
      driverName: 'Mahendra Singh',
      driverContact: '9811334455',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'BUS-104',
      type: 'bus',
      name: 'Cauvery Heritage Cruiser',
      registrationNumber: 'KA-01-CH-5509',
      subtitleOrModel: 'Seater',
      from: 'Bengaluru',
      to: 'Mysuru',
      departureTime: '07:00 AM',
      arrivalTime: '10:10 AM',
      scheduleDays: 'Daily',
      capacity: 40,
      availableSeats: 24,
      fare: 430,
      imageUrl: BUS_IMG,
      amenities: ['AC Cabin', 'Expressway Route', 'Live GPS'],
      driverName: 'Prakash Gowda',
      driverContact: '9845098765',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'BUS-105',
      type: 'bus',
      name: 'Mewar Vista Sleeper',
      registrationNumber: 'RJ-27-MV-3104',
      subtitleOrModel: 'AC',
      from: 'Jaipur',
      to: 'Udaipur',
      departureTime: '09:45 PM',
      arrivalTime: '05:30 AM',
      scheduleDays: 'Mon, Wed, Fri, Sun',
      capacity: 30,
      availableSeats: 14,
      fare: 1050,
      imageUrl: BUS_IMG,
      amenities: ['Privacy Curtains', 'Wi-Fi', 'Charging Port'],
      driverName: 'Vikram Rathore',
      driverContact: '9829011223',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'BUS-106',
      type: 'bus',
      name: 'Coromandel Coastal Liner',
      registrationNumber: 'TN-01-CC-6190',
      subtitleOrModel: 'Non-AC',
      from: 'Chennai',
      to: 'Pondicherry',
      departureTime: '08:00 AM',
      arrivalTime: '11:15 AM',
      scheduleDays: 'Daily',
      capacity: 40,
      availableSeats: 27,
      fare: 360,
      imageUrl: BUS_IMG,
      amenities: ['ECR Coastal View', 'USB Charging', 'Wide Windows'],
      driverName: 'Karthik Sundaram',
      driverContact: '9840123456',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'CAR-201',
      type: 'car',
      name: 'SafarGo Highway Innova',
      registrationNumber: 'MH-01-SG-2001',
      subtitleOrModel: 'Toyota Innova Crysta 2025',
      from: 'Mumbai',
      to: 'Pune',
      departureTime: 'Flexible Pickup',
      arrivalTime: '3h 10m est.',
      capacity: 6,
      availableSeats: 6,
      fare: 2850,
      imageUrl: CAR_IMG,
      amenities: ['Chauffeur Driven', 'Toll Included', 'Dual-Zone AC'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'CAR-202',
      type: 'car',
      name: 'Capital Executive Sedan',
      registrationNumber: 'DL-01-SG-2002',
      subtitleOrModel: 'Honda City ZX Touring',
      from: 'Delhi',
      to: 'Jaipur',
      departureTime: 'Flexible Pickup',
      arrivalTime: '4h 40m est.',
      capacity: 4,
      availableSeats: 4,
      fare: 3600,
      imageUrl: CAR_IMG,
      amenities: ['Airport Pickup', 'Bottled Water', 'Verified Driver'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'CAR-203',
      type: 'car',
      name: 'Garden City Premium SUV',
      registrationNumber: 'KA-01-SG-2003',
      subtitleOrModel: 'Tata Safari XZ+ Pearl',
      from: 'Bengaluru',
      to: 'Mysuru',
      departureTime: 'Flexible Pickup',
      arrivalTime: '2h 45m est.',
      capacity: 6,
      availableSeats: 6,
      fare: 2450,
      imageUrl: CAR_IMG,
      amenities: ['Extra Luggage Bay', 'AC', 'Live Trip Share'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'CAR-204',
      type: 'car',
      name: 'Rajputana Comfort Sedan',
      registrationNumber: 'RJ-14-SG-2004',
      subtitleOrModel: 'Maruti Dzire Tour S',
      from: 'Jaipur',
      to: 'Udaipur',
      departureTime: 'Flexible Pickup',
      arrivalTime: '6h 15m est.',
      capacity: 4,
      availableSeats: 4,
      fare: 4200,
      imageUrl: CAR_IMG,
      amenities: ['AC Sedan', 'Highway Verified', 'Fuel Included'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'CAR-205',
      type: 'car',
      name: 'Deccan Airport Transfer',
      registrationNumber: 'MH-12-SG-2005',
      subtitleOrModel: 'Hyundai Aura CNG Prime',
      from: 'Pune Airport',
      to: 'Hinjewadi Phase 2',
      departureTime: '24x7 Dispatch',
      arrivalTime: '50m est.',
      capacity: 4,
      availableSeats: 4,
      fare: 780,
      imageUrl: CAR_IMG,
      amenities: ['Flight Tracking', 'Zero Waiting Charge', 'AC'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'AUTO-301',
      type: 'auto',
      name: 'Swachh Pune Metro Auto',
      registrationNumber: 'MH-12-EG-4589',
      subtitleOrModel: 'CNG Auto Rickshaw',
      from: 'Pune Junction',
      to: 'Kothrud Stand',
      departureTime: '5 min pickup',
      arrivalTime: '28 mins est.',
      capacity: 3,
      availableSeats: 3,
      fare: 165,
      imageUrl: AUTO_IMG,
      amenities: ['Digital Meter', 'UPI Ready', 'Verified Driver'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'AUTO-302',
      type: 'auto',
      name: 'Indiranagar E-Rickshaw',
      registrationNumber: 'KA-03-EV-2190',
      subtitleOrModel: 'Electric Auto Rickshaw',
      from: 'Indiranagar Metro',
      to: 'Koramangala 4th Block',
      departureTime: '4 min pickup',
      arrivalTime: '22 mins est.',
      capacity: 3,
      availableSeats: 3,
      fare: 140,
      imageUrl: AUTO_IMG,
      amenities: ['Zero Emission', 'Weather Canopy', 'Cash & UPI'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'AUTO-303',
      type: 'auto',
      name: 'Bandra Kurla Express Auto',
      registrationNumber: 'MH-02-AR-7741',
      subtitleOrModel: 'CNG Auto Rickshaw',
      from: 'Bandra Station West',
      to: 'BKC Diamond Bourse',
      departureTime: '3 min pickup',
      arrivalTime: '18 mins est.',
      capacity: 3,
      availableSeats: 3,
      fare: 110,
      imageUrl: AUTO_IMG,
      amenities: ['Fixed Fair Quote', 'GPS Tracked', 'Rain Shield'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'AUTO-304',
      type: 'auto',
      name: 'Pink City Heritage Auto',
      registrationNumber: 'RJ-14-PA-3318',
      subtitleOrModel: 'CNG Auto Rickshaw',
      from: 'Jaipur Railway Station',
      to: 'Hawa Mahal Gate',
      departureTime: '6 min pickup',
      arrivalTime: '20 mins est.',
      capacity: 3,
      availableSeats: 3,
      fare: 130,
      imageUrl: AUTO_IMG,
      amenities: ['City Specialist', 'Transparent Fare', 'UPI Ready'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'AUTO-305',
      type: 'auto',
      name: 'Cyber City Metro Connector',
      registrationNumber: 'DL-01-RC-8824',
      subtitleOrModel: 'Electric Auto Rickshaw',
      from: 'Huda City Centre',
      to: 'DLF CyberHub',
      departureTime: '4 min pickup',
      arrivalTime: '19 mins est.',
      capacity: 3,
      availableSeats: 3,
      fare: 120,
      imageUrl: AUTO_IMG,
      amenities: ['Last-Mile Priority', 'Electric Fleet', 'Zero Surge'],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function normalizeVehicle(v: Vehicle): Vehicle {
  const defaultRegMap: Record<string, string> = {
    'CAR-201': 'MH-01-SG-2001',
    'CAR-202': 'DL-01-SG-2002',
    'CAR-203': 'KA-01-SG-2003',
    'CAR-204': 'RJ-14-SG-2004',
    'CAR-205': 'MH-12-SG-2005',
    'AUTO-301': 'MH-12-EG-4589',
    'AUTO-302': 'KA-03-EV-2190',
    'AUTO-303': 'MH-02-AR-7741',
    'AUTO-304': 'RJ-14-PA-3318',
    'AUTO-305': 'DL-01-RC-8824',
  };
  return {
    ...v,
    registrationNumber: v.registrationNumber || defaultRegMap[v.id] || `${v.id}-REG`,
    scheduleDays: v.type === 'bus' ? v.scheduleDays || 'Daily' : v.scheduleDays,
  };
}

function parseStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function mapVehicleRow(row: Record<string, unknown>): Vehicle {
  return {
    id: String(row.id),
    type: String(row.type) as TransportType,
    name: String(row.name),
    registrationNumber: row.registration_number ? String(row.registration_number) : undefined,
    subtitleOrModel: String(row.subtitle_or_model),
    from: String(row.from_location),
    to: String(row.to_location),
    departureTime: String(row.departure_time),
    arrivalTime: String(row.arrival_time),
    scheduleDays: row.schedule_days ? String(row.schedule_days) : undefined,
    capacity: Number(row.capacity),
    availableSeats: Number(row.available_seats),
    fare: Number(row.fare),
    imageUrl: String(row.image_url),
    amenities: parseStringArray(row.amenities_json),
    driverName: row.driver_name ? String(row.driver_name) : undefined,
    driverContact: row.driver_contact ? String(row.driver_contact) : undefined,
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapBookingRow(row: Record<string, unknown>): Booking {
  return {
    id: String(row.id),
    vehicleId: String(row.vehicle_id),
    vehicleType: String(row.vehicle_type) as TransportType,
    vehicleName: String(row.vehicle_name),
    vehicleSubLabel: String(row.vehicle_sub_label),
    vehicleNumber: row.vehicle_number ? String(row.vehicle_number) : undefined,
    passengerName: String(row.passenger_name),
    mobileNumber: String(row.mobile_number),
    from: String(row.from_location),
    to: String(row.to_location),
    journeyDate: String(row.journey_date),
    journeyTime: String(row.journey_time),
    passengerCount: Number(row.passenger_count),
    seatNumbers: parseStringArray(row.seat_numbers_json),
    tripType: row.trip_type ? (String(row.trip_type) as CarTripType) : undefined,
    farePerUnit: Number(row.fare_per_unit),
    totalFare: Number(row.total_fare),
    paymentMethod: String(row.payment_method) as PaymentMethod,
    upiReference: row.upi_reference ? String(row.upi_reference) : undefined,
    status: String(row.status) as BookingStatus,
    verificationCode: row.verification_code ? String(row.verification_code) : undefined,
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapInquiryRow(row: Record<string, unknown>): ContactInquiry {
  return {
    id: String(row.id),
    name: String(row.name),
    contact: String(row.contact),
    topic: String(row.topic),
    message: String(row.message),
    createdAt: String(row.created_at),
  };
}

function insertVehicleRow(db: DatabaseSync, v: Vehicle): void {
  const stmt = db.prepare(`
    INSERT INTO vehicles (
      id, type, name, registration_number, subtitle_or_model,
      from_location, to_location, departure_time, arrival_time, schedule_days,
      fare, capacity, available_seats, image_url, amenities_json,
      driver_name, driver_contact, active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    v.id,
    v.type,
    v.name,
    v.registrationNumber ?? null,
    v.subtitleOrModel,
    v.from,
    v.to,
    v.departureTime,
    v.arrivalTime,
    v.scheduleDays ?? null,
    Math.round(v.fare),
    v.capacity,
    v.availableSeats,
    v.imageUrl,
    JSON.stringify(v.amenities ?? []),
    v.driverName ?? null,
    v.driverContact ?? null,
    v.active ? 1 : 0,
    v.createdAt,
    v.updatedAt
  );
}

function insertBookingRow(db: DatabaseSync, b: Booking): void {
  const stmt = db.prepare(`
    INSERT INTO bookings (
      id, passenger_name, mobile_number,
      vehicle_id, vehicle_name, vehicle_type, vehicle_sub_label, vehicle_number,
      from_location, to_location, journey_date, journey_time,
      passenger_count, seat_numbers_json, trip_type,
      fare_per_unit, total_fare, payment_method, upi_reference, status,
      verification_code, idempotency_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    b.id,
    b.passengerName,
    b.mobileNumber,
    b.vehicleId,
    b.vehicleName,
    b.vehicleType,
    b.vehicleSubLabel,
    b.vehicleNumber ?? null,
    b.from,
    b.to,
    b.journeyDate,
    b.journeyTime,
    b.passengerCount,
    JSON.stringify(b.seatNumbers ?? []),
    b.tripType ?? null,
    Math.round(b.farePerUnit),
    Math.round(b.totalFare),
    b.paymentMethod,
    b.upiReference ?? null,
    b.status,
    b.verificationCode ?? null,
    b.idempotencyKey ?? null,
    b.createdAt
  );
}

function initializeDatabase(): DatabaseSync {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(SQLITE_FILE, { timeout: 5000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('bus', 'car', 'auto')),
      name TEXT NOT NULL,
      registration_number TEXT,
      subtitle_or_model TEXT NOT NULL,
      from_location TEXT NOT NULL,
      to_location TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      schedule_days TEXT,
      fare INTEGER NOT NULL CHECK(fare >= 0),
      capacity INTEGER NOT NULL CHECK(capacity >= 1),
      available_seats INTEGER NOT NULL CHECK(available_seats >= 0),
      image_url TEXT NOT NULL,
      amenities_json TEXT NOT NULL,
      driver_name TEXT,
      driver_contact TEXT,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      passenger_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      vehicle_name TEXT NOT NULL,
      vehicle_type TEXT NOT NULL CHECK(vehicle_type IN ('bus', 'car', 'auto')),
      vehicle_sub_label TEXT NOT NULL,
      vehicle_number TEXT,
      from_location TEXT NOT NULL,
      to_location TEXT NOT NULL,
      journey_date TEXT NOT NULL,
      journey_time TEXT NOT NULL,
      passenger_count INTEGER NOT NULL CHECK(passenger_count >= 1),
      seat_numbers_json TEXT NOT NULL,
      trip_type TEXT,
      fare_per_unit INTEGER NOT NULL CHECK(fare_per_unit >= 0),
      total_fare INTEGER NOT NULL CHECK(total_fare >= 0),
      payment_method TEXT NOT NULL CHECK(payment_method IN ('Cash', 'UPI', 'Demo Payment')),
      status TEXT NOT NULL CHECK(status IN ('Pending', 'Confirmed', 'Cancelled', 'Completed')),
      verification_code TEXT,
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL,
      env_fingerprint TEXT,
      recovery_salt TEXT,
      recovery_hash TEXT,
      recovery_created_at TEXT,
      recovery_mobile_salt TEXT,
      recovery_mobile_hash TEXT,
      recovery_mobile_hint TEXT,
      recovery_mobile_enc TEXT,
      recovery_mobile_updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_mobile_requests (
      id TEXT PRIMARY KEY,
      mobile_hint TEXT NOT NULL,
      mobile_enc TEXT,
      action_type TEXT NOT NULL CHECK(action_type IN ('access', 'password_change')),
      requested_password_salt TEXT,
      requested_password_hash TEXT,
      otp_salt TEXT,
      otp_hash TEXT,
      otp_attempts INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('Pending', 'Approved', 'Consumed', 'Dismissed')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      upi_id TEXT NOT NULL DEFAULT '',
      payee_name TEXT NOT NULL DEFAULT 'SafarGo Travels',
      qr_image_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vehicles_type_active ON vehicles(type, active);
    CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_date_status ON bookings(vehicle_id, journey_date, status);
    CREATE INDEX IF NOT EXISTS idx_bookings_mobile ON bookings(mobile_number);
    CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_mobile_req_status ON admin_mobile_requests(status, created_at DESC);
  `);

  const bookingCols = db.prepare('PRAGMA table_info(bookings)').all() as Array<{ name: string }>;
  const existingBookingCols = new Set(bookingCols.map((c) => c.name));
  if (!existingBookingCols.has('upi_reference')) {
    db.exec('ALTER TABLE bookings ADD COLUMN upi_reference TEXT');
  }

  const adminCols = db.prepare('PRAGMA table_info(admin_credentials)').all() as Array<{
    name: string;
  }>;
  const existingAdminCols = new Set(adminCols.map((c) => c.name));
  if (!existingAdminCols.has('env_fingerprint')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN env_fingerprint TEXT');
  }
  if (!existingAdminCols.has('recovery_salt')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_salt TEXT');
  }
  if (!existingAdminCols.has('recovery_hash')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_hash TEXT');
  }
  if (!existingAdminCols.has('recovery_created_at')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_created_at TEXT');
  }
  if (!existingAdminCols.has('recovery_mobile_salt')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_mobile_salt TEXT');
  }
  if (!existingAdminCols.has('recovery_mobile_hash')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_mobile_hash TEXT');
  }
  if (!existingAdminCols.has('recovery_mobile_hint')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_mobile_hint TEXT');
  }
  if (!existingAdminCols.has('recovery_mobile_enc')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_mobile_enc TEXT');
  }
  if (!existingAdminCols.has('recovery_mobile_updated_at')) {
    db.exec('ALTER TABLE admin_credentials ADD COLUMN recovery_mobile_updated_at TEXT');
  }

  const reqCols = db.prepare('PRAGMA table_info(admin_mobile_requests)').all() as Array<{
    name: string;
  }>;
  const existingReqCols = new Set(reqCols.map((c) => c.name));
  if (!existingReqCols.has('mobile_enc')) {
    db.exec('ALTER TABLE admin_mobile_requests ADD COLUMN mobile_enc TEXT');
  }

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM vehicles').get() as { count: number };
  if (Number(countRow.count) === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (fs.existsSync(LEGACY_JSON_FILE)) {
        const raw = fs.readFileSync(LEGACY_JSON_FILE, 'utf8');
        const legacy = JSON.parse(raw) as LegacyDatabaseSchema;
        const legacyVehicles = Array.isArray(legacy.vehicles)
          ? legacy.vehicles.map(normalizeVehicle)
          : createInitialSeedVehicles();
        for (const v of legacyVehicles) {
          insertVehicleRow(db, v);
        }
        if (Array.isArray(legacy.bookings)) {
          for (const b of legacy.bookings) {
            insertBookingRow(db, b);
          }
        }
        if (Array.isArray(legacy.inquiries)) {
          const inqStmt = db.prepare(
            'INSERT OR IGNORE INTO inquiries (id, name, contact, topic, message, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          );
          for (const inq of legacy.inquiries) {
            inqStmt.run(inq.id, inq.name, inq.contact, inq.topic, inq.message, inq.createdAt);
          }
        }
        if (legacy.adminCredential?.salt && legacy.adminCredential?.hash) {
          db.prepare(
            'INSERT OR REPLACE INTO admin_credentials (id, salt, hash, claimed_at) VALUES (1, ?, ?, ?)'
          ).run(
            legacy.adminCredential.salt,
            legacy.adminCredential.hash,
            legacy.adminCredential.claimedAt
          );
        }
      } else {
        for (const v of createInitialSeedVehicles()) {
          insertVehicleRow(db, v);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } else {
    const backfillMap: Array<[string, string]> = [
      ['CAR-201', 'MH-01-SG-2001'],
      ['CAR-202', 'DL-01-SG-2002'],
      ['CAR-203', 'KA-01-SG-2003'],
      ['CAR-204', 'RJ-14-SG-2004'],
      ['CAR-205', 'MH-12-SG-2005'],
      ['AUTO-301', 'MH-12-EG-4589'],
      ['AUTO-302', 'KA-03-EV-2190'],
      ['AUTO-303', 'MH-02-AR-7741'],
      ['AUTO-304', 'RJ-14-PA-3318'],
      ['AUTO-305', 'DL-01-RC-8824'],
    ];
    const backfillStmt = db.prepare(
      'UPDATE vehicles SET registration_number = ? WHERE id = ? AND (registration_number IS NULL OR registration_number = \'\')'
    );
    for (const [id, reg] of backfillMap) {
      backfillStmt.run(reg, id);
    }
  }

  return db;
}

const sqliteDb = initializeDatabase();

export function getSqliteDb(): DatabaseSync {
  return sqliteDb;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(sqliteDb);
    sqliteDb.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // ignore secondary rollback failure
    }
    throw err;
  }
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function computeDbStats(db: DatabaseSync = sqliteDb): AdminStats {
  const todayStr = new Date().toISOString().slice(0, 10);
  const bookingAgg = db
    .prepare(
      `
      SELECT
        COUNT(*) AS totalBookings,
        COALESCE(SUM(CASE WHEN vehicle_type = 'bus' THEN 1 ELSE 0 END), 0) AS busBookings,
        COALESCE(SUM(CASE WHEN vehicle_type = 'car' THEN 1 ELSE 0 END), 0) AS carBookings,
        COALESCE(SUM(CASE WHEN vehicle_type = 'auto' THEN 1 ELSE 0 END), 0) AS autoBookings,
        COALESCE(SUM(CASE WHEN journey_date = ? OR substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END), 0) AS todaysBookings,
        COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pendingBookings,
        COALESCE(SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmedBookings,
        COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completedBookings,
        COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelledBookings,
        COALESCE(SUM(CASE WHEN status IN ('Confirmed', 'Completed') THEN total_fare ELSE 0 END), 0) AS totalRevenue
      FROM bookings
    `
    )
    .get(todayStr, todayStr) as Record<string, number>;

  const vehicleAgg = db
    .prepare(
      `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'bus' THEN 1 ELSE 0 END), 0) AS busCount,
        COALESCE(SUM(CASE WHEN type = 'car' THEN 1 ELSE 0 END), 0) AS carCount,
        COALESCE(SUM(CASE WHEN type = 'auto' THEN 1 ELSE 0 END), 0) AS autoCount
      FROM vehicles
    `
    )
    .get() as Record<string, number>;

  return {
    totalBookings: Number(bookingAgg.totalBookings ?? 0),
    busBookings: Number(bookingAgg.busBookings ?? 0),
    carBookings: Number(bookingAgg.carBookings ?? 0),
    autoBookings: Number(bookingAgg.autoBookings ?? 0),
    todaysBookings: Number(bookingAgg.todaysBookings ?? 0),
    pendingBookings: Number(bookingAgg.pendingBookings ?? 0),
    confirmedBookings: Number(bookingAgg.confirmedBookings ?? 0),
    completedBookings: Number(bookingAgg.completedBookings ?? 0),
    cancelledBookings: Number(bookingAgg.cancelledBookings ?? 0),
    totalRevenue: Number(bookingAgg.totalRevenue ?? 0),
    busCount: Number(vehicleAgg.busCount ?? 0),
    carCount: Number(vehicleAgg.carCount ?? 0),
    autoCount: Number(vehicleAgg.autoCount ?? 0),
  };
}

export function getAdminCredentialRecord(db: DatabaseSync = sqliteDb): AdminCredential | null {
  const row = db
    .prepare(
      `SELECT salt, hash, claimed_at, env_fingerprint, recovery_salt, recovery_hash, recovery_created_at,
              recovery_mobile_salt, recovery_mobile_hash, recovery_mobile_hint, recovery_mobile_enc, recovery_mobile_updated_at
       FROM admin_credentials WHERE id = 1`
    )
    .get() as
    | {
        salt: string;
        hash: string;
        claimed_at: string;
        env_fingerprint?: string | null;
        recovery_salt?: string | null;
        recovery_hash?: string | null;
        recovery_created_at?: string | null;
        recovery_mobile_salt?: string | null;
        recovery_mobile_hash?: string | null;
        recovery_mobile_hint?: string | null;
        recovery_mobile_enc?: string | null;
        recovery_mobile_updated_at?: string | null;
      }
    | undefined;
  if (!row) return null;
  return {
    salt: row.salt,
    hash: row.hash,
    claimedAt: row.claimed_at,
    envFingerprint: row.env_fingerprint ?? undefined,
    recoverySalt: row.recovery_salt ?? undefined,
    recoveryHash: row.recovery_hash ?? undefined,
    recoveryCreatedAt: row.recovery_created_at ?? undefined,
    recoveryMobileSalt: row.recovery_mobile_salt ?? undefined,
    recoveryMobileHash: row.recovery_mobile_hash ?? undefined,
    recoveryMobileHint: row.recovery_mobile_hint ?? undefined,
    recoveryMobileEnc: row.recovery_mobile_enc ?? undefined,
    recoveryMobileUpdatedAt: row.recovery_mobile_updated_at ?? undefined,
  };
}

export function saveAdminCredentialRecord(
  cred: AdminCredential,
  db: DatabaseSync = sqliteDb
): void {
  db.prepare(
    `INSERT OR REPLACE INTO admin_credentials (
       id, salt, hash, claimed_at, env_fingerprint, recovery_salt, recovery_hash, recovery_created_at,
       recovery_mobile_salt, recovery_mobile_hash, recovery_mobile_hint, recovery_mobile_enc, recovery_mobile_updated_at
     ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cred.salt,
    cred.hash,
    cred.claimedAt,
    cred.envFingerprint ?? null,
    cred.recoverySalt ?? null,
    cred.recoveryHash ?? null,
    cred.recoveryCreatedAt ?? null,
    cred.recoveryMobileSalt ?? null,
    cred.recoveryMobileHash ?? null,
    cred.recoveryMobileHint ?? null,
    cred.recoveryMobileEnc ?? null,
    cred.recoveryMobileUpdatedAt ?? null
  );
}

export function listAdminMobileRequests(db: DatabaseSync = sqliteDb): AdminMobileRequestSummary[] {
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT id, mobile_hint, action_type, status, created_at, expires_at, approved_at, requested_password_hash
       FROM admin_mobile_requests
       WHERE status IN ('Pending', 'Approved') AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(nowIso) as Array<{
    id: string;
    mobile_hint: string;
    action_type: 'access' | 'password_change';
    status: 'Pending' | 'Approved' | 'Consumed' | 'Dismissed';
    created_at: string;
    expires_at: string;
    approved_at?: string | null;
    requested_password_hash?: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    mobileHint: r.mobile_hint,
    actionType: r.action_type,
    status: r.status,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    approvedAt: r.approved_at ?? undefined,
    hasRequestedPassword: Boolean(r.requested_password_hash),
  }));
}

export function insertVehicle(vehicle: Vehicle, db: DatabaseSync = sqliteDb): void {
  insertVehicleRow(db, vehicle);
}

export function insertBooking(booking: Booking, db: DatabaseSync = sqliteDb): void {
  insertBookingRow(db, booking);
}

function detectUpiProviderServer(upiId: string): string {
  const at = upiId.lastIndexOf('@');
  if (at < 0) return '';
  const handle = upiId.slice(at + 1).toLowerCase();
  if (handle === 'okaxis' || handle === 'okicici' || handle === 'okhdfcbank' || handle === 'oksbi') {
    const bankMap: Record<string, string> = {
      okaxis: 'Axis Bank',
      okicici: 'ICICI Bank',
      okhdfcbank: 'HDFC Bank',
      oksbi: 'SBI',
    };
    return `Google Pay · ${bankMap[handle] || 'Partner Bank'}`;
  }
  if (handle === 'ybl' || handle === 'ibl' || handle === 'axl') {
    return 'PhonePe UPI';
  }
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
  return `UPI (@${handle})`;
}

function buildAutoConfiguredUpiSettings(
  upiId: string,
  payeeName: string,
  qrImageUrl: string,
  updatedAt?: string
): UpiPaymentSettings {
  const cleanUpi = upiId.trim();
  const cleanPayee = payeeName.trim() || 'SafarGo Travels';
  const cleanQr = qrImageUrl.trim();
  const configured = Boolean(cleanUpi || cleanQr);
  const upiUri = cleanUpi
    ? `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(cleanPayee)}&cu=INR`
    : '';
  return {
    upiId: cleanUpi,
    payeeName: cleanPayee,
    qrImageUrl: cleanQr,
    configured,
    pspProvider: cleanUpi ? detectUpiProviderServer(cleanUpi) : '',
    upiUri,
    qrMode: cleanQr ? 'custom' : cleanUpi ? 'auto' : 'none',
    directPayEnabled: configured,
    dynamicAmountQrEnabled: Boolean(cleanUpi),
    deepLinkEnabled: Boolean(cleanUpi),
    updatedAt,
  };
}

export function getUpiPaymentSettings(db: DatabaseSync = sqliteDb): UpiPaymentSettings {
  const row = db
    .prepare('SELECT upi_id, payee_name, qr_image_url, updated_at FROM payment_settings WHERE id = 1')
    .get() as
    | { upi_id: string; payee_name: string; qr_image_url: string; updated_at: string }
    | undefined;

  if (!row) {
    return buildAutoConfiguredUpiSettings('', 'SafarGo Travels', '');
  }

  return buildAutoConfiguredUpiSettings(
    row.upi_id ?? '',
    row.payee_name ?? 'SafarGo Travels',
    row.qr_image_url ?? '',
    row.updated_at
  );
}

export function saveUpiPaymentSettings(
  settings: { upiId: string; payeeName: string; qrImageUrl: string },
  db: DatabaseSync = sqliteDb
): UpiPaymentSettings {
  const now = new Date().toISOString();
  const upiId = settings.upiId.trim();
  const payeeName = settings.payeeName.trim() || 'SafarGo Travels';
  const qrImageUrl = settings.qrImageUrl.trim();

  db.prepare(
    `INSERT OR REPLACE INTO payment_settings (id, upi_id, payee_name, qr_image_url, updated_at)
     VALUES (1, ?, ?, ?, ?)`
  ).run(upiId, payeeName, qrImageUrl, now);

  return buildAutoConfiguredUpiSettings(upiId, payeeName, qrImageUrl, now);
}
