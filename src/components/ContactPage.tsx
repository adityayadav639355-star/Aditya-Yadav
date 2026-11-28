import { AlertCircle, CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import { useState } from 'react';

export function ContactPage() {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [topic, setTopic] = useState('Booking Assistance');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedId(null);

    if (name.trim().length < 2 || contact.trim().length < 5 || message.trim().length < 8) {
      setError('Please enter your name, phone or email, and a message (at least 8 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          contact: contact.trim(),
          topic,
          message: message.trim(),
        }),
      });
      const data = (await res.json()) as { inquiry?: { id: string }; error?: string };
      if (!res.ok || !data.inquiry) {
        setError(data.error || 'Unable to submit your inquiry.');
        return;
      }
      setSubmittedId(data.inquiry.id);
      setName('');
      setContact('');
      setMessage('');
    } catch {
      setError('Network error while sending message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[75vh] bg-slate-50 py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-orange-600">Customer Support & Fleet Desk</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Contact SafarGo Travels
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Reach our 24x7 passenger helpline for ticket changes, group bus charters, corporate car
            accounts, or city auto fleet partnerships.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Contact Info Column */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-start gap-3.5">
                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">24x7 Passenger Helpline</h2>
                  <p className="mt-1 font-mono-tabular text-sm font-semibold text-slate-800">
                    +91 1800-209-4242
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Toll-free across all Indian mobile & landline networks
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 flex items-start gap-3.5">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">Email Support</h2>
                  <p className="mt-1 text-sm font-medium text-slate-800">support@safargotravels.in</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Average response time under 2 hours
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 flex items-start gap-3.5">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">Regional Transit Hubs</h2>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    <li>Mumbai: Dadar East Coach Terminal, Plot 14</li>
                    <li>Pune: Swargate & Pune Junction Mobility Hub</li>
                    <li>Delhi: Kashmere Gate Intercity Bay 9</li>
                    <li>Bengaluru: Majestic & Indiranagar Dispatch Desk</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Support Inquiry Form */}
          <div className="lg:col-span-7">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5"
            >
              <h2 className="font-display text-xl font-bold text-slate-900">Send a Message</h2>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {submittedId && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-semibold">Inquiry received ({submittedId})</p>
                    <p className="text-xs text-emerald-800">
                      Our support team has logged your request and will contact you shortly.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ct-name" className="block text-xs font-semibold text-slate-700">
                    Full Name *
                  </label>
                  <input
                    id="ct-name"
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="ct-contact" className="block text-xs font-semibold text-slate-700">
                    Mobile Number or Email *
                  </label>
                  <input
                    id="ct-contact"
                    type="text"
                    required
                    maxLength={100}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="+91 98XXXXXXXX or email"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ct-topic" className="block text-xs font-semibold text-slate-700">
                  Topic
                </label>
                <select
                  id="ct-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option>Booking Assistance</option>
                  <option>Ticket Refund & Cancellation</option>
                  <option>Corporate & Group Charter</option>
                  <option>Driver / Fleet Partnership</option>
                </select>
              </div>

              <div>
                <label htmlFor="ct-message" className="block text-xs font-semibold text-slate-700">
                  Message *
                </label>
                <textarea
                  id="ct-message"
                  rows={4}
                  required
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your Booking ID or trip requirements..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Inquiry'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
