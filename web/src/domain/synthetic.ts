// Synthetic data generator. Every scheme, person, provider and amount here is made up.
// A fixed seed gives the same book every time; dates are laid out relative to the moment of seeding.
import type { LedgerEvent, State, CommissionEntry } from './ledger';
import type {
  Category, Claim, DebitNote, Endorsement, Intermediary, Member, PlanCode, Provider,
  Quote, Receipt, Relation, ReversalRequest, Approval, Scheme, Sex, BenefitHead, CensusLine, AiRecord, ReviewRequest,
} from './types';
import { annualRate, ageAt, rateCensus, fmt } from './rating';
import { evaluateClaim } from './fraud';
import { format } from './ids';
import { DEFAULT_WINDOWS } from './failsafe';
import { GUIDE } from './underwriting';

const DAY = 86_400_000;
const HOUR = 3_600_000;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FEMALE = ['Achieng', 'Wanjiku', 'Akinyi', 'Njeri', 'Wairimu', 'Chebet', 'Atieno', 'Mwende', 'Nafula', 'Kerubo', 'Zawadi', 'Amani', 'Halima', 'Neema', 'Imani', 'Jebet', 'Muthoni', 'Nyambura', 'Adhiambo', 'Faith', 'Grace', 'Mercy', 'Esther', 'Lilian', 'Joy', 'Fatuma', 'Mumbua', 'Wambui'];
const MALE = ['Otieno', 'Kamau', 'Kiprono', 'Mwangi', 'Ochieng', 'Mutua', 'Kibet', 'Onyango', 'Njoroge', 'Wekesa', 'Baraka', 'Juma', 'Omondi', 'Kipchoge', 'Musyoka', 'Hassan', 'Brian', 'Kevin', 'Dennis', 'Samuel', 'Peter', 'David', 'Collins', 'Victor', 'Moses', 'Ali', 'Tom', 'Felix'];
const SURNAMES = ['Otieno', 'Kamau', 'Wanjiru', 'Kiprotich', 'Mwangi', 'Ochieng', 'Mutua', 'Wafula', 'Njoroge', 'Wekesa', 'Achieng', 'Omondi', 'Cheruiyot', 'Musyoka', 'Hassan', 'Kariuki', 'Nyaga', 'Barasa', 'Odhiambo', 'Maina', 'Kilonzo', 'Rotich', 'Mohamed', 'Owino', 'Gitau', 'Langat', 'Nduta', 'Simiyu', 'Koech', 'Mburu'];

export const INTERMEDIARIES: Intermediary[] = [
  { id: 'INT-001', name: 'Amani Insurance Agency', kind: 'agency', commissionPct: 10 },
  { id: 'INT-002', name: 'Baraka Brokers', kind: 'broker', commissionPct: 12.5 },
  { id: 'INT-003', name: 'Pwani Brokers', kind: 'broker', commissionPct: 12.5 },
  { id: 'INT-000', name: 'Direct', kind: 'direct', commissionPct: 0 },
];

export const PROVIDERS: Provider[] = [
  { id: 'PRV-101', name: 'Mji Mpya Hospital', tier: 1, county: 'Nairobi' },
  { id: 'PRV-102', name: 'Kilele Medical Centre', tier: 2, county: 'Kiambu' },
  { id: 'PRV-103', name: 'Ufanisi Clinic', tier: 3, county: 'Nakuru' },
  { id: 'PRV-104', name: 'Bahari Hospital', tier: 1, county: 'Mombasa' },
  { id: 'PRV-105', name: 'Nyota Dental Clinic', tier: 3, county: 'Nairobi' },
  { id: 'PRV-106', name: 'Mwangaza Eye Centre', tier: 2, county: 'Nairobi' },
  { id: 'PRV-107', name: 'Ziwa Medical Centre', tier: 2, county: 'Kisumu' },
  { id: 'PRV-108', name: 'Mlimani Nursing Home', tier: 2, county: 'Nyeri' },
];

/** Stretches a 0–12 day draw into each benefit's reporting delay: outpatient up to 18 days, inpatient up to 60. */
const REPORTING_LAG: Record<BenefitHead, number> = { outpatient: 1.5, dental: 2.5, optical: 2.5, maternity: 4, inpatient: 5 };

