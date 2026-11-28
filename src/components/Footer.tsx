import { BrandLogo } from './BrandLogo.tsx';
import type { ActivePage } from './Navbar.tsx';

export function Footer({ onNavigate }: { onNavigate: (page: ActivePage) => void }) {
  return (
    <footer className="border-t border-slate-200 bg-slate-950 text-slate-300 no-print">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2 space-y-4">
            <BrandLogo inverted />
            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              Multi-modal passenger mobility across India. Book verified intercity AC buses,
              chauffeur-driven executive cars, and fixed-fare city auto rickshaws with instant
              printable digital tickets.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white">Transport Modes</h3>
            <ul className="mt-3 space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('bus')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Intercity Bus Booking
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('car')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Executive Car Rentals
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('auto')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  City Auto Rickshaws
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('bookings')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  My Bookings & Tickets
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white">Operations & Support</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
              <li>24x7 Helpline: +91 1800-209-4242</li>
              <li>support@safargotravels.in</li>
              <li>Mumbai · Delhi · Bengaluru · Pune</li>
              <li className="pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                >
                  Contact Support Desk
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-slate-300 hover:text-white font-medium cursor-pointer"
                >
                  Administrator Portal
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} SafarGo Travels Pvt. Ltd. All rights reserved.</p>
          <p>Passenger phone numbers are strictly protected and visible only to the ticket holder and authorized administrators.</p>
        </div>
      </div>
    </footer>
  );
}
