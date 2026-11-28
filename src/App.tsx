import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { BookingConfirmationPage } from './components/BookingConfirmationPage.tsx';
import { BookingModal } from './components/BookingModal.tsx';
import { ContactPage } from './components/ContactPage.tsx';
import { DigitalTicketModal } from './components/DigitalTicketModal.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './components/HomePage.tsx';
import { MobileStickyBookingBar } from './components/MobileStickyBookingBar.tsx';
import { MyBookingsPage } from './components/MyBookingsPage.tsx';
import { Navbar, type ActivePage } from './components/Navbar.tsx';
import { VehicleDirectoryPage } from './components/VehicleDirectoryPage.tsx';
import type { Booking, UpiPaymentSettings, Vehicle } from './types/travel.ts';

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);

  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  // Admin Bearer token kept strictly in React memory
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [upiSettings, setUpiSettings] = useState<UpiPaymentSettings | null>(null);

  // Booking, Confirmation Page & Ticket Modal state
  const [bookingVehicle, setBookingVehicle] = useState<Vehicle | null>(null);
  const [preferredDate, setPreferredDate] = useState<string | undefined>(undefined);
  const [preferredTime, setPreferredTime] = useState<string | undefined>(undefined);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [activeTicket, setActiveTicket] = useState<{
    booking: Booking;
    isFreshConfirmation: boolean;
    autoPrint?: boolean;
  } | null>(null);

  const fetchVehicles = useCallback(async () => {
    setVehiclesError(null);
    try {
      const res = await fetch('/api/vehicles');
      if (!res.ok) {
        setVehiclesError('Unable to load live vehicles from the server.');
        return;
      }
      const data = (await res.json()) as { vehicles?: Vehicle[] };
      if (Array.isArray(data.vehicles)) {
        setVehicles(data.vehicles);
      }
    } catch {
      setVehiclesError('Network error while connecting to the SafarGo backend.');
    } finally {
      setLoadingVehicles(false);
    }
  }, []);

  const fetchMyBookings = useCallback(async () => {
    setBookingsError(null);
    try {
      const res = await fetch('/api/my-bookings');
      if (!res.ok) {
        setBookingsError('Unable to load your saved bookings right now.');
        return;
      }
      const data = (await res.json()) as { bookings?: Booking[] };
      if (Array.isArray(data.bookings)) {
        setMyBookings(data.bookings);
      }
    } catch {
      setBookingsError('Network error while loading your saved bookings.');
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  const fetchPaymentSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/payment-settings');
      if (!res.ok) return;
      const data = (await res.json()) as { settings?: UpiPaymentSettings };
      if (data.settings) {
        setUpiSettings(data.settings);
      }
    } catch {
      // Non-critical fallback
    }
  }, []);

  useEffect(() => {
    fetchVehicles();
    fetchMyBookings();
    fetchPaymentSettings();
  }, [fetchVehicles, fetchMyBookings, fetchPaymentSettings]);

  const handleNavigate = (page: ActivePage) => {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBooking = (vehicle: Vehicle, date?: string, time?: string) => {
    setPreferredDate(date);
    setPreferredTime(time);
    setBookingVehicle(vehicle);
  };

  const handleBookingSuccess = (booking: Booking) => {
    setBookingVehicle(null);
    setMyBookings((prev) => [booking, ...prev.filter((b) => b.id !== booking.id)]);
    setConfirmedBooking(booking);
    setActiveTicket(null);
    setActivePage('confirmation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Refresh vehicle inventory (e.g. decremented bus seats)
    fetchVehicles();
  };

  const handleBookingRetrieved = (booking: Booking) => {
    setMyBookings((prev) => [booking, ...prev.filter((b) => b.id !== booking.id)]);
  };

  const handleBookingCancelled = (updated: Booking) => {
    setMyBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setConfirmedBooking((prev) => (prev && prev.id === updated.id ? updated : prev));
    fetchVehicles();
  };

  const showMobileBar =
    activePage === 'home' || activePage === 'bus' || activePage === 'car' || activePage === 'auto';

  const handleFocusHeroSearch = () => {
    const panel = document.getElementById('hero-booking-panel');
    if (panel) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeDataError =
    activePage === 'bookings' ? bookingsError : activePage === 'admin' ? null : vehiclesError;

  return (
    <div
      className={`flex min-h-screen flex-col bg-white text-slate-900 ${
        showMobileBar ? 'pb-16 md:pb-0' : ''
      }`}
    >
      <Navbar activePage={activePage} onNavigate={handleNavigate} />

      {activeDataError && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 no-print"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <span>{activeDataError}</span>
            <button
              type="button"
              onClick={() => {
                if (activePage === 'bookings') {
                  setLoadingBookings(true);
                  fetchMyBookings();
                } else {
                  setLoadingVehicles(true);
                  fetchVehicles();
                }
              }}
              className="rounded-lg bg-red-700 px-3 py-1 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activePage === 'home' && (
          <HomePage
            vehicles={vehicles}
            loading={loadingVehicles}
            onBookVehicle={handleOpenBooking}
            onNavigate={handleNavigate}
          />
        )}

        {(activePage === 'bus' || activePage === 'car' || activePage === 'auto') && (
          <VehicleDirectoryPage
            mode={activePage}
            vehicles={vehicles}
            loading={loadingVehicles}
            onBookVehicle={(v) => handleOpenBooking(v)}
          />
        )}

        {activePage === 'confirmation' && (
          <BookingConfirmationPage booking={confirmedBooking} onNavigate={handleNavigate} />
        )}

        {activePage === 'bookings' && (
          <MyBookingsPage
            bookings={myBookings}
            loading={loadingBookings}
            onViewTicket={(booking) =>
              setActiveTicket({ booking, isFreshConfirmation: false })
            }
            onBookingRetrieved={handleBookingRetrieved}
            onBookingCancelled={handleBookingCancelled}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'contact' && <ContactPage />}

        {activePage === 'admin' && (
          <AdminDashboard
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
            onViewTicket={(booking) =>
              setActiveTicket({ booking, isFreshConfirmation: false, autoPrint: false })
            }
            onPrintTicket={(booking) =>
              setActiveTicket({ booking, isFreshConfirmation: false, autoPrint: true })
            }
            onVehiclesUpdated={fetchVehicles}
            onPaymentSettingsUpdated={fetchPaymentSettings}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} />

      <MobileStickyBookingBar
        activePage={activePage}
        vehicles={vehicles}
        onQuickBook={(v) => handleOpenBooking(v)}
        onFocusSearch={handleFocusHeroSearch}
      />

      <BookingModal
        vehicle={bookingVehicle}
        initialDate={preferredDate}
        initialTime={preferredTime}
        upiSettings={upiSettings}
        onClose={() => setBookingVehicle(null)}
        onSuccess={handleBookingSuccess}
      />

      <DigitalTicketModal
        booking={activeTicket?.booking ?? null}
        isFreshConfirmation={activeTicket?.isFreshConfirmation ?? false}
        autoPrint={activeTicket?.autoPrint ?? false}
        onClose={() => setActiveTicket(null)}
        onBackHome={() => {
          setActiveTicket(null);
          handleNavigate('home');
        }}
      />
    </div>
  );
}
