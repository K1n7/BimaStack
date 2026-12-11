// What a client or partner persona is scoped to.
import type { State } from '../domain/ledger';

/** The demo member: a principal on Eldoret Bakers with dependants. */
export function customerPersona(s: State) {
  const scheme = Object.values(s.schemes).find((x) => x.name === 'Eldoret Bakers')!;
  const ms = Object.values(s.members).filter((m) => m.schemeId === scheme.id);
  const p = ms.find((m) => m.relation === 'principal' && ms.filter((d) => d.principalId === m.id).length > 2) ?? ms.find((m) => m.relation === 'principal')!;
  return { id: p.id, name: p.name, scheme: scheme.name, schemeId: scheme.id };
}

export function hrScheme(s: State, scope?: string) {
  return Object.values(s.schemes).find((x) => x.name === scope)!;
}
