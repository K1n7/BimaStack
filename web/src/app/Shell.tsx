import { useMemo, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Dialog, EnvBanner, IconButton, Logo, SearchField, SideNav, Badge } from '../ui';
import { PERSONAS, ROLES } from '../domain/permissions';
import { NAV, homeFor, type Counts } from './nav';
import { store, useLedger, useNow, useSession } from './ledger';
import { initials } from '../lib/format';
import { displayStatus } from '../domain/analytics';
import { findDuplicates } from '../domain/duplicates';
import { customerPersona } from './scope';

export function Shell() {
  const s = useLedger();
  const now = useNow();
  const { persona, setPersona, theme, setTheme } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [switching, setSwitching] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [q, setQ] = useState('');
  const [resetting, setResetting] = useState(false);
  const role = persona.role;
  const name = role === 'customer' ? customerPersona(s).name : persona.name;

  const counts = useMemo<Counts>(() => ({
    failsafe: Object.values(s.schemes).filter((x) => x.status === 'failsafe').length,
    reversals: Object.values(s.reversals).filter((r) => r.status === 'pending').length,
    approvals: Object.values(s.approvals).filter((a) => a.status === 'pending' && a.kind !== 'member_request').length + (s.pendingConfig ? 1 : 0) + (s.pendingGuide ? 1 : 0),
    renewals: Object.values(s.schemes).filter((x) => displayStatus(x, now) === 'renewal' && (role !== 'intermediary' || x.intermediaryId === persona.scope)).length,
    quotes: Object.values(s.quotes).filter((x) => x.status === 'pending').length,
    claimsOpen: Object.values(s.claims).filter((c) => ['received', 'in_review', 'investigation'].includes(c.status)).length,
    flags: Object.values(s.claims).filter((c) => c.hits.length && ['received', 'in_review', 'investigation'].includes(c.status)).length,
    receipts: Object.values(s.receipts).filter((r) => r.status !== 'matched').length,
    requests: Object.values(s.approvals).filter((a) => a.kind === 'member_request' && a.status === 'pending').length,
    duplicates: ['underwriter', 'claims', 'management'].includes(role) ? findDuplicates(s, new Date(now).toISOString().slice(0, 10)).length : 0,
    reviews: Object.values(s.reviews).filter((r) => r.status === 'open').length,
    guide: s.pendingGuide ? 1 : 0,
  }), [s, now, role, persona.scope]);

  const sections = NAV[role].map((sec) => ({
    title: sec.title,
    items: sec.items.map((it) => ({ id: it.id, label: it.label, icon: it.icon, href: '#' + it.path, count: it.count?.(counts) })),
  }));
  const all = NAV[role].flatMap((x) => x.items);
  const active = [...all].sort((a, b) => b.path.length - a.path.length).find((it) => loc.pathname === it.path || loc.pathname.startsWith(it.path + '/'))?.id;
  const canSearch = ['underwriter', 'claims', 'finance', 'management', 'auditor'].includes(role);

  const search = (e: FormEvent) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); };

  return (
    <div className={`app ${menuOpen ? 'is-menu-open' : ''}`}>
      <div className="app__env">
        <EnvBanner label="Demo" action={{ label: 'Reset demo data', onClick: () => setResetting(true) }}>
          Synthetic data only. No real person, scheme or provider is shown, and nothing leaves this browser.
        </EnvBanner>
      </div>
      <aside className="app__side" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMenuOpen(false); }}>
        <div className="app__brand"><Logo size={28} /></div>
        <SideNav
          label="Main"
          account={{ name, detail: role === 'customer' ? 'Member' : persona.title, initials: initials(name) }}
          onAccountClick={() => setSwitching(true)}
          sections={sections}
          activeId={active}
          onNavigate={(id) => { const it = all.find((x) => x.id === id); if (it) nav(it.path); }}
          footer={
            <div className="app__foot">
              <Button variant="ghost" size="sm" icon="users" onClick={() => setSwitching(true)}>Switch user</Button>
              <IconButton icon={theme === 'dark' ? 'lightbulb' : 'lightbulb'} label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />
            </div>
          }
        />
      </aside>
      <div className="app__main">
        <header className="bs-topbar app__top">
          <span className="app__menu"><IconButton icon="grid" label="Menu" onClick={() => setMenuOpen(!menuOpen)} /></span>
          {canSearch ? (
            <form onSubmit={search} className="bs-topbar__search" role="search">
              <SearchField placeholder="Search, or ask: claims at Ziwa last month" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
          ) : <span className="app__scope">{ROLES[role].label} portal</span>}
          <div className="bs-topbar__actions">
            <Badge tone="neutral">{ROLES[role].label}</Badge>
          </div>
        </header>
        <main className="app__content" id="main"><Outlet /></main>
      </div>

      <Dialog open={switching} onClose={() => setSwitching(false)} title="Switch user" size="lg"
        description="Each person sees only what their role allows. Switch to try the same record from another seat."
        footer={<Button variant="secondary" onClick={() => setSwitching(false)}>Close</Button>}>
        {(['Staff', 'Client', 'Partner'] as const).map((tier) => (
          <div key={tier} className="persona-group">
            <h3 className="type-label muted">{tier}</h3>
            <div className="persona-grid">
              {PERSONAS.filter((p) => ROLES[p.role].tier === tier).map((p) => {
                const label = p.role === 'customer' ? customerPersona(s).name : p.name;
                return (
                  <button key={p.id} type="button" className={`persona ${p.id === persona.id ? 'is-current' : ''}`}
                    onClick={() => { setPersona(p.id); setSwitching(false); nav(homeFor(p.role)); }}>
                    <span className="persona__avatar" aria-hidden>{initials(label)}</span>
                    <span><span className="persona__name">{label}</span><span className="persona__role">{ROLES[p.role].label} · {p.role === 'customer' ? customerPersona(s).scheme : p.title}</span></span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </Dialog>

      <Dialog open={resetting} onClose={() => setResetting(false)} tone="danger" title="Reset the demo data?" size="sm"
        description="This clears every change made in this browser and rebuilds the synthetic book, dated from now."
        footer={<><Button variant="secondary" onClick={() => setResetting(false)}>Keep my changes</Button><Button variant="danger" onClick={() => { store.reset(); setResetting(false); nav(homeFor(role)); }}>Reset data</Button></>} />
    </div>
  );
}
