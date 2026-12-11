// Small pieces shared by many screens.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, StatusChip, Badge } from '../ui';
import type { Endorsement, LifecycleStatus, Member, Scheme, Claim } from '../domain/types';
import { displayStatus } from '../domain/analytics';
import { kes } from '../lib/format';

export function SchemeChip({ scheme, now, size }: { scheme: Scheme; now: number; size?: 'sm' | 'md' }) {
  const st = displayStatus(scheme, now);
  return <StatusChip status={st} endsAt={st === 'failsafe' ? scheme.failsafe?.endsAt : undefined} now={now} size={size}
    label={st === 'failsafe' && scheme.failsafe?.kind === 'renewal' ? 'Live · failsafe (renewal)' : st === 'failsafe' && scheme.failsafe?.kind === 'attribution' ? 'Live · failsafe (attribution)' : undefined} />;
}

export function RecordChip({ rec, now, size }: { rec: Member | Endorsement; now: number; size?: 'sm' | 'md' }) {
  return <StatusChip status={rec.status as LifecycleStatus} endsAt={rec.status === 'failsafe' ? rec.failsafe?.endsAt : undefined} now={now} size={size} />;
}

const CLAIM_TONE: Record<Claim['status'], { tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; label: string }> = {
  received: { tone: 'info', label: 'Received' },
  in_review: { tone: 'warning', label: 'In review' },
  investigation: { tone: 'danger', label: 'Investigation' },
  approved: { tone: 'success', label: 'Approved' },
  partial: { tone: 'success', label: 'Partly approved' },
  declined: { tone: 'neutral', label: 'Declined' },
  paid: { tone: 'success', label: 'Paid' },
};
export function ClaimBadge({ claim }: { claim: Claim }) {
  const t = CLAIM_TONE[claim.status];
  return <Badge tone={claim.referredTo ? 'warning' : t.tone}>{claim.referredTo ? 'With management' : t.label}</Badge>;
}

export function BandBadge({ score }: { score: number }) {
  if (score >= 50) return <Badge tone="danger" icon="alert-octagon">High · {score}</Badge>;
  if (score >= 20) return <Badge tone="warning" icon="alert">Medium · {score}</Badge>;
  if (score > 0) return <Badge tone="neutral">Low · {score}</Badge>;
  return <span className="muted">—</span>;
}

export function Money({ value, signed }: { value: number; signed?: boolean }) {
  return <span className="num">{signed && value > 0 ? '+' : signed && value < 0 ? '−' : ''}{kes(Math.abs(value))}</span>;
}

export function IdLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="id-link">{children}</Link>;
}

export function NotAllowed({ what = 'this page' }: { what?: string }) {
  return <div className="page"><EmptyState icon="lock" title="Not available to your role" description={`Your role cannot open ${what}. Switch user from the menu to see it from another seat.`} /></div>;
}

export function NotFound({ what = 'record' }: { what?: string }) {
  return <div className="page"><EmptyState icon="search" title={`No ${what} found`} description="Check the reference and try again." /></div>;
}

export function Grid({ children, cols = 4 }: { children: ReactNode; cols?: number }) {
  return <div className="grid" style={{ ['--cols' as string]: cols }}>{children}</div>;
}

export function TwoCol({ main, rail }: { main: ReactNode; rail: ReactNode }) {
  return <div className="two-col"><div className="two-col__main">{main}</div><aside className="two-col__rail">{rail}</aside></div>;
}

export function Stack({ children, gap = 6 }: { children: ReactNode; gap?: number }) {
  return <div className="stack" style={{ gap: `var(--space-${gap})` }}>{children}</div>;
}

export function Row({ children, between, wrap }: { children: ReactNode; between?: boolean; wrap?: boolean }) {
  return <div className={`row ${between ? 'row--between' : ''} ${wrap ? 'row--wrap' : ''}`}>{children}</div>;
}

export function planNames(s: Scheme): string {
  const n: Record<string, string> = { ESS: 'Essential', STD: 'Standard', CMP: 'Comprehensive' };
  return [...new Set(s.categories.map((c) => n[c.plan]))].join(', ');
}

export const relationLabel = (r: Member['relation']) => ({ principal: 'Principal', spouse: 'Spouse', child: 'Child' }[r]);
export const endorsementLabel = (t: Endorsement['type']) => ({ member_add: 'Member addition', member_delete: 'Member deletion', category_move: 'Category move', premium_adjustment: 'Premium adjustment', plan_change: 'Plan change' }[t]);
