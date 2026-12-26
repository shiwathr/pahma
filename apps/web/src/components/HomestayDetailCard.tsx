import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  BedDouble,
  CalendarDays,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Home,
  Mail,
  MapPin,
  MessageCircle,
  Mountain,
  Navigation,
  Phone,
  Send,
  User,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';

export interface HomestayItem {
  id: string;
  name_en: string;
  name_ne?: string | null;
  alt_name?: string | null;
  kind: 'homestay' | 'guest_house' | 'chalet';
  region: string;
  address?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  website?: string | null;
  social_url?: string | null;
  rooms?: string | null;
  beds?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  wifi?: string | null;
  wifi_fee?: string | null;
  opening_hours?: string | null;
  wheelchair?: string | null;
  cuisine?: string | null;
  description?: string | null;
  note?: string | null;
  operator?: string | null;
  elevation_m?: number | null;
  verification_status: string;
  osm_url?: string | null;
  lat: number;
  lng: number;
}

interface Props {
  homestay: HomestayItem;
  onClose: () => void;
  onNavigateTo: (h: HomestayItem) => void;
}

function normalizePhones(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter((s) => /\d{5,}/.test(s));
}

function toWhatsAppDigits(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  // Standard 10-digit Indian mobile number starting with 6-9
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  // 11-digit starting with 0 + Indian mobile
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits[1])) {
    return `91${digits.slice(1)}`;
  }
  // Already includes country code 91
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits[2])) {
    return digits;
  }
  // Generic international mobile (>=11 digits)
  if (digits.length >= 11 && digits.length <= 15) {
    return digits;
  }
  return null;
}

function wifiLabel(wifi?: string | null, fee?: string | null): string | null {
  if (!wifi || wifi === 'no') return null;
  if (fee === 'no') return 'Free Wi-Fi';
  if (fee === 'customers') return 'Wi-Fi (guests)';
  return 'Wi-Fi available';
}

