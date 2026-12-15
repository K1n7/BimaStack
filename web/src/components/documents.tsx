// Download buttons for debit notes, credit notes and receipts. The PDF is drawn in the browser;
// nothing leaves the device. Whoever can see a note or receipt on screen can download it.
import { Button } from '../ui';
import { useLedger, useSession } from '../app/ledger';
import { noteDocument, receiptDocument, documentFileName, type BillingDoc } from '../domain/documents';
import type { State } from '../domain/ledger';
import { renderBillingPdf } from '../lib/billing-pdf';
import { downloadPdf } from '../lib/pdf';
import { todayIso } from '../lib/format';

export type DocRef = { kind: 'note' | 'receipt'; id: string };

/** The most documents one bundle will hold, so a click never freezes the page. */
export const BUNDLE_LIMIT = 200;

const build = (s: State, ref: DocRef): BillingDoc => ref.kind === 'note' ? noteDocument(s, ref.id, todayIso()) : receiptDocument(s, ref.id);

function useDownload() {
  const s = useLedger();
  const { actor, toast } = useSession();
  return (refs: DocRef[], filename?: string) => {
    try {
      const docs = refs.slice(0, BUNDLE_LIMIT).map((r) => build(s, r));
      if (!docs.length) return;
      downloadPdf(renderBillingPdf(docs, { generatedBy: actor.name, now: new Date() }), filename ?? documentFileName(docs[0]));
    } catch (e) {
      toast({ tone: 'danger', title: 'Could not make the PDF', body: e instanceof Error ? e.message : String(e) });
    }
  };
}

/** A small button that downloads one note or receipt. */
export function DownloadDoc({ kind, id }: DocRef) {
  const download = useDownload();
  return <Button size="sm" variant="ghost" aria-label={`Download ${id} as PDF`} title={`Download ${id} as PDF`} onClick={() => download([{ kind, id }])}>PDF</Button>;
}

/** Downloads every listed document as one PDF, one per page. */
export function DownloadAll({ refs, filename, noun }: { refs: DocRef[]; filename: string; noun: string }) {
  const download = useDownload();
  const n = Math.min(refs.length, BUNDLE_LIMIT);
  return (
    <Button variant="secondary" icon="export" disabled={!refs.length} onClick={() => download(refs, filename)}
      title={refs.length > BUNDLE_LIMIT ? `The first ${BUNDLE_LIMIT} of ${refs.length}. Narrow the list to get the rest.` : undefined}>
      Download {n === refs.length ? `${n} ${noun}` : `first ${n} ${noun}`}
    </Button>
  );
}
