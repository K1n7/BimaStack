import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SessionProvider, useSession } from './app/ledger';
import { Shell } from './app/Shell';
import { allowed, homeFor } from './app/nav';
import { NotAllowed } from './components/common';
import type { ReactNode } from 'react';
import { UnderwriterHome, ManagementHome } from './pages/Home';
import { QuotesPage, QuoteDetail, NewQuote } from './pages/Quotes';
import { PoliciesPage } from './pages/Policies';
import { PolicyDetail } from './pages/PolicyDetail';
import { MembersPage } from './pages/Members';
import { EndorsementsPage } from './pages/Endorsements';
import { RenewalsPage, RenewalWorkbench } from './pages/Renewals';
import { PricingPage } from './pages/Pricing';
import { DuplicatesPage } from './pages/Duplicates';
import { AiPage } from './pages/Ai';
import { GuidePage } from './pages/Guide';
import { ReversalsPage, RequestReversal } from './pages/Reversals';
import { ApprovalsPage } from './pages/Approvals';
import { PortfolioPage } from './pages/Portfolio';
import { ClaimsPage, ClaimDetail, FraudPage } from './pages/Claims';
import { EligibilityPage } from './pages/Eligibility';
import { ReceiptsPage, NotesPage, CommissionPage } from './pages/Finance';
import { FailsafeSettings } from './pages/Settings';
import { AuditPage, PointInTime } from './pages/Audit';
import { HrScheme, HrMembers, HrRequests, HrInvoices } from './pages/portals/Hr';
import { MyCover, MyClaims } from './pages/portals/Customer';
import { ProviderSubmit, ProviderClaims } from './pages/portals/Provider';
import { IntermediaryBook } from './pages/portals/Intermediary';
import { SearchPage } from './pages/Search';

function Guard({ children }: { children: ReactNode }) {
  const { persona } = useSession();
  const loc = useLocation();
  return allowed(persona.role, loc.pathname) ? <>{children}</> : <NotAllowed />;
}

function Home() {
  const { persona } = useSession();
  if (persona.role === 'underwriter') return <UnderwriterHome />;
  if (persona.role === 'management') return <ManagementHome />;
  return <Navigate to={homeFor(persona.role)} replace />;
}

function RootRedirect() {
  const { persona } = useSession();
  return <Navigate to={homeFor(persona.role)} replace />;
}

const g = (el: ReactNode) => <Guard>{el}</Guard>;

export function App() {
  return (
    <HashRouter>
      <SessionProvider>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<RootRedirect />} />
            <Route path="home" element={g(<Home />)} />
            <Route path="search" element={g(<SearchPage />)} />
            <Route path="quotes" element={g(<QuotesPage />)} />
            <Route path="quotes/new" element={g(<NewQuote />)} />
            <Route path="quotes/:id" element={g(<QuoteDetail />)} />
            <Route path="policies" element={g(<PoliciesPage />)} />
            <Route path="policies/:id" element={g(<PolicyDetail />)} />
            <Route path="members" element={g(<MembersPage />)} />
            <Route path="members/duplicates" element={g(<DuplicatesPage />)} />
            <Route path="members/:id" element={g(<MembersPage />)} />
            <Route path="endorsements" element={g(<EndorsementsPage />)} />
            <Route path="pricing" element={g(<PricingPage />)} />
            <Route path="renewals" element={g(<RenewalsPage />)} />
            <Route path="renewals/:id" element={g(<RenewalWorkbench />)} />
            <Route path="reversals" element={g(<ReversalsPage />)} />
            <Route path="reversals/new" element={g(<RequestReversal />)} />
            <Route path="approvals" element={g(<ApprovalsPage />)} />
            <Route path="portfolio" element={g(<PortfolioPage />)} />
            <Route path="fraud" element={g(<FraudPage />)} />
            <Route path="claims" element={g(<ClaimsPage />)} />
            <Route path="claims/:id" element={g(<ClaimDetail />)} />
            <Route path="eligibility" element={g(<EligibilityPage />)} />
            <Route path="receipts" element={g(<ReceiptsPage />)} />
            <Route path="notes" element={g(<NotesPage />)} />
            <Route path="commission" element={g(<CommissionPage />)} />
            <Route path="settings/failsafe" element={g(<FailsafeSettings />)} />
            <Route path="settings/ai" element={g(<AiPage />)} />
            <Route path="settings/guide" element={g(<GuidePage />)} />
            <Route path="audit" element={g(<AuditPage />)} />
            <Route path="audit/point-in-time" element={g(<PointInTime />)} />
            <Route path="my-scheme" element={g(<HrScheme />)} />
            <Route path="my-scheme/members" element={g(<HrMembers />)} />
            <Route path="my-scheme/requests" element={g(<HrRequests />)} />
            <Route path="my-scheme/invoices" element={g(<HrInvoices />)} />
            <Route path="my-cover" element={g(<MyCover />)} />
            <Route path="my-cover/claims" element={g(<MyClaims />)} />
            <Route path="provider/submit" element={g(<ProviderSubmit />)} />
            <Route path="provider/claims" element={g(<ProviderClaims />)} />
            <Route path="book" element={g(<IntermediaryBook />)} />
            <Route path="*" element={<RootRedirect />} />
          </Route>
        </Routes>
      </SessionProvider>
    </HashRouter>
  );
}
