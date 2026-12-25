import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, LogOut, ShieldCheck, Users, XCircle, ClipboardList } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('pahma_admin_token'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'overview' | 'contributions' | 'datasets' | 'users' | 'audit'>('overview');

  const [overview, setOverview] = useState<any>(null);
  const [contribs, setContribs] = useState<any[]>([]);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  const authFetch = async (path: string, opts: RequestInit = {}) => {
    const r = await fetch(`${API}${path}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers as any),
      },
    });
    if (!r.ok) {
      const txt = await r.text();
      throw new Error(`${r.status}: ${txt}`);
    }
    return r.json();
  };

  const loadAll = async () => {
    if (!token) return;
    try {
      const [ov, ct, ds, al] = await Promise.all([
        authFetch('/admin/overview'),
        authFetch('/admin/contributions'),
        authFetch('/datasets'),
        authFetch('/admin/audit-logs'),
      ]);
      setOverview(ov);
      setContribs(ct.items || []);
      setDatasets(ds.items || []);
      setLogs(al.items || []);
      authFetch('/admin/users').then((u) => setUsers(u.items || [])).catch(() => {});
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!r.ok) throw new Error('Invalid credentials');
      const data = await r.json();
      if (!['owner', 'admin', 'verifier'].includes(data.user.role)) {
        throw new Error('Owner, Admin, or Verifier role required.');
      }
      localStorage.setItem('pahma_admin_token', data.access_token);
      setToken(data.access_token);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#F4F1EA]">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-forest-100 p-6 space-y-4">
          <div>
            <h1 className="text-lg font-bold text-forest-800">PAHMA Admin Console</h1>
            <p className="text-xs text-stone-500">पहाडी मानचित्र · Dataset Verification & Moderation</p>
          </div>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Admin email"
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
          {err && <p className="text-xs text-rose-600">{err}</p>}
          <button className="w-full py-2.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-sm font-semibold">
            Sign In to Admin
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F1EA]">
      <header className="bg-forest-800 text-white px-6 py-3 flex items-center justify-between shadow">
        <div>
          <h1 className="font-bold text-base tracking-wide">PAHMA Admin <span className="text-amber-300 font-normal text-xs ml-1">पहाडी मानचित्र</span></h1>
          <p className="text-[11px] text-forest-100/80">Verification, Contribution Moderation & Audit Logs</p>
        </div>
        <button
          onClick={() => {
            localStorage.removeItem('pahma_admin_token');
            setToken(null);
          }}
          className="flex items-center gap-1.5 text-xs bg-forest-700 hover:bg-forest-600 px-3 py-1.5 rounded-lg"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'overview', label: 'Overview', icon: ShieldCheck },
            { id: 'contributions', label: `Moderation (${contribs.filter((c) => c.status === 'pending').length})`, icon: CheckCircle2 },
            { id: 'datasets', label: 'Datasets', icon: Database },
            { id: 'users', label: 'Users', icon: Users },
            { id: 'audit', label: 'Audit Logs', icon: ClipboardList },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as any)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                tab === id ? 'bg-forest-700 text-white shadow' : 'bg-white text-forest-800 border border-stone-200 hover:bg-forest-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {tab === 'overview' && overview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {Object.entries(overview.counts).map(([k, v]) => (
                <div key={k} className="bg-white p-4 rounded-xl border border-stone-200 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider text-stone-500">{k.replace(/_/g, ' ')}</span>
                  <p className="text-2xl font-bold text-forest-800 mt-1">{String(v)}</p>
                </div>
              ))}
            </div>
            <div className="bg-white p-4 rounded-xl border border-stone-200 text-xs space-y-1">
              <p><strong>Database Dialect:</strong> {overview.database.dialect} {overview.database.postgis_enabled ? `(PostGIS ${overview.database.postgis_version})` : '(PostGIS migration ready: database/migrations/001_initial_postgis.sql)'}</p>
              <p><strong>Verified Places:</strong> {overview.verified_places} / {overview.counts.places}</p>
            </div>
          </div>
        )}

        {tab === 'contributions' && (
          <div className="space-y-2.5">
            {contribs.length === 0 ? (
              <div className="bg-white p-6 rounded-xl text-sm text-stone-500">No community contributions yet.</div>
            ) : (
              contribs.map((c) => (
                <div key={c.id} className="bg-white p-4 rounded-xl border border-stone-200 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-sm">{c.title_en} {c.title_ne && <span className="text-terracotta-600 font-normal">({c.title_ne})</span>}</p>
                    <p className="text-xs text-stone-500">{c.category} · {c.region} · Status: <strong>{c.status}</strong></p>
                    {c.source_note && <p className="text-xs text-stone-600 mt-1">Source: {c.source_note}</p>}
                  </div>
                  {c.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        onClick={async () => {
                          await authFetch(`/admin/contributions/${c.id}/review`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'approved', review_note: 'Verified in Admin Console' }),
                          });
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        onClick={async () => {
                          await authFetch(`/admin/contributions/${c.id}/review`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'rejected', review_note: 'Insufficient provenance' }),
                          });
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'datasets' && (
          <div className="space-y-2.5">
            {datasets.map((d) => (
              <div key={d.id} className="bg-white p-4 rounded-xl border border-stone-200 flex items-center justify-between gap-4">
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-sm">{d.name}</p>
                  <p className="text-stone-600">Source: {d.source} · Licence: {d.licence} · v{d.version}</p>
                  <p className="text-stone-500">Status: <strong>{d.verification_status}</strong> · {d.feature_count} features · {d.collection_date}</p>
                </div>
                <button
                  onClick={async () => {
                    await authFetch(`/admin/datasets/${d.id}/verify`, {
                      method: 'POST',
                      body: JSON.stringify({ verification_status: 'verified', notes: 'Approved by admin' }),
                    });
                    loadAll();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-forest-700 text-white text-xs font-semibold shrink-0"
                >
                  Mark Verified
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-forest-50 text-left">
                <tr>
                  <th className="p-3">Email</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Role</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t">
                    <td className="p-3 font-mono">{u.email}</td>
                    <td className="p-3">{u.display_name}</td>
                    <td className="p-3">
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          await authFetch(`/admin/users/${u.id}/role`, {
                            method: 'PATCH',
                            body: JSON.stringify({ role: e.target.value }),
                          });
                          loadAll();
                        }}
                        className="border rounded px-2 py-1 text-xs"
                      >
                        <option value="user">user</option>
                        <option value="contributor">contributor</option>
                        <option value="verifier">verifier</option>
                        <option value="admin">admin</option>
                        <option value="owner">owner</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'audit' && (
          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-forest-50 text-left">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Entity</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t">
                    <td className="p-3 font-mono text-[10px]">{l.created_at}</td>
                    <td className="p-3">{l.actor_email || 'system'}</td>
                    <td className="p-3 font-mono text-forest-700">{l.action}</td>
                    <td className="p-3 font-mono">{l.entity_type}#{l.entity_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