/** Fixed schemes from the underwriter workspace design, then generated ones. */
const NAMED: [string, string, string, string][] = [
  ['Kilimani Dental Partners Ltd', 'Healthcare', 'Nairobi', 'INT-001'],
  ['Rift Valley Agro Co-op', 'Agriculture', 'Nakuru', 'INT-002'],
  ['Sunrise Logistics', 'Transport', 'Nairobi', 'INT-001'],
  ['Coastline Marine Supplies', 'Trade', 'Mombasa', 'INT-003'],
  ["Tumaini Women's Chama", 'Savings group', 'Kiambu', 'INT-000'],
  ['Nyeri Hardware & Timber', 'Trade', 'Nyeri', 'INT-002'],
  ['Lakeside Clinic Staff Scheme', 'Healthcare', 'Kisumu', 'INT-001'],
  ['Eldoret Bakers', 'Manufacturing', 'Uasin Gishu', 'INT-000'],
  ['Kitengela Auto Garage', 'Motor services', 'Kajiado', 'INT-002'],
];
const GENERATED: [string, string, string][] = [
  ['Thika Fresh Produce', 'Agriculture', 'Kiambu'], ['Machakos Print House', 'Printing', 'Machakos'],
  ['Kisumu Boda Riders Sacco', 'Transport', 'Kisumu'], ['Naivasha Flower Growers', 'Agriculture', 'Nakuru'],
  ['Meru Agrovet Supplies', 'Trade', 'Meru'], ['Malindi Beach Cottages', 'Hospitality', 'Kilifi'],
  ['Embu Pharmacy Group', 'Healthcare', 'Embu'], ['Kericho Tea Packers', 'Manufacturing', 'Kericho'],
  ['Narok Safari Camps', 'Hospitality', 'Narok'], ['Voi Transporters', 'Transport', 'Taita Taveta'],
  ['Kakamega Grain Millers', 'Manufacturing', 'Kakamega'], ['Kitale Dairy Co-op', 'Agriculture', 'Trans Nzoia'],
  ['Lamu Dhow Builders', 'Manufacturing', 'Lamu'], ['Nanyuki Outfitters', 'Trade', 'Laikipia'],
  ['Ruiru Steel Works', 'Manufacturing', 'Kiambu'], ['Westlands Design Studio', 'Professional services', 'Nairobi'],
  ['Karen Montessori School', 'Education', 'Nairobi'], ['Athi River Cement Hauliers', 'Transport', 'Machakos'],
  ['Mlolongo Packaging', 'Manufacturing', 'Machakos'], ['Kilifi Cashew Growers', 'Agriculture', 'Kilifi'],
  ['Homa Bay Fish Traders', 'Trade', 'Homa Bay'], ['Isiolo Livestock Traders', 'Agriculture', 'Isiolo'],
  ["Murang'a Avocado Packers", 'Agriculture', "Murang'a"], ['Kisii Soapstone Crafts', 'Manufacturing', 'Kisii'],
  ['Nandi Tea Growers', 'Agriculture', 'Nandi'], ['Bungoma Hauliers', 'Transport', 'Bungoma'],
  ['Kajiado Builders', 'Construction', 'Kajiado'], ['Garissa Water Services', 'Utilities', 'Garissa'],
  ['Busia Cross-Border Traders', 'Trade', 'Busia'], ['Ngong Road Motors', 'Motor services', 'Nairobi'],
  ['Nyahururu Hardware', 'Trade', 'Laikipia'],
];

const DIAGNOSES: Record<BenefitHead, [string, string, number][]> = {
  outpatient: [['J06.9', 'Upper respiratory infection', 3_200], ['A09', 'Gastroenteritis', 3_800], ['B54', 'Malaria', 4_100], ['I10', 'Hypertension review', 5_200], ['E11.9', 'Type 2 diabetes review', 6_400], ['M54.5', 'Low back pain', 4_600], ['N39.0', 'Urinary tract infection', 3_900], ['J45.9', 'Asthma review', 4_800]],
  inpatient: [['K35.8', 'Appendicitis', 185_000], ['A01.0', 'Typhoid fever', 68_000], ['J18.9', 'Pneumonia', 92_000], ['B50.9', 'Severe malaria', 74_000], ['S82.2', 'Fracture of tibia', 210_000]],
  maternity: [['O80', 'Normal delivery', 65_000], ['O82', 'Caesarean delivery', 145_000]],
  dental: [['K02.1', 'Dental caries: filling', 6_500], ['K04.0', 'Root canal', 14_000]],
  optical: [['H52.1', 'Myopia: lenses', 11_000], ['H52.4', 'Presbyopia: lenses', 9_500]],
};

export interface Seeded { genesis: State; history: LedgerEvent[] }

export const SYSTEM = { name: 'BimaStack system', role: 'management' as const };