export const HomestayDetailCard: React.FC<Props> = ({ homestay, onClose, onNavigateTo }) => {
  const [tab, setTab] = useState<'details' | 'enquire'>('details');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Enquiry builder state
  const [guestName, setGuestName] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState('2');
  const [roomsReq, setRoomsReq] = useState('1');
  const [note, setNote] = useState('');

  const isHomestay = homestay.kind === 'homestay';
  const badgeColor = isHomestay ? '#B85D3B' : '#1E5B45';
  const badgeLabel = isHomestay ? 'Homestay' : homestay.kind === 'chalet' ? 'Chalet' : 'Guest House';

  const phones = useMemo(() => normalizePhones(homestay.phone), [homestay.phone]);
  const waDigits = useMemo(
    () => toWhatsAppDigits(homestay.whatsapp || phones[0] || null),
    [homestay.whatsapp, phones]
  );

  const safeWebsite =
    homestay.website && (homestay.website.startsWith('https://') || homestay.website.startsWith('http://'))
      ? homestay.website
      : null;
  const safeSocial =
    homestay.social_url && (homestay.social_url.startsWith('https://') || homestay.social_url.startsWith('http://'))
      ? homestay.social_url
      : null;
  const safeOsmUrl =
    homestay.osm_url && homestay.osm_url.startsWith('https://www.openstreetmap.org/')
      ? homestay.osm_url
      : null;

  const shareUrl = `${window.location.origin}/?lat=${homestay.lat.toFixed(5)}&lng=${homestay.lng.toFixed(5)}&z=16&q=${encodeURIComponent(homestay.name_en)}`;

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const fullContactText = useMemo(() => {
    const lines = [
      `${homestay.name_en}${homestay.name_ne ? ` (${homestay.name_ne})` : ''}`,
      `Type: ${badgeLabel} · Region: ${homestay.region}`,
    ];
    if (homestay.elevation_m != null) lines.push(`Elevation: ${homestay.elevation_m} m`);
    if (homestay.address) lines.push(`Address: ${homestay.address}`);
    if (phones.length > 0) lines.push(`Phone: ${phones.join(', ')}`);
    if (homestay.email) lines.push(`Email: ${homestay.email}`);
    if (safeWebsite) lines.push(`Website: ${safeWebsite}`);
    if (homestay.operator) lines.push(`Host: ${homestay.operator}`);
    lines.push(`Coordinates: ${homestay.lat.toFixed(5)}, ${homestay.lng.toFixed(5)}`);
    lines.push(`Map: ${shareUrl}`);
    return lines.join('\n');
  }, [homestay, badgeLabel, phones, safeWebsite, shareUrl]);

  const enquiryMessage = useMemo(() => {
    const lines = [
      `Namaste! I would like to enquire about booking at ${homestay.name_en} (${homestay.region}).`,
      guestName.trim() ? `Name: ${guestName.trim()}` : null,
      checkIn ? `Check-in: ${checkIn}` : null,
      checkOut ? `Check-out: ${checkOut}` : null,
      `Guests: ${guests} | Rooms: ${roomsReq}`,
      note.trim() ? `Message: ${note.trim()}` : null,
      `Please share availability and details. Thank you!`,
    ].filter(Boolean);
    return lines.join('\n');
  }, [homestay.name_en, homestay.region, guestName, checkIn, checkOut, guests, roomsReq, note]);

  const wifiText = wifiLabel(homestay.wifi, homestay.wifi_fee);
  const hasDirectContact = phones.length > 0 || Boolean(homestay.email) || Boolean(safeWebsite) || Boolean(waDigits);

  return (
    <div className="bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 rounded-2xl shadow-2xl w-full sm:w-[360px] max-h-[68vh] sm:max-h-[78vh] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-3.5 pb-2.5 border-b border-stonehill-200/80 dark:border-forest-800">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap mb-1">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
                style={{ backgroundColor: badgeColor }}
              >
                <Home className="w-2.5 h-2.5" />
                {badgeLabel}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-stonehill-200/80 text-stonehill-700 dark:bg-forest-800 dark:text-forest-200">
                {homestay.region}
              </span>
              {homestay.elevation_m != null && (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-forest-50 text-forest-800 dark:bg-forest-950 dark:text-forest-200 border border-forest-200/70 dark:border-forest-700">
                  <Mountain className="w-2.5 h-2.5" /> {homestay.elevation_m.toLocaleString()} m
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-forest-950 dark:text-stonehill-50 leading-snug break-words">
              {homestay.name_en}
            </h3>
            {homestay.name_ne && (
              <p className="text-xs text-terracotta-600 dark:text-terracotta-400 font-medium">{homestay.name_ne}</p>
            )}
            {homestay.alt_name && (
              <p className="text-[11px] text-stonehill-500 dark:text-forest-300">Also known as: {homestay.alt_name}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 transition shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Tab Switcher */}
        <div className="mt-2.5 grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-stonehill-100 dark:bg-forest-950/70">
          <button
            onClick={() => setTab('details')}
            className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
              tab === 'details'
                ? 'bg-white dark:bg-forest-800 text-forest-950 dark:text-stonehill-50 shadow-sm'
                : 'text-stonehill-600 dark:text-forest-300'
            }`}
          >
            Details & Contact
          </button>
          <button
            onClick={() => setTab('enquire')}
            className={`py-1.5 rounded-lg text-[11px] font-semibold transition inline-flex items-center justify-center gap-1 ${
              tab === 'enquire'
                ? 'bg-[#B85D3B] text-white shadow-sm'
                : 'text-stonehill-600 dark:text-forest-300'
            }`}
          >
            <CalendarDays className="w-3 h-3" /> Book / Enquire
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
        {tab === 'details' ? (
          <>
            {/* Quick genuine facts / amenities chips */}
            {(homestay.operator || homestay.rooms || homestay.beds || wifiText || homestay.opening_hours || homestay.wheelchair || homestay.cuisine || homestay.check_in) && (
              <div className="flex flex-wrap gap-1.5">
                {homestay.rooms && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <BedDouble className="w-3 h-3 text-forest-700 dark:text-forest-300" /> {homestay.rooms} rooms
                  </span>
                )}
                {homestay.beds && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <BedDouble className="w-3 h-3 text-forest-700 dark:text-forest-300" /> {homestay.beds} capacity
                  </span>
                )}
                {wifiText && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] font-medium text-emerald-800 dark:text-emerald-200">
                    <Wifi className="w-3 h-3" /> {wifiText}
                  </span>
                )}
                {homestay.opening_hours && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <Clock className="w-3 h-3 text-forest-700 dark:text-forest-300" /> {homestay.opening_hours}
                  </span>
                )}
                {(homestay.check_in || homestay.check_out) && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <Clock className="w-3 h-3" /> {homestay.check_in ? `In ${homestay.check_in}` : ''}
                    {homestay.check_in && homestay.check_out ? ' · ' : ''}
                    {homestay.check_out ? `Out ${homestay.check_out}` : ''}
                  </span>
                )}
                {homestay.cuisine && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[10px] font-medium text-amber-900 dark:text-amber-200">
                    <Utensils className="w-3 h-3" /> {homestay.cuisine}
                  </span>
                )}
                {homestay.wheelchair && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <Accessibility className="w-3 h-3" /> Wheelchair: {homestay.wheelchair}
                  </span>
                )}
                {homestay.operator && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 text-[10px] font-medium">
                    <User className="w-3 h-3 text-forest-700 dark:text-forest-300" /> Host: {homestay.operator}
                  </span>
                )}
              </div>
            )}

            {/* Description / Note */}
            {(homestay.description || homestay.note) && (
              <p className="text-[11px] leading-relaxed text-forest-900 dark:text-stonehill-200 bg-stonehill-50 dark:bg-forest-950/50 p-2.5 rounded-xl border border-stonehill-200/80 dark:border-forest-800">
                {homestay.description || homestay.note}
              </p>
            )}

            {/* Address & Coords */}
            <div className="space-y-1.5 text-stonehill-700 dark:text-forest-200">
              {homestay.address && (
                <p className="flex items-start gap-1.5 leading-snug text-[11px]">
                  <MapPin className="w-3.5 h-3.5 text-stonehill-400 shrink-0 mt-0.5" />
                  <span>{homestay.address}</span>
                </p>
              )}
              <p className="text-[10px] font-mono text-stonehill-500 dark:text-forest-400 pl-5">
                {homestay.lat.toFixed(5)}°N, {homestay.lng.toFixed(5)}°E
              </p>
            </div>

            {/* Direct Contact Section */}
            <div className="p-2.5 rounded-xl bg-forest-50/70 dark:bg-forest-950/70 border border-forest-200/80 dark:border-forest-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-forest-800 dark:text-forest-300">
                  Property Contact
                </span>
                <button
                  onClick={() => copyText(fullContactText, 'all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-forest-800 border border-forest-200 dark:border-forest-700 text-[10px] font-semibold text-forest-800 dark:text-forest-100 hover:bg-forest-100 transition"
                >
                  {copiedKey === 'all' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'all' ? 'Copied!' : 'Copy Contact'}
                </button>
              </div>

              {phones.length > 0 ? (
                <div className="space-y-1.5">
                  {phones.map((ph, idx) => (
                    <div key={ph} className="flex items-center justify-between gap-2 bg-white dark:bg-forest-900 rounded-lg px-2.5 py-1.5 border border-stonehill-200 dark:border-forest-800">
                      <a
                        href={`tel:${ph.replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-forest-950 dark:text-stonehill-50 hover:underline truncate"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        {ph}
                      </a>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => copyText(ph, `ph-${idx}`)}
                          className="p-1 rounded hover:bg-stonehill-100 dark:hover:bg-forest-800 text-stonehill-600 dark:text-forest-300"
                          title="Copy phone number"
                        >
                          {copiedKey === `ph-${idx}` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        {toWhatsAppDigits(ph) && (
                          <a
                            href={`https://wa.me/${toWhatsAppDigits(ph)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                            title="WhatsApp host"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {homestay.email && (
                <div className="flex items-center justify-between gap-2 bg-white dark:bg-forest-900 rounded-lg px-2.5 py-1.5 border border-stonehill-200 dark:border-forest-800">
                  <a
                    href={`mailto:${homestay.email}`}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-forest-950 dark:text-stonehill-50 hover:underline truncate"
                  >
                    <Mail className="w-3.5 h-3.5 text-forest-700 shrink-0" />
                    <span className="truncate">{homestay.email}</span>
                  </a>
                  <button
                    onClick={() => copyText(homestay.email!, 'email')}
                    className="p-1 rounded hover:bg-stonehill-100 dark:hover:bg-forest-800 text-stonehill-600 dark:text-forest-300 shrink-0"
                    title="Copy email"
                  >
                    {copiedKey === 'email' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {(safeWebsite || safeSocial) && (
                <div className="flex flex-wrap gap-1.5">
                  {safeWebsite && (
                    <a
                      href={safeWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-forest-900 border border-stonehill-200 dark:border-forest-800 text-[11px] font-semibold text-forest-800 dark:text-forest-200 hover:border-forest-500"
                    >
                      <ExternalLink className="w-3 h-3" /> Website
                    </a>
                  )}
                  {safeSocial && (
                    <a
                      href={safeSocial}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-forest-900 border border-stonehill-200 dark:border-forest-800 text-[11px] font-semibold text-forest-800 dark:text-forest-200 hover:border-forest-500"
                    >
                      <ExternalLink className="w-3 h-3" /> Social Page
                    </a>
                  )}
                </div>
              )}

              {!hasDirectContact && (
                <p className="text-[11px] text-stonehill-500 dark:text-forest-400 leading-snug">
                  No phone, email, or website is listed on OpenStreetMap yet. Use <strong>Copy Contact</strong> to share the exact location details.
                </p>
              )}
            </div>
          </>
        ) : (
          /* BOOK / ENQUIRE TAB (Direct to host — zero commission) */
          <div className="space-y-2.5">
            <p className="text-[11px] text-stonehill-600 dark:text-forest-300 leading-snug">
              Send a direct booking enquiry to <strong>{homestay.name_en}</strong> — zero fees, zero middlemen.
            </p>

            <div>
              <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Your Name</label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Tenzing Sherpa"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Check-in</label>
                <input
                  type="date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none text-[11px]"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Check-out</label>
                <input
                  type="date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none text-[11px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={guests}
                  onChange={(e) => setGuests(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Rooms</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={roomsReq}
                  onChange={(e) => setRoomsReq(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-semibold text-stonehill-600 dark:text-forest-300 block mb-1">Note (optional)</label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Meals, pickup, mountain view request..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600 text-xs"
              />
            </div>

            {/* Direct Enquiry Actions */}
            <div className="space-y-1.5 pt-1">
              {waDigits && (
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(enquiryMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" /> Send Enquiry on WhatsApp
                </a>
              )}
              {homestay.email && (
                <a
                  href={`mailto:${homestay.email}?subject=${encodeURIComponent(`Booking Enquiry: ${homestay.name_en}`)}&body=${encodeURIComponent(enquiryMessage)}`}
                  className="w-full py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" /> Email Property
                </a>
              )}
              {phones[0] && (
                <a
                  href={`tel:${phones[0].replace(/[^\d+]/g, '')}`}
                  className="w-full py-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 text-forest-950 dark:text-stonehill-50 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" /> Call {phones[0]}
                </a>
              )}
              {safeWebsite && (
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 text-forest-950 dark:text-stonehill-50 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Visit Website to Book
                </a>
              )}
              <button
                onClick={() => copyText(enquiryMessage, 'msg')}
                className="w-full py-2 rounded-xl border border-forest-600/30 bg-white dark:bg-forest-950 hover:bg-forest-50 dark:hover:bg-forest-800 text-forest-900 dark:text-stonehill-100 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {copiedKey === 'msg' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'msg' ? 'Enquiry Message Copied!' : 'Copy Enquiry Message'}
              </button>
              {!hasDirectContact && (
                <p className="text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-2 leading-snug">
                  No direct phone, email, or website is mapped on OpenStreetMap for this property yet. You can copy this enquiry message or check its OpenStreetMap record below.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions & Honest Attribution */}
      <div className="px-4 py-2.5 border-t border-stonehill-200 dark:border-forest-800 bg-stonehill-50/80 dark:bg-forest-950/60 space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onNavigateTo(homestay)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold shadow-sm"
          >
            <Navigation className="w-3.5 h-3.5" /> Directions
          </button>
          <button
            onClick={() => copyText(fullContactText, 'footer')}
            className="px-3 py-2 rounded-xl bg-white hover:bg-stonehill-100 dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-forest-900 dark:text-stonehill-100 text-xs font-semibold inline-flex items-center gap-1"
            title="Copy property contact & details"
          >
            {copiedKey === 'footer' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === 'footer' ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={() => copyText(shareUrl, 'share')}
            className="p-2 rounded-xl bg-white hover:bg-stonehill-100 dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-forest-900 dark:text-stonehill-100"
            title="Copy map link"
            aria-label="Copy map link"
          >
            {copiedKey === 'share' ? <Check className="w-4 h-4 text-emerald-600" /> : <ExternalLink className="w-4 h-4" />}
          </button>
        </div>

        <p className="text-[9px] text-stonehill-500 dark:text-forest-400 flex items-center justify-between gap-2">
          <span>OpenStreetMap (community-mapped, ODbL 1.0) · Elev: Terrarium DEM</span>
          {safeOsmUrl && (
            <a href={safeOsmUrl} target="_blank" rel="noopener noreferrer" className="underline shrink-0">
              OSM ↗
            </a>
          )}
        </p>
      </div>
    </div>
  );
};
