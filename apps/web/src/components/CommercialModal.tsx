import React, { useState } from 'react';
import {
  Building2,
  Check,
  Code2,
  Copy,
  Mail,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

interface Props {
  initialTab?: 'plans' | 'list' | 'embed';
  centerLat: number;
  centerLng: number;
  centerZoom: number;
  prefillPlaceName?: string;
  onClose: () => void;
}

const PLANS = [
  {
    id: 'community',
    name: 'Community Explorer',
    price: 'Free',
    period: 'forever',
    tagline: 'For locals, hikers, students & OSM mappers',
    features: [
      'Explore Darjeeling, Kalimpong, Sikkim, Siliguri & Dooars',
      'Live Valhalla navigation + elevation profiles',
      '3D Terrarium terrain, hillshade & contours',
      'GIS drawing + GeoJSON / KML / GPX exchange',
      'Offline regional map viewing (PWA)',
    ],
    cta: 'Current Plan',
    highlighted: false,
  },
  {
    id: 'partner',
    name: 'Tourism & Taxi Partner',
    price: '₹499',
    period: '/month (proposed)',
    tagline: 'For homestays, tea tours, cafes & fleet operators',
    features: [
      'Verified business pin with zero booking commission',
      'Direct WhatsApp & phone CTA + route-from-NJP/IXB badge',
      'Embeddable interactive map widget for your website',
      'Shareable WhatsApp trip & fare quote sheets',
      'Priority Nepali + English place name indexing',
    ],
    cta: 'Request Partner Slot',
    highlighted: true,
  },
  {
    id: 'enterprise',
    name: 'Tea Estate & GIS Pro',
    price: '₹2,499',
    period: '/month (proposed)',
    tagline: 'For tea gardens, estates, NGOs & municipalities',
    features: [
      'Private PostGIS layers & role-based team verification',
      'Parcel area, slope, aspect & watershed PDF reports',
      'QGIS-compatible OGC GeoPackage (.gpkg) exports',
      'Dataset versioning, provenance & audit logs',
      'Dedicated API / custom white-label map deployment',
    ],
    cta: 'Contact for Pilot',
    highlighted: false,
  },
];

export const CommercialModal: React.FC<Props> = ({
  initialTab = 'plans',
  centerLat,
  centerLng,
  centerZoom,
  prefillPlaceName = '',
  onClose,
}) => {
  const [tab, setTab] = useState<'plans' | 'list' | 'embed'>(initialTab);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  // Listing / Partner request form
  const [bizName, setBizName] = useState(prefillPlaceName);
  const [bizType, setBizType] = useState('homestay');
  const [region, setRegion] = useState('Darjeeling');
  const [contact, setContact] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);

  // Embed generator config
  const [embedLat, setEmbedLat] = useState(centerLat.toFixed(5));
  const [embedLng, setEmbedLng] = useState(centerLng.toFixed(5));
  const [embedZoom, setEmbedZoom] = useState(String(Math.round(centerZoom)));
  const [embedLabel, setEmbedLabel] = useState(prefillPlaceName || 'Tukvar Valley, Darjeeling');
  const [embedHeight, setEmbedHeight] = useState('380');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pahma-web.vercel.app';
  const embedSrc = `${origin}/?lat=${encodeURIComponent(embedLat)}&lng=${encodeURIComponent(embedLng)}&z=${encodeURIComponent(embedZoom)}&embed=1&label=${encodeURIComponent(embedLabel)}`;
  const iframeSnippet = `<iframe src="${embedSrc}" width="100%" height="${embedHeight}" style="border:0;border-radius:12px;" loading="lazy" title="${embedLabel} — PAHMA Map"></iframe>`;

  const handleCopyEmbed = () => {
    navigator.clipboard?.writeText(iframeSnippet).catch(() => {});
    setCopiedEmbed(true);
    setTimeout(() => setCopiedEmbed(false), 2000);
  };

  const handleMailtoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`PAHMA Partner / Listing Request: ${bizName}`);
    const body = encodeURIComponent(
      `Business / Place: ${bizName}\nCategory: ${bizType}\nRegion: ${region}\nCoordinates: ${centerLat.toFixed(5)}, ${centerLng.toFixed(5)}\nContact / Phone / WhatsApp: ${contact}\nNotes: ${notes}\n\nSubmitted via ${origin}`
    );
    window.open(`mailto:shiwathr@gmail.com?subject=${subject}&body=${body}`, '_blank');
    setSubmitted(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-forest-950/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-forest-900 border border-forest-700/20 dark:border-forest-600/30 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden topo-pattern">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stonehill-200 dark:border-forest-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-terracotta-600" />
              PAHMA Commercial & Partner Hub
            </h2>
            <p className="text-xs text-stonehill-600 dark:text-forest-300">
              Built on open-source OSM data. Sustainable local revenue without commission lock-in.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex gap-2 border-b border-stonehill-200 dark:border-forest-800 bg-stonehill-50/70 dark:bg-forest-950/40">
          {[
            { id: 'plans', label: 'Plans & Licensing', icon: Sparkles },
            { id: 'list', label: 'List / Claim a Place', icon: Building2 },
            { id: 'embed', label: 'Embed Widget', icon: Code2 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition ${
                tab === id
                  ? 'border-forest-700 text-forest-800 dark:border-forest-300 dark:text-forest-100'
                  : 'border-transparent text-stonehill-500 hover:text-forest-800 dark:hover:text-forest-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'plans' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {PLANS.map((plan) => (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-4 flex flex-col justify-between border ${
                      plan.highlighted
                        ? 'bg-forest-800 text-white border-forest-700 shadow-lg'
                        : 'bg-stonehill-50/90 dark:bg-forest-950/60 border-stonehill-200 dark:border-forest-800 text-forest-950 dark:text-stonehill-100'
                    }`}
                  >
                    <div>
                      {plan.highlighted && (
                        <span className="inline-block mb-2 px-2 py-0.5 rounded-full bg-terracotta-600 text-white text-[10px] font-bold uppercase tracking-wider">
                          Best Local ROI
                        </span>
                      )}
                      <h3 className="text-sm font-bold">{plan.name}</h3>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-2xl font-extrabold font-mono">{plan.price}</span>
                        <span className={`text-[11px] ${plan.highlighted ? 'text-forest-200' : 'text-stonehill-500'}`}>
                          {plan.period}
                        </span>
                      </div>
                      <p className={`text-[11px] mt-1 ${plan.highlighted ? 'text-forest-100/90' : 'text-stonehill-600 dark:text-forest-300'}`}>
                        {plan.tagline}
                      </p>
                      <ul className="mt-3 space-y-1.5 text-[11px]">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-start gap-1.5">
                            <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${plan.highlighted ? 'text-emerald-300' : 'text-forest-700 dark:text-forest-400'}`} />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      onClick={() => (plan.id === 'community' ? onClose() : setTab('list'))}
                      className={`mt-4 w-full py-2 rounded-xl text-xs font-semibold transition ${
                        plan.highlighted
                          ? 'bg-stonehill-50 text-forest-900 hover:bg-forest-100'
                          : 'bg-forest-700 hover:bg-forest-800 text-white'
                      }`}
                    >
                      {plan.cta}
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-stonehill-500 dark:text-forest-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Pricing shown reflects proposed commercial launch tiers. Core OpenStreetMap data always remains open under ODbL 1.0; revenue funds hosting, verification, and private B2B GIS workflows.
              </p>
            </div>
          )}

          {tab === 'list' && (
            <form onSubmit={handleMailtoSubmit} className="max-w-lg mx-auto space-y-3">
              <div className="p-3 rounded-xl bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 text-xs text-forest-900 dark:text-forest-100">
                List your homestay, tea estate tour, local taxi fleet, cafe, or trek service on PAHMA. Map center coordinates are attached automatically:{' '}
                <span className="font-mono font-semibold">{centerLat.toFixed(5)}, {centerLng.toFixed(5)}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold block mb-1">Place / Business Name *</label>
                  <input
                    required
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder="e.g. Tukvar Heritage Homestay"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold block mb-1">Category</label>
                  <select
                    value={bizType}
                    onChange={(e) => setBizType(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none"
                  >
                    <option value="homestay">Homestay / Hotel</option>
                    <option value="tea_tour">Tea Estate / Factory Tour</option>
                    <option value="taxi">Local Taxi / Transport</option>
                    <option value="trek">Trekking / Guide Service</option>
                    <option value="cafe">Cafe / Restaurant</option>
                    <option value="estate_gis">Tea Estate / Municipal GIS</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold block mb-1">Region</label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none"
                  >
                    <option>Darjeeling</option>
                    <option>Tukvar Valley</option>
                    <option>Kalimpong</option>
                    <option>Sikkim</option>
                    <option>Siliguri</option>
                    <option>Dooars</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold block mb-1">Phone / WhatsApp / Email *</label>
                  <input
                    required
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="+91 ... or email"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold block mb-1">Nepali Name, Hours, or Verification Note</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share local name, directions landmark, or GIS needs..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Mail className="w-3.5 h-3.5" /> Open Verification Request Email (shiwathr@gmail.com)
              </button>
              {submitted && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 text-center">
                  Email draft opened with coordinates & listing details. Every submission is manually verified before earning a Verified badge.
                </p>
              )}
            </form>
          )}

          {tab === 'embed' && (
            <div className="space-y-4">
              <p className="text-xs text-stonehill-600 dark:text-forest-300">
                Drop a fast, zero-API-key interactive PAHMA map on any hotel, tea estate, school, or tourism website. Powered by OpenStreetMap & live directions.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  <label className="text-[10px] font-semibold text-stonehill-500 block mb-1">Pin Label</label>
                  <input value={embedLabel} onChange={(e) => setEmbedLabel(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700" />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-stonehill-500 block mb-1">Latitude</label>
                  <input value={embedLat} onChange={(e) => setEmbedLat(e.target.value)} className="w-full px-2 py-1.5 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700" />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-stonehill-500 block mb-1">Longitude</label>
                  <input value={embedLng} onChange={(e) => setEmbedLng(e.target.value)} className="w-full px-2 py-1.5 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700" />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-stonehill-500 block mb-1">Zoom / Height (px)</label>
                  <div className="flex gap-1">
                    <input value={embedZoom} onChange={(e) => setEmbedZoom(e.target.value)} className="w-1/2 px-2 py-1.5 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700" />
                    <input value={embedHeight} onChange={(e) => setEmbedHeight(e.target.value)} className="w-1/2 px-2 py-1.5 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700" />
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-forest-950 text-forest-100 p-3 font-mono text-[11px] break-all flex items-start justify-between gap-2">
                <code>{iframeSnippet}</code>
                <button
                  onClick={handleCopyEmbed}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-600 text-white text-[11px] font-sans font-semibold"
                >
                  {copiedEmbed ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedEmbed ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="rounded-xl overflow-hidden border border-stonehill-200 dark:border-forest-800 bg-stonehill-100 dark:bg-forest-950 p-2">
                <div className="flex items-center justify-between text-[10px] text-stonehill-500 mb-1.5 px-1">
                  <span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-terracotta-600" /> Embed Preview URL</span>
                  <a href={embedSrc} target="_blank" rel="noreferrer" className="underline text-forest-700 dark:text-forest-300">
                    Open preview in new tab
                  </a>
                </div>
                <iframe src={embedSrc} className="w-full h-56 rounded-lg border-0 bg-white" title="PAHMA Embed Preview" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