export function seed(seedValue = 20261210, anchorMs = Date.now()): Seeded {
  const rnd = mulberry32(seedValue);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const iso = (ms: number) => new Date(ms).toISOString();
  const date = (ms: number) => iso(ms).slice(0, 10);
  const nowIso = iso(anchorMs);
  const today = date(anchorMs);
  const counters: Record<string, number> = { quote: 180, policy: 400, member: 118_000, claim: 77_000, endorsement: 400, reversal: 20, approval: 5, debit: 1000, credit: 20, receipt: 4400, commission: 0, ai: 0, review: 0 };
  const next = (kind: keyof typeof counters, at = nowIso, segment?: string) => format(kind as never, ++counters[kind], at, segment);

  const schemes: Record<string, Scheme> = {};
  const members: Record<string, Member> = {};
  const claims: Record<string, Claim> = {};
  const notes: Record<string, DebitNote> = {};
  const receipts: Record<string, Receipt> = {};
  const endorsements: Record<string, Endorsement> = {};
  const quotes: Record<string, Quote> = {};
  const reversals: Record<string, ReversalRequest> = {};
  const approvals: Record<string, Approval> = {};
  const commission: CommissionEntry[] = [];
  const history: LedgerEvent[] = [];
  const intermediaries = Object.fromEntries(INTERMEDIARIES.map((i) => [i.id, i]));
  const providers = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));
  const usedPhones: string[] = [];

  const person = (sex: Sex) => `${pick(sex === 'F' ? FEMALE : MALE)} ${pick(SURNAMES)}`;
  const dobForAge = (age: number, ref: number) => date(ref - (age * 365.25 + int(0, 360)) * DAY);
  const log = (e: Omit<LedgerEvent, 'seq' | 'id' | 'history'>) => history.push({ ...e, seq: 0, id: '', history: true });
  const UWS = ['Achieng Otieno', 'Peter Kamau'];

  const all = [...NAMED.map(([n, ind, c, i]) => ({ n, ind, c, i })), ...GENERATED.map(([n, ind, c]) => ({ n, ind, c, i: pick(['INT-001', 'INT-002', 'INT-003', 'INT-000', 'INT-001']) }))];

  all.forEach((s, idx) => {
    // Inception spread over the past year; a few bound in the last 12 hours sit in failsafe.
    const inFailsafe = idx === 0 || idx === 3 || idx === 12 || idx === 19;
    const daysAgo = inFailsafe ? 0 : idx === 2 ? 300 : idx === 5 ? 340 : idx === 8 ? 330 : int(20, 355);
    const boundMs = inFailsafe ? anchorMs - int(1, 10) * HOUR - int(0, 50) * 60_000 : anchorMs - daysAgo * DAY;
    const start = inFailsafe ? today : date(anchorMs - daysAgo * DAY);
    const end = date(Date.parse(start) + 364 * DAY);
    const principals = idx === 4 ? 4 : idx < 9 ? int(6, 28) : Math.max(3, Math.round(Math.exp(rnd() * 3.3)));
    const segment = principals < 5 ? 'Micro' : 'SME';
    const plans: PlanCode[] = principals > 15 ? ['STD', 'CMP'] : [pick(['ESS', 'STD', 'STD', 'CMP'] as PlanCode[])];
    const categories: Category[] = plans.length === 2
      ? [{ id: 'CAT-A', name: 'Staff', plan: plans[0] }, { id: 'CAT-B', name: 'Management', plan: plans[1] }]
      : [{ id: 'CAT-A', name: 'All staff', plan: plans[0] }];
    const id = next('policy', iso(boundMs), segment === 'Micro' ? 'MIC' : 'SME');
    const uw = idx % 3 === 2 ? UWS[1] : UWS[0];
    const discountPct = pick([0, 0, 0, 5, 7.5, 10]);
    const scheme: Scheme = {
      id, name: s.n, segment, industry: s.ind, county: s.c, intermediaryId: s.i, underwriter: uw,
      categories, startDate: start, endDate: end, status: 'live', discountPct, loadingPct: 0,
    };
    if (inFailsafe) scheme.failsafe = { kind: 'scheme_bound', startedAt: iso(boundMs), endsAt: iso(boundMs + 12 * HOUR), by: uw };
    scheme.status = inFailsafe ? 'failsafe' : 'live';
    if (idx === 17) scheme.status = 'suspended';
    if (idx === 23) { scheme.status = 'lapsed'; }
    schemes[id] = scheme;

    // Members: working-age principals, dependants by a family-size distribution.
    for (let p = 0; p < principals; p++) {
      const sex: Sex = rnd() < 0.48 ? 'F' : 'M';
      const age = int(22, 58);
      const pid = next('member');
      const cat = categories.length === 2 && rnd() < 0.2 ? 'CAT-B' : 'CAT-A';
      const surname = pick(SURNAMES);
      const fam: Member[] = [];
      const phone = `07${int(10, 99)} ${int(100, 999)} ${int(100, 999)}`;
      fam.push({ id: pid, schemeId: id, principalId: pid, relation: 'principal', name: `${pick(sex === 'F' ? FEMALE : MALE)} ${surname}`, sex, dob: dobForAge(age, Date.parse(start)), categoryId: cat, entryDate: start, startDate: start, status: scheme.status === 'lapsed' ? 'lapsed' : 'live', phone, declaredConditions: rnd() < 0.08 ? [pick(['Hypertension', 'Type 2 diabetes', 'Asthma'])] : [] });
      usedPhones.push(phone);
      const kids = age > 26 ? pick([0, 0, 1, 1, 2, 2, 3]) : pick([0, 0, 1]);
      if (age > 25 && rnd() < 0.62) {
        const ssex: Sex = sex === 'F' ? 'M' : 'F';
        fam.push({ id: next('member'), schemeId: id, principalId: pid, relation: 'spouse', name: `${pick(ssex === 'F' ? FEMALE : MALE)} ${surname}`, sex: ssex, dob: dobForAge(age + int(-5, 5), Date.parse(start)), categoryId: cat, entryDate: start, startDate: start, status: 'live', declaredConditions: [] });
      }
      for (let k = 0; k < kids; k++) {
        const ksex: Sex = rnd() < 0.5 ? 'F' : 'M';
        fam.push({ id: next('member'), schemeId: id, principalId: pid, relation: 'child', name: `${pick(ksex === 'F' ? FEMALE : MALE)} ${surname}`, sex: ksex, dob: dobForAge(int(0, Math.min(17, age - 20)), Date.parse(start)), categoryId: cat, entryDate: start, startDate: start, status: 'live', declaredConditions: [] });
      }
      for (const m of fam) {
        if (scheme.status === 'failsafe') { m.status = 'failsafe'; m.failsafe = scheme.failsafe; }
        if (scheme.status === 'lapsed' || scheme.status === 'suspended') m.status = scheme.status;
        members[m.id] = m;
      }
    }

    // Planted: an ineligible child above the maximum dependant age (R-19) on Nyeri Hardware & Timber.
    if (idx === 5) {
      const p = Object.values(members).find((m) => m.schemeId === id && m.relation === 'principal')!;
      const kid: Member = { id: next('member'), schemeId: id, principalId: p.id, relation: 'child', name: `${pick(MALE)} ${p.name.split(' ')[1]}`, sex: 'M', dob: dobForAge(26, anchorMs), categoryId: p.categoryId, entryDate: start, startDate: start, status: 'live', declaredConditions: [] };
      members[kid.id] = kid;
    }
    // Planted: two unrelated families share one phone number (R-20) on Kisumu Boda Riders Sacco.
    if (idx === 11) {
      const ps = Object.values(members).filter((m) => m.schemeId === id && m.relation === 'principal');
      if (ps.length > 1) ps[1].phone = ps[0].phone;
    }

    // Planted for the duplicate check (DQ-01). Copies keep sex and relationship, and the premium below is worked
    // out after them, so the book stays consistent. No random numbers are drawn, so nothing else moves.
    const principalsOf = (sid: string) => Object.values(members).filter((m) => m.schemeId === sid && m.relation === 'principal');
    const schemeAt = (k: number) => Object.values(schemes)[k];
    // The same person covered on two schemes at once: a second job, or a leaver never removed.
    if (idx === 14 && schemeAt(2)) {
      const src = principalsOf(schemeAt(2).id)[1], dst = principalsOf(id).find((m) => m.sex === src?.sex);
      if (src && dst) { dst.name = src.name; dst.dob = src.dob; }
    }
    // The same person entered twice on one scheme, with a slip in the first name.
    if (idx === 9) {
      const [p0, p1] = principalsOf(id);
      if (p0 && p1) {
        const [first, ...rest] = p0.name.split(' ');
        const slip = first.length > 3 ? first.slice(0, 1) + first[2] + first[1] + first.slice(3) : first;
        p1.name = [slip, ...rest].join(' '); p1.dob = p0.dob; p1.sex = p0.sex;
      }
    }
    // The same person on two schemes, with day and month swapped in one date of birth.
    if (idx === 20 && schemeAt(6)) {
      const src = principalsOf(schemeAt(6).id).find((m) => +m.dob.slice(8) <= 12 && m.dob.slice(8) !== m.dob.slice(5, 7));
      const dst = principalsOf(id).find((m) => m.sex === src?.sex);
      if (src && dst) { dst.name = src.name; dst.dob = `${src.dob.slice(0, 4)}-${src.dob.slice(8)}-${src.dob.slice(5, 7)}`; }
    }

    const schemeMembers = Object.values(members).filter((m) => m.schemeId === id);
    const premium = schemePremiumOf(scheme, schemeMembers);
    log({ at: iso(boundMs), actor: { name: uw, role: 'underwriter' }, type: 'scheme_bound', subject: { type: 'scheme', id, label: s.n }, schemeId: id, summary: `Bound ${s.n} with ${schemeMembers.length} lives at KES ${fmt(premium)} a year.` });
    if (!inFailsafe) log({ at: iso(boundMs + 12 * HOUR), actor: SYSTEM, type: 'failsafe_promoted', subject: { type: 'scheme', id, label: s.n }, schemeId: id, summary: `${s.n} turned fully live when its 12-hour window ended.` });

    // Debit note for the annual premium; most are paid.
    const dn: DebitNote = { id: next('debit', iso(boundMs)), schemeId: id, kind: 'debit', amount: premium, date: start, dueDate: date(Date.parse(start) + 30 * DAY), reason: 'New business: annual premium', paid: 0 };
    notes[dn.id] = dn;
    if (!inFailsafe && idx !== 17) {
      const paid = idx % 7 === 4 ? Math.round(premium * 0.5) : premium;
      dn.paid = paid;
      const r: Receipt = { id: next('receipt'), date: date(Date.parse(start) + int(3, 25) * DAY), amount: paid, narration: `MPESA PAYBILL ${s.n.toUpperCase().slice(0, 18)} ${dn.id}`, payer: s.n, status: 'matched', allocations: [{ noteId: dn.id, amount: paid }] };
      receipts[r.id] = r;
      const int0 = intermediaries[s.i];
      if (int0.commissionPct > 0) commission.push({ id: `COM-${String(++counters.commission).padStart(6, '0')}`, intermediaryId: s.i, schemeId: id, date: r.date, amount: Math.round(paid * int0.commissionPct / 100), kind: 'earned', note: `${int0.commissionPct}% of KES ${fmt(paid)} received` });
    }

    // Claims: frequency by age band, severity by benefit head.
    if (!inFailsafe) {
      const exposureDays = Math.min(364, Math.max(0, Math.round((anchorMs - Date.parse(start)) / DAY)));
      for (const m of schemeMembers) {
        const age = ageAt(m.dob, today);
        const lambda = (age < 6 ? 2.2 : age > 45 ? 1.9 : 1.15) * exposureDays / 365 * (idx === 6 ? 1.7 : idx === 13 || idx === 14 ? 0.7 : 1);
        const n = poisson(lambda, rnd);
        const plan = categories.find((c) => c.id === m.categoryId)!.plan;
        for (let k = 0; k < n; k++) {
          const r = rnd();
          let benefit: BenefitHead = r < 0.9 ? 'outpatient' : r < 0.935 ? 'inpatient' : r < 0.97 ? 'dental' : 'optical';
          if (plan === 'ESS' && (benefit === 'dental' || benefit === 'optical')) benefit = 'outpatient';
          if (m.relation !== 'child' && m.sex === 'F' && age < 42 && plan !== 'ESS' && rnd() < 0.04 && exposureDays > 300) benefit = 'maternity';
          const [code, dx, mean] = pick(DIAGNOSES[benefit]);
          const base = Math.round(mean * Math.exp((rnd() - 0.5) * 0.6) / 10) * 10;
          const svcMs = Date.parse(start) + int(1, Math.max(1, exposureDays - 1)) * DAY;
          const service = date(svcMs);
          // Reporting delay by benefit: smart-card outpatient arrives within days, inpatient bills take weeks.
          const sub = iso(svcMs + Math.round(int(0, 12) * REPORTING_LAG[benefit]) * DAY + int(8, 17) * HOUR);
          const prov = benefit === 'dental' ? 'PRV-105' : benefit === 'optical' ? 'PRV-106' : pick(PROVIDERS.slice(0, 4).concat(PROVIDERS.slice(6)).map((p) => p.id));
          // Service intensity: Ziwa Medical Centre bills more per outpatient visit than its peers for the same
          // diagnoses. Each bill matches its agreed tariff, so no claim rule fires; only benchmarking shows it.
          const tariff = prov === 'PRV-107' && benefit === 'outpatient' ? Math.round(base * 1.12 / 10) * 10 : base;
          const recent = Date.parse(sub) > anchorMs - 9 * DAY;
          const c: Claim = {
            id: next('claim'), schemeId: id, memberId: m.id, providerId: prov, benefit, serviceDate: service, submittedAt: sub,
            icd10: code, diagnosis: dx, billed: tariff, tariff, invoiceNo: `INV-${int(10000, 99999)}`, status: recent ? 'received' : 'paid', hits: [], score: 0,
          };
          // A claim that would reach us after today has not been reported yet: it is the IBNR the reserve estimates.
          if (Date.parse(sub) > anchorMs) continue;
          if (!recent) { c.approved = tariff; c.decidedBy = 'Brian Kiprono'; c.decidedAt = iso(Date.parse(c.submittedAt) + 2 * DAY); }
          claims[c.id] = c;
        }
      }
    }
  });

  // Planted fraud patterns on open claims, so the claims queue has real flags to work.
  const open = () => Object.values(claims).filter((c) => c.status === 'received');
  const liveMembers = Object.values(members).filter((m) => schemes[m.schemeId].status === 'live' && m.relation === 'principal');
  const plant = (base: Partial<Claim>, m: Member, pattern: string) => {
    const c: Claim = {
      id: next('claim'), schemeId: m.schemeId, memberId: m.id, providerId: 'PRV-101', benefit: 'outpatient', serviceDate: date(anchorMs - 3 * DAY),
      submittedAt: iso(anchorMs - 2 * DAY + int(1, 6) * HOUR), icd10: 'J06.9', diagnosis: 'Upper respiratory infection', billed: 3_400, tariff: 3_400,
      invoiceNo: `INV-${int(10000, 99999)}`, status: 'received', hits: [], score: 0, planted: pattern, ...base,
    };
    claims[c.id] = c; return c;
  };
  // Exact duplicate (R-01).
  const d0 = plant({}, liveMembers[3], 'duplicate');
  plant({ invoiceNo: d0.invoiceNo, submittedAt: iso(Date.parse(d0.submittedAt) + 5 * HOUR) }, liveMembers[3], 'duplicate');
  // Card sharing: same day, Nairobi and Mombasa (R-07).
  plant({ providerId: 'PRV-101', serviceDate: date(anchorMs - 4 * DAY), billed: 4_200, tariff: 4_200, diagnosis: 'Malaria', icd10: 'B54' }, liveMembers[8], 'card_sharing');
  plant({ providerId: 'PRV-104', serviceDate: date(anchorMs - 4 * DAY), billed: 5_100, tariff: 5_100, diagnosis: 'Gastroenteritis', icd10: 'A09' }, liveMembers[8], 'card_sharing');
  // Visit frequency (R-08).
  for (let k = 0; k < 7; k++) plant({ providerId: 'PRV-102', serviceDate: date(anchorMs - (k * 3 + 2) * DAY), submittedAt: iso(anchorMs - (k * 3 + 1) * DAY), billed: 3_600, tariff: 3_600, status: k < 5 ? 'paid' : 'received', approved: k < 5 ? 3_600 : undefined }, liveMembers[14], 'frequency');
  // Tariff exceedance, upcoding provider (R-13).
  for (const k of [20, 22, 27]) plant({ providerId: 'PRV-107', billed: 7_900 + k * 10, tariff: 4_800, diagnosis: 'Hypertension review', icd10: 'I10' }, liveMembers[k], 'upcoding');
  // Inpatient claim with limit pressure (R-05).
  plant({ benefit: 'inpatient', billed: 640_000, tariff: 640_000, providerId: 'PRV-101', icd10: 'S82.2', diagnosis: 'Fracture of tibia with surgery' }, Object.values(members).find((m) => m.relation === 'principal' && schemes[m.schemeId].categories[0].plan === 'ESS' && schemes[m.schemeId].status === 'live')!, 'limit');
  // Ineligible dependant claim (R-19).
  const oldKid = Object.values(members).find((m) => m.relation === 'child' && ageAt(m.dob, today) > 24);
  if (oldKid) plant({ providerId: 'PRV-108', billed: 4_400, tariff: 4_400 }, oldKid, 'ineligible_dependant');

  // Mid-term endorsements: historical and live, two still in their 6-hour windows.
  const live = Object.values(schemes).filter((s) => s.status === 'live');
  const endorse = (s: Scheme, type: Endorsement['type'], minutesAgo: number, inWindow: boolean) => {
    const at = anchorMs - minutesAgo * 60_000;
    const eff = date(at);
    let memberIds: string[] = [];
    let delta = 0, basis = '';
    const details: Record<string, string> = {};
    if (type === 'member_add') {
      const p = Object.values(members).find((m) => m.schemeId === s.id && m.relation === 'principal')!;
      const sex: Sex = rnd() < 0.5 ? 'F' : 'M';
      const m: Member = { id: next('member', iso(at)), schemeId: s.id, principalId: '', relation: 'principal', name: person(sex), sex, dob: dobForAge(int(23, 44), at), categoryId: p.categoryId, entryDate: eff, startDate: eff, status: inWindow ? 'failsafe' : 'live', declaredConditions: [] };
      m.principalId = m.id;
      if (inWindow) m.failsafe = { kind: 'member_add', startedAt: iso(at), endsAt: iso(at + 6 * HOUR), by: s.underwriter };
      members[m.id] = m; memberIds = [m.id];
      const plan = s.categories.find((c) => c.id === m.categoryId)!.plan;
      const annual = annualRate(plan, 'principal', ageAt(m.dob, eff));
      const days = Math.round((Date.parse(s.endDate) - Date.parse(eff)) / DAY) + 1;
      delta = Math.round(annual * days / 365); basis = `${days} days of KES ${fmt(annual)} a year, pro rata.`;
      details.member = m.name;
    } else {
      const victims = Object.values(members).filter((m) => m.schemeId === s.id && m.relation === 'principal' && m.status === 'live');
      const m = victims[victims.length - 1];
      memberIds = [m.id]; m.endDate = eff; m.status = inWindow ? 'failsafe' : 'cancelled';
      if (inWindow) m.failsafe = { kind: 'member_delete', startedAt: iso(at), endsAt: iso(at + 6 * HOUR), by: s.underwriter };
      const plan = s.categories.find((c) => c.id === m.categoryId)!.plan;
      const annual = annualRate(plan, 'principal', ageAt(m.dob, s.startDate));
      const days = Math.round((Date.parse(s.endDate) - Date.parse(eff)) / DAY);
      const paid = Object.values(claims).filter((c) => c.memberId === m.id && c.status === 'paid').reduce((a, c) => a + (c.approved ?? 0), 0);
      const gross = Math.round(annual * days / 365 * 0.85);
      delta = -Math.max(0, gross - paid);
      basis = `${days} unexpired days, less 15% retained, less KES ${fmt(paid)} claims paid.`;
      details.member = m.name;
    }
    const e: Endorsement = { id: next('endorsement', iso(at)), schemeId: s.id, type, memberIds, effectiveDate: eff, premiumDelta: delta, basis, status: inWindow ? 'failsafe' : 'live', createdBy: s.underwriter, createdAt: iso(at), details };
    if (inWindow) e.failsafe = { kind: type as 'member_add', startedAt: iso(at), endsAt: iso(at + 6 * HOUR), by: s.underwriter };
    endorsements[e.id] = e;
    const note: DebitNote = { id: next(delta >= 0 ? 'debit' : 'credit', iso(at)), schemeId: s.id, kind: delta >= 0 ? 'debit' : 'credit', amount: Math.abs(delta), date: eff, dueDate: date(at + 30 * DAY), reason: `${type === 'member_add' ? 'Member addition' : 'Member deletion'} ${e.id}`, sourceId: e.id, paid: 0 };
    notes[note.id] = note;
    log({ at: iso(at), actor: { name: s.underwriter, role: 'underwriter' }, type: type === 'member_add' ? 'member_added' : 'member_deleted', subject: { type: 'endorsement', id: e.id, label: s.name }, schemeId: s.id, summary: `${type === 'member_add' ? 'Added' : 'Deleted'} ${details.member} on ${s.name}; ${delta >= 0 ? 'debit' : 'refund'} KES ${fmt(Math.abs(delta))}.` });
  };
  endorse(live[2], 'member_add', 60 * 24 * 40, false);
  endorse(live[5], 'member_delete', 60 * 24 * 22, false);
  endorse(live[7], 'member_add', 60 * 24 * 9, false);
  endorse(live[1], 'member_add', 95, true);
  endorse(live[9], 'member_delete', 250, true);

  // Planted anti-selection: a mid-term addition with an early large claim (R-16, AS-04) inside the inpatient waiting period (R-04).
  {
    const s = live[10];
    const at = anchorMs - 21 * DAY;
    const eff = date(at);
    const m: Member = { id: next('member', iso(at)), schemeId: s.id, principalId: '', relation: 'principal', name: person('M'), sex: 'M', dob: dobForAge(47, at), categoryId: s.categories[0].id, entryDate: eff, startDate: eff, status: 'live', declaredConditions: [] };
    m.principalId = m.id; members[m.id] = m;
    plant({ benefit: 'inpatient', billed: 212_000, tariff: 205_000, serviceDate: date(at + 12 * DAY), submittedAt: iso(anchorMs - 1 * DAY), icd10: 'K35.8', diagnosis: 'Appendicitis', providerId: 'PRV-108' }, m, 'early_claim');
  }

  // Score every open claim.
  const draft = { schemes, members, claims, providers } as unknown as State;
  for (const c of open()) {
    const r = evaluateClaim(draft, c);
    c.hits = r.hits; c.score = r.score;
    if (r.band === 'high') c.status = 'investigation'; else if (r.band === 'medium') c.status = 'in_review';
  }

  // Quotes: nine pending underwriting, some issued, one discount above mandate awaiting approval.
  const prospects = ['Ongata Rongai Bakery', 'Kiambu Coffee Roasters', 'Vihiga Weavers', 'Wote Honey Co-op', 'Mtwapa Fishing Gear', 'Kabarnet Hardware', 'Maralal Camel Dairy', 'Rongo Gold Traders', 'Siaya Brick Makers', 'Kangundo Tailors', 'Chuka Fruit Processors', 'Molo Potato Growers', 'Kapsabet Pharmacy', 'Taveta Sisal Works'];
  prospects.forEach((name, i) => {
    const at = anchorMs - int(1, 9) * DAY - int(0, 9) * HOUR;
    const startDate = date(anchorMs + int(3, 30) * DAY);
    const census: CensusLine[] = [];
    const n = int(4, 18);
    for (let p = 0; p < n; p++) {
      const sex: Sex = rnd() < 0.5 ? 'F' : 'M';
      const pi = census.length;
      census.push({ name: person(sex), relation: 'principal', sex, dob: dobForAge(int(22, 57), Date.parse(startDate)), family: pi });
      if (rnd() < 0.5) census.push({ name: person(sex === 'F' ? 'M' : 'F'), relation: 'spouse', sex: sex === 'F' ? 'M' : 'F', dob: dobForAge(int(24, 55), Date.parse(startDate)), family: pi });
      if (rnd() < 0.5) census.push({ name: person('F'), relation: 'child', sex: 'F', dob: dobForAge(int(1, 15), Date.parse(startDate)), family: pi });
    }
    const plan = pick(['ESS', 'STD', 'CMP'] as PlanCode[]);
    const discountPct = i === 0 ? 15 : pick([0, 0, 5, 10]);
    const r = rateCensus(census, plan, startDate, discountPct);
    const segment = n < 5 ? 'Micro' : 'SME';
    const q: Quote = {
      id: next('quote', iso(at), segment === 'Micro' ? 'MIC' : 'SME'), schemeName: name, segment, industry: pick(['Trade', 'Agriculture', 'Manufacturing', 'Hospitality']),
      county: pick(['Nairobi', 'Kiambu', 'Machakos', 'Nakuru', 'Kisumu', 'Mombasa']), intermediaryId: pick(['INT-001', 'INT-002', 'INT-003', 'INT-000']),
      plan, startDate, census, discountPct, loadingPct: 0, premium: r.net, status: i === 0 ? 'pending' : 'quoted', createdBy: i % 2 ? 'Peter Kamau' : 'Achieng Otieno', createdAt: iso(at),
    };
    if (i === 0) {
      const a: Approval = { id: next('approval', iso(at)), kind: 'discount', subjectId: q.id, summary: `${discountPct}% discount on ${name}, above the ${10}% underwriter mandate.`, amount: r.discount, requestedBy: q.createdBy, requestedAt: iso(at + HOUR), status: 'pending' };
      approvals[a.id] = a; q.approvalId = a.id;
    }
    quotes[q.id] = q;
    log({ at: q.createdAt, actor: { name: q.createdBy, role: 'underwriter' }, type: 'quote_created', subject: { type: 'quote', id: q.id, label: name }, summary: `Quoted ${name}: ${census.length} lives on ${plan === 'ESS' ? 'Essential' : plan === 'STD' ? 'Standard' : 'Comprehensive'}, KES ${fmt(r.net)} a year.` });
  });

  // Reversal requests: wrong intermediary on Sunrise Logistics (fully live), and an older approved one.
  const sunrise = Object.values(schemes).find((s) => s.name === 'Sunrise Logistics')!;
  const sunPrem = notes[Object.keys(notes).find((k) => notes[k].schemeId === sunrise.id)!].amount;
  const rq = anchorMs - 7 * HOUR;
  const rev: ReversalRequest = {
    id: next('reversal', iso(rq)), target: { type: 'scheme', id: sunrise.id }, schemeId: sunrise.id, reason: 'wrong_intermediary',
    note: 'Client appointed Baraka Brokers before inception; the appointment letter was filed late.', evidence: 'broker-appointment-letter.pdf',
    correctIntermediaryId: 'INT-002', priorStatus: 'live', requestedBy: 'Achieng Otieno', requestedAt: iso(rq), expiresAt: iso(rq + 48 * HOUR), status: 'pending',
    impact: [
      { label: 'Intermediary', before: 'Amani Insurance Agency', after: 'Baraka Brokers' },
      { label: 'Commission to claw back from Amani Insurance Agency', before: '10%', after: '—', amount: -Math.round(sunPrem * 0.10) },
      { label: 'Commission due to Baraka Brokers', before: '—', after: '12.5%', amount: Math.round(sunPrem * 0.125) },
      { label: 'Premium and cover', before: 'No change', after: 'No change' },
    ],
  };
  reversals[rev.id] = rev;
  sunrise.status = 'reversal';
  log({ at: iso(rq), actor: { name: 'Achieng Otieno', role: 'underwriter' }, type: 'reversal_requested', subject: { type: 'scheme', id: sunrise.id, label: sunrise.name }, schemeId: sunrise.id, reason: 'wrong_intermediary', summary: `Requested a change of intermediary on Sunrise Logistics to Baraka Brokers.` });

  // A run of reversals by one user, so R-23 has something to show.
  const older = Object.values(schemes).filter((s) => s.status === 'live').slice(14, 18);
  older.forEach((s, k) => {
    const at = anchorMs - (k * 5 + 3) * DAY;
    const r: ReversalRequest = { id: next('reversal', iso(at)), target: { type: 'scheme', id: s.id }, schemeId: s.id, reason: k % 2 ? 'data_entry' : 'client_request', note: 'Corrected after client call.', requestedBy: 'Peter Kamau', requestedAt: iso(at), expiresAt: iso(at + 48 * HOUR), status: k === 3 ? 'rejected' : 'approved', decidedBy: 'Mercy Wafula', decidedAt: iso(at + 5 * HOUR), decisionNote: k === 3 ? 'Evidence does not support the change.' : 'Approved on the evidence attached.', impact: [{ label: 'Status', before: 'Live · fully live', after: 'Reversed, re-bound in failsafe' }] };
    reversals[r.id] = r;
  });

  // Unmatched receipts for finance: a suggested match and two unallocated.
  const unpaid = Object.values(notes).filter((n) => n.kind === 'debit' && n.paid < n.amount);
  unpaid.slice(0, 3).forEach((n, k) => {
    const s = schemes[n.schemeId];
    const r: Receipt = {
      id: next('receipt'), date: date(anchorMs - (k + 1) * DAY), amount: k === 2 ? 48_250 : n.amount - n.paid,
      narration: k === 0 ? `MPESA ${s.name.toUpperCase().split(' ').slice(0, 2).join(' ')} PREMIUM` : k === 1 ? `EFT ${s.name.toUpperCase().slice(0, 12)}` : 'CASH DEPOSIT KANGEMI BRANCH',
      payer: k === 2 ? 'Unknown' : s.name, status: k === 0 ? 'suggested' : 'unallocated', allocations: [], suggestedNoteId: k === 0 ? n.id : undefined,
    };
    receipts[r.id] = r;
  });

  // On-device AI history (AI-02), so the log shows each kind of outcome, and one open review request (AI-03).
  const aiRecords: Record<string, AiRecord> = {};
  const reviews: Record<string, ReviewRequest> = {};
  const model = 'Chrome built-in model, on this device';
  const declMember = Object.values(members).find((m) => m.declaredConditions.length && m.status === 'live');
  ([
    { feature: 'census_mapping', by: 'Achieng Otieno', role: 'underwriter', days: 8, input: '7 column headings and the shape of their values. No names, dates or numbers.', output: '3 columns placed: Jina as Name, Tarehe ya kuzaliwa as Date of birth, Uhusiano as Relationship.', outcome: 'accepted', detail: 'All 3 kept.' },
    { feature: 'search_reading', by: 'Mercy Wafula', role: 'management', days: 5, input: 'Search question: “boda schemes in Kisumu that are bleeding”', output: 'Schemes · Industry: Transport · County: Kisumu · Loss ratio: above 100%', outcome: 'edited', detail: 'Loss ratio changed to above 80%.' },
    { feature: 'declaration_reading', by: 'Peter Kamau', role: 'underwriter', days: 3, input: 'Member declaration, 184 characters. The text is not kept in this log.', output: 'Heart disease, from “had a heart attack in 2024”.', outcome: 'edited', detail: 'Guide: medical report needed. Decided after the report: 20% loading.', subject: declMember ? { type: 'member', id: declMember.id, label: declMember.name } : undefined },
    { feature: 'declaration_reading', by: 'Achieng Otieno', role: 'underwriter', days: 1, input: 'Proposal form, 2,310 characters. The text is not kept in this log.', output: 'Cancer, from “mother had breast cancer”.', outcome: 'rejected', detail: 'Not the member’s own condition: the form named a relative.' },
  ] as const).forEach((r) => {
    const id = next('ai', iso(anchorMs - r.days * DAY));
    const rec: AiRecord = { id, feature: r.feature, at: iso(anchorMs - r.days * DAY), by: r.by, role: r.role, model, input: r.input, output: r.output, outcome: r.outcome, outcomeBy: r.by, outcomeAt: iso(anchorMs - r.days * DAY + 4 * 60_000), detail: r.detail };
    if ('subject' in r && r.subject) rec.subject = r.subject;
    aiRecords[id] = rec;
  });
  const eldoret = Object.values(schemes).find((x) => x.name === 'Eldoret Bakers');
  if (eldoret) {
    const ms = Object.values(members).filter((m) => m.schemeId === eldoret.id);
    const me = ms.find((m) => m.relation === 'principal' && ms.filter((d) => d.principalId === m.id).length > 2) ?? ms.find((m) => m.relation === 'principal');
    const fam = new Set(ms.filter((m) => m.principalId === me?.id).map((m) => m.id));
    const famClaims = Object.values(claims).filter((c) => fam.has(c.memberId)).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
    const claim = famClaims.find((c) => ['declined', 'partial'].includes(c.status)) ?? famClaims.find((c) => c.status !== 'received');
    if (me) {
      // The demo member declared asthma on joining and was loaded for it: something of their own to question.
      me.declaredConditions = ['Asthma'];
      me.terms = [{ code: 'AST', name: 'Asthma', icd10: ['J45', 'J46'], action: 'load', loadingPct: 5, source: 'asthma since childhood', by: 'Peter Kamau', at: iso(Date.parse(me.entryDate + 'T09:00:00Z')) }];
      const id = next('review', iso(anchorMs - 2 * DAY));
      reviews[id] = claim
        ? { id, subject: { type: 'claim', id: claim.id, label: `${members[claim.memberId].name}, ${claim.serviceDate}` }, raisedBy: me.name, role: 'customer', raisedAt: iso(anchorMs - 2 * DAY), reason: 'The hospital said this visit was covered in full. Please have someone look at it again.', status: 'open' }
        : { id, subject: { type: 'member', id: me.id, label: me.name }, raisedBy: me.name, role: 'customer', raisedAt: iso(anchorMs - 2 * DAY), reason: 'My asthma is mild and I have not been admitted in years. Please check whether the loading is right.', status: 'open' };
    }
  }

  history.sort((a, b) => a.at.localeCompare(b.at));
  history.forEach((e, i) => { e.seq = i + 1; e.id = format('event', i + 1, e.at); });

  const genesis: State = {
    quotes, schemes, members, endorsements, reversals, approvals, claims, notes, receipts, intermediaries, providers,
    aiRecords, reviews, duplicateReviews: {},
    guide: { version: 1, effectiveFrom: date(anchorMs - 200 * DAY), entries: GUIDE, history: [{ version: 1, from: date(anchorMs - 200 * DAY), requestedBy: 'David Mutua', approvedBy: 'Mercy Wafula', reason: 'First version: the demo guide, with synthetic terms.', summary: [`${GUIDE.length} conditions.`] }] },
    config: { windows: { ...DEFAULT_WINDOWS }, effectiveFrom: date(anchorMs - 200 * DAY), version: 1 },
    counters: { ...counters, event: history.length }, commission,
  };
  void usedPhones;
  return { genesis, history };
}

function poisson(lambda: number, rnd: () => number): number {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L && k < 40);
  return k - 1;
}

export function schemePremiumOf(scheme: Scheme, members: Member[], onDate = scheme.startDate): number {
  let gross = 0;
  for (const m of members) {
    if (m.status === 'cancelled' || m.status === 'reversed') continue;
    const plan = scheme.categories.find((c) => c.id === m.categoryId)?.plan ?? 'ESS';
    gross += annualRate(plan, m.relation as Relation, Math.max(0, ageAt(m.dob, onDate)));
  }
  const loaded = gross * (1 + scheme.loadingPct / 100);
  return Math.round(loaded * (1 - scheme.discountPct / 100));
}
