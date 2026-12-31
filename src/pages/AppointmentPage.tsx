import React, { useState } from 'react';
import { Calendar, Clock, MapPin, CheckCircle, Coffee, Users, Send } from 'lucide-react';
import { CONFIG } from '../config';
import { trackGenerateLead } from '../utils/analytics';
import coffeeBeansHeroBg from '../assets/images/coffee_beans_hero_bg.jpg';

interface AppointmentPageProps {
  navigate: (path: string) => void;
}

export const AppointmentPage: React.FC<AppointmentPageProps> = ({ navigate }) => {
  const [formData, setFormData] = useState({
    appointmentType: 'Cupping & Tasting Session (Atelier Oudegem)',
    date: '',
    timeSlot: '10:00 - 11:30',
    participants: 2,
    customerName: '',
    email: '',
    phone: '',
    notes: '',
  });

  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');
  const [emailWarning, setEmailWarning] = useState(false);

  const timeSlots = [
    '09:30 - 11:00',
    '11:30 - 13:00',
    '14:00 - 15:30',
    '16:00 - 17:30',
    'Zaterdag 10:00 - 12:00',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('submitting');
    setEmailWarning(false);
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (data.success) {
        setStatus('success');
        setFeedback(data.message);
        trackGenerateLead('appointment', { label: formData.appointmentType });
        if (data.emailStatus && (!data.emailStatus.customerSent || !data.emailStatus.adminSent)) {
          setEmailWarning(true);
        }
      } else {
        setStatus('error');
        setFeedback(data.error);
      }
    } catch {
      setStatus('error');
      setFeedback('Kon afspraak niet inplannen.');
    }
  };

  return (
    <div className="min-h-screen text-stone-800 pb-16 bg-[#FAF7F2]">
      {/* Header Banner - Consistent Maison Milau Coffee Beans Ambience */}
      <section className="relative overflow-hidden bg-[#1A0E08] border-b border-amber-950/80 py-8 sm:py-10 text-stone-100">
        {/* Coffee Beans Atmosphere Background */}
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden select-none">
          {/* 1. Consistent Coffee Bean Hero Background Image */}
          <img
            src={encodeURI('/images/hero background webshop en catalogus.jpg')}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = coffeeBeansHeroBg;
            }}
            alt="Maison Milau Atelier & Tasting"
            aria-hidden="true"
            className="w-full h-full object-cover object-center opacity-70 sm:opacity-75 scale-102 transition-transform duration-1000 ease-out"
          />

          {/* 2. Delicate Roastery Micro-Texture */}
          <div
            className="absolute inset-0 opacity-[0.05] mix-blend-overlay"
            style={{
              backgroundImage: `radial-gradient(#f59e0b 1px, transparent 1px), radial-gradient(#d97706 1px, transparent 1px)`,
              backgroundSize: '24px 24px',
              backgroundPosition: '0 0, 12px 12px',
            }}
          />
          {/* 3. Subtle bean silhouette */}
          <svg
            className="absolute right-10 -top-10 w-64 h-64 text-amber-500/10 pointer-events-none"
            viewBox="0 0 200 200"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <ellipse cx="100" cy="100" rx="68" ry="88" transform="rotate(-20 100 100)" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
            <path d="M78 30 C100 65, 95 135, 122 170" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {/* 4. Warm Copper & Amber Roasting Light Ambient Radial Glows */}
          <div className="absolute top-1/4 right-1/4 w-[500px] h-[350px] bg-gradient-to-br from-amber-600/20 via-orange-600/10 to-transparent rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -top-12 left-10 w-[420px] h-[320px] bg-gradient-to-br from-amber-500/20 via-amber-700/10 to-transparent rounded-full blur-3xl pointer-events-none" />
          {/* 5. Rich Multi-Stop Directional Gradient */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#180E08]/94 via-[#22130B]/82 via-[#2A150D]/60 to-[#180E08]/35" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#140B06] via-transparent to-[#180E08]/40" />
          {/* 6. Section Continuity Gradient & Soft Bottom Transition Bridge */}
          <div className="absolute bottom-0 inset-x-0 h-16 bg-gradient-to-b from-transparent via-[#140B06]/70 to-[#140B06] pointer-events-none" />
          <div className="absolute bottom-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-amber-500/50 via-amber-400/80 to-transparent" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-amber-400 mb-1.5 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span>Atelier Bezoek & Proeverijen</span>
            </div>
            {/* H1: ~25% reduced */}
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white mb-2 drop-shadow-xs">
              Afspraakplanner Atelier
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 font-normal leading-relaxed">
              Bezoek ons atelier in Oudegem (Dendermonde). Proef onze nieuwste brandbatches, stel je eigen huisblend samen of ontdek onze machine- en kantoorformules.
            </p>
          </div>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5 pb-5 border-b border-stone-200 text-xs">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-amber-900 shrink-0 mt-0.5" />
              <div>
                <strong>Locatie:</strong>
                <p className="text-stone-600 mt-0.5">
                  Jef Scheirsstraat 29, 9200 Oudegem
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-amber-900 shrink-0 mt-0.5" />
              <div>
                <strong>Beschikbaarheid:</strong>
                <p className="text-stone-600 mt-0.5">
                  Maandag t/m Zaterdag op afspraak
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Coffee className="w-4 h-4 text-amber-900 shrink-0 mt-0.5" />
              <div>
                <strong>Inclusief:</strong>
                <p className="text-stone-600 mt-0.5">
                  Verse cupping, aroma-analyse & proeverij
                </p>
              </div>
            </div>
          </div>

          {status === 'success' ? (
            <div
              className={`p-6 border rounded-xl text-sm ${
                emailWarning
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="font-bold mb-1">
                {emailWarning ? 'Bezoekaanvraag opgeslagen' : 'Afspraak aangevraagd!'}
              </div>
              <p className={`text-xs ${emailWarning ? 'text-amber-900' : 'text-emerald-800'}`}>
                {feedback}
              </p>
              <button
                onClick={() => {
                  setStatus('idle');
                  setEmailWarning(false);
                }}
                className={`mt-4 px-4 py-2 text-white rounded-lg text-xs font-semibold ${
                  emailWarning ? 'bg-amber-900 hover:bg-amber-800' : 'bg-emerald-800 hover:bg-emerald-700'
                }`}
              >
                Nieuwe datum kiezen
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6 text-xs">
              {status === 'error' && (
                <div className="p-3 bg-red-50 text-red-800 rounded-xl">{feedback}</div>
              )}

              <div>
                <label className="block font-semibold text-stone-700 mb-1.5">
                  Type Afspraak / Doel van uw bezoek *
                </label>
                <select
                  value={formData.appointmentType}
                  onChange={(e) => setFormData({ ...formData, appointmentType: e.target.value })}
                  className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                >
                  <option>Cupping & Tasting Session (Atelier Oudegem)</option>
                  <option>Huisblend & Custom Roasting Ontwikkeling (Horeca / Bedrijf)</option>
                  <option>B2B Machine Demonstratie & Proefpakket bespreking</option>
                  <option>Evenement Koffiecatering Bespreking</option>
                  <option>Koffie Afhaling & Adviesgesprek</option>
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Gewenste Datum *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Tijdslot *
                  </label>
                  <select
                    value={formData.timeSlot}
                    onChange={(e) => setFormData({ ...formData, timeSlot: e.target.value })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                  >
                    {timeSlots.map((slot) => (
                      <option key={slot}>{slot}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Aantal Personen
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    value={formData.participants}
                    onChange={(e) => setFormData({ ...formData, participants: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Uw Naam *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                    placeholder="Voor- en achternaam"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    E-mailadres *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                    placeholder="naam@domein.be"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Telefoonnummer *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                    placeholder="+32 ..."
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1.5">
                  Eventuele specifieke voorkeuren of koffies die u wilt proeven
                </label>
                <textarea
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-4 py-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none"
                  placeholder="Bijv. geïnteresseerd in onze Pedro Ximénez Barrel Aged of een espressoblend voor kantoor..."
                />
              </div>

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full bg-amber-900 hover:bg-amber-800 text-white py-3 rounded-xl font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                <Send className="w-4 h-4" />
                <span>{status === 'submitting' ? 'Afspraak inplannen...' : 'Bevestig Afspraak'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
