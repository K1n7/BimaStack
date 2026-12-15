// AI-03: lets a member or a client's HR contact ask for a person to look again at a decision about them,
// and shows the answer once there is one.
import { useState } from 'react';
import { Badge, Button, Dialog, TextArea } from '../ui';
import { useLedger, useSession } from '../app/ledger';
import { requestReview } from '../domain/commands';
import { can } from '../domain/permissions';
import type { ReviewRequest } from '../domain/types';
import { date } from '../lib/format';

export const reviewsOf = (reviews: Record<string, ReviewRequest>, subject: Pick<ReviewRequest['subject'], 'type' | 'id'>) =>
  Object.values(reviews).filter((r) => r.subject.type === subject.type && r.subject.id === subject.id).sort((a, b) => b.raisedAt.localeCompare(a.raisedAt));

export function ReviewRequestButton({ subject, what }: { subject: ReviewRequest['subject']; what: string }) {
  const s = useLedger();
  const { actor, run } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!can(actor.role, 'review.request')) return null;
  const latest = reviewsOf(s.reviews, subject)[0];
  if (latest?.status === 'open') return <Badge tone="info" icon="clock">Review asked for {date(latest.raisedAt)}</Badge>;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => { setReason(''); setOpen(true); }}>{latest ? 'Ask again' : 'Ask for a review'}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Ask for a person to review this"
        description={`Someone at the insurer will look again at ${what} and answer here. Decisions about cover and claims are made by people; computer checks only point things out.`}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={reason.trim().length < 10} onClick={() => { if (run((st, a, t) => requestReview(st, a, subject, reason, t), 'Review requested')) setOpen(false); }}>Send</Button></>}>
        <TextArea label="What should they look at?" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} hint="A sentence or two is enough. Do not include medical details you have not already shared." />
      </Dialog>
    </>
  );
}

/** The answer to the latest closed review of something, for the person who asked. */
export function ReviewAnswer({ subject }: { subject: Pick<ReviewRequest['subject'], 'type' | 'id'> }) {
  const s = useLedger();
  const latest = reviewsOf(s.reviews, subject)[0];
  if (!latest || latest.status !== 'closed') return null;
  return <p className="hint review-answer"><strong>Reviewed {date(latest.closedAt)}: {latest.outcome === 'changed' ? 'the decision was changed' : 'the decision stands'}.</strong> {latest.response}</p>;
}
