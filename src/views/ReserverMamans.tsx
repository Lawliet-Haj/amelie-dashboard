import { useMemo, useState } from 'react';
import { CalendarCheck, X } from 'lucide-react';
import { Portal } from '../ui';
import type { Relance } from '../types';
import type { FicheReservable } from '../lib/appelsEquipe';

/**
 * RÉSERVER SES MAMANS (2026-12-10) — la fenêtre où chaque agente choisit les mamans qu'elle suivra
 * de J+4 à J+29, parmi celles qui ne sont pas encore réservées. Groupées par jour du parcours,
 * une case par maman, « tout cocher » par jour.
 *
 * Un ADMIN ne réserve pas pour lui-même : il attribue les mamans cochées à une agente (ou les rend
 * libres). C'est le SERVEUR qui tranche : une maman réservée entre-temps par une collègue n'est
 * pas prise, et la fenêtre le dit.
 */

/** Ce que le serveur (ou la démo) répond à une action : le texte à afficher, ou une erreur. */
export type IssueReservation = { ok: true; texte: string } | { ok: false; erreur: string };

const nomDe = (r: Relance) => [r.nom, r.prenom].filter(Boolean).join(' ') || '—';
const boutonPrincipal: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '0 18px', minHeight: 40,
  borderRadius: 'var(--r-md)', border: 'none', background: 'var(--blue)', color: 'white', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap',
};
const boutonDiscret: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 36, borderRadius: 'var(--r-md)',
  border: '1px solid var(--border)', background: 'white', color: 'var(--text-2)', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
};

type Vue = 'libres' | 'toutes';

export function ReserverMamans({ fiches, moi, admin, equipe, onReserver, onReattribuer, onFermer }: {
  fiches: FicheReservable[];
  /** Mon identifiant de connexion. */
  moi: string;
  admin: boolean;
  /** Les agentes de l'équipe (login + nom), pour « Attribuer à… ». */
  equipe: { login: string; par: string }[];
  onReserver: (benefs: string[]) => Promise<IssueReservation>;
  onReattribuer: (benefs: string[], a: string | null) => Promise<IssueReservation>;
  onFermer: () => void;
}) {
  const libres = fiches.filter(f => !f.reservation);
  const [vue, setVue] = useState<Vue>('libres');
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [enCours, setEnCours] = useState(false);
  const [issue, setIssue] = useState<IssueReservation | null>(null);
  const [agente, setAgente] = useState('');

  const visibles = vue === 'libres' ? libres : fiches;
  // Seules les cases encore visibles comptent : une maman réservée par une autre entre-temps sort de la liste.
  const cochees = visibles.filter(f => coches.has(f.benef)).map(f => f.benef);
  const groupes = useMemo(() => {
    const m = new Map<number, FicheReservable[]>();
    for (const f of visibles) m.set(f.jourParcours, [...(m.get(f.jourParcours) ?? []), f]);
    return [...m.entries()];
  }, [visibles]);

  const basculer = (b: string, v: boolean) => setCoches(s => { const n = new Set(s); if (v) n.add(b); else n.delete(b); return n; });
  const toutGroupe = (fs: FicheReservable[], v: boolean) => setCoches(s => { const n = new Set(s); for (const f of fs) { if (v) n.add(f.benef); else n.delete(f.benef); } return n; });
  const changerVue = (v: Vue) => { setVue(v); setCoches(new Set()); setIssue(null); };
  const agir = async (f: () => Promise<IssueReservation>) => {
    setEnCours(true); setIssue(null);
    const r = await f();
    setEnCours(false); setIssue(r);
    if (r.ok) setCoches(new Set());
  };

  const onglet = (v: Vue, libelle: string, n: number) => (
    <button key={v} onClick={() => changerVue(v)} aria-pressed={vue === v}
      style={{ border: 'none', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
               background: vue === v ? 'white' : 'transparent', color: vue === v ? 'var(--blue)' : 'var(--text-2)', boxShadow: vue === v ? '0 1px 3px rgba(0,0,0,.08)' : 'none' }}>
      {libelle} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>{n}</span>
    </button>
  );

  return (
    <Portal>
      <div onClick={onFermer} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 16px', overflowY: 'auto' }}>
        <div role="dialog" aria-modal="true" aria-labelledby="reserver-titre" onClick={e => e.stopPropagation()}
          style={{ width: '100%', maxWidth: 720, background: 'white', borderRadius: 'var(--r-xl)', boxShadow: '0 20px 50px rgba(0,0,0,.25)', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
            <CalendarCheck size={18} style={{ color: 'var(--blue)' }} />
            <h2 id="reserver-titre" style={{ margin: 0, fontFamily: 'Lexend,sans-serif', fontSize: 16, fontWeight: 800, flex: 1 }}>
              {admin ? 'Attribuer des mamans' : 'Réserver des mamans'}
            </h2>
            <button onClick={onFermer} aria-label="Fermer" style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--muted)', padding: 4 }}><X size={18} /></button>
          </div>

          <div style={{ padding: '12px 18px 0' }}>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-2)' }}>
              {admin
                ? 'Cochez des mamans, puis attribuez-les à une agente : elle les suivra jusqu’à J+29.'
                : 'Cochez les mamans que vous suivrez jusqu’à J+29. Une réservation est une information : en cas d’absence, vos collègues peuvent appeler vos mamans. Pour changer une maman d’agente, voyez la responsable.'}
            </p>
            {/* Une agente ne voit que les non réservées : pas de « Rendre » (2026-12-10), seule la responsable réattribue. */}
            {admin ? (
              <div style={{ display: 'inline-flex', gap: 2, background: '#f1f5f9', borderRadius: 10, padding: 3, marginBottom: 10 }}>
                {onglet('libres', 'Non réservées', libres.length)}
                {onglet('toutes', 'Toutes', fiches.length)}
              </div>
            ) : (
              <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                {libres.length} {libres.length > 1 ? 'mamans non réservées' : 'maman non réservée'} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>de J+4 à J+29</span>
              </p>
            )}
          </div>

          <div style={{ overflowY: 'auto', padding: '0 18px', flex: 1, minHeight: 120 }}>
            {groupes.length === 0 && (
              <p style={{ margin: '20px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--muted)' }}>
                {vue === 'libres' ? 'Toutes les mamans de J+4 à J+29 sont réservées.' : 'Aucune maman entre J+4 et J+29.'}
              </p>
            )}
            {groupes.map(([j, fs]) => {
              const tous = fs.every(f => coches.has(f.benef));
              return (
                <section key={j} style={{ marginBottom: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 800, fontFamily: 'Lexend,sans-serif', cursor: 'pointer' }}>
                    <input type="checkbox" checked={tous} onChange={e => toutGroupe(fs, e.target.checked)} aria-label={`Tout cocher à J+${j}`} />
                    J+{j} <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}>· {fs.length} {fs.length > 1 ? 'mamans' : 'maman'}</span>
                  </label>
                  {fs.map(f => (
                    <label key={f.benef} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0 5px 4px', fontSize: 13, cursor: 'pointer', borderBottom: '1px solid var(--blue-faint)' }}>
                      <input type="checkbox" checked={coches.has(f.benef)} onChange={e => basculer(f.benef, e.target.checked)} />
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)', fontWeight: 600 }}>{nomDe(f.r)}</span>
                      {f.ids.length > 1 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{f.ids.length} dossiers</span>}
                      <span style={{ fontSize: 12, color: f.reservation ? 'var(--text-2)' : 'var(--muted)' }}>
                        {f.reservation ? (f.reservation.login === moi ? 'à vous' : 'à ' + f.reservation.par) : 'non réservée'}
                      </span>
                    </label>
                  ))}
                </section>
              );
            })}
          </div>

          <div style={{ padding: '12px 18px', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {issue && (
              <p role={issue.ok ? 'status' : 'alert'} style={{ flexBasis: '100%', margin: '0 0 4px', fontSize: 13, color: issue.ok ? 'var(--st-ok-fg)' : 'var(--st-echec-fg)' }}>
                {issue.ok ? issue.texte : 'Non enregistré : ' + issue.erreur + '.'}
              </p>
            )}
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}><strong>{cochees.length}</strong> {cochees.length > 1 ? 'cochées' : 'cochée'}</span>
            <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {admin ? (
                <>
                  <select value={agente} onChange={e => setAgente(e.target.value)} aria-label="Agente"
                    style={{ minHeight: 36, padding: '0 8px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', fontFamily: 'inherit', fontSize: 13 }}>
                    <option value="">Choisir une agente…</option>
                    {equipe.map(c => <option key={c.login} value={c.login}>{c.par}</option>)}
                  </select>
                  <button disabled={enCours || !cochees.length || !agente} onClick={() => void agir(() => onReattribuer(cochees, agente))}
                    style={{ ...boutonPrincipal, opacity: enCours || !cochees.length || !agente ? .5 : 1 }}>
                    Attribuer {cochees.length || ''}
                  </button>
                  {vue === 'toutes' && (
                    <button disabled={enCours || !cochees.length} onClick={() => void agir(() => onReattribuer(cochees, null))}
                      style={{ ...boutonDiscret, opacity: enCours || !cochees.length ? .5 : 1 }}>
                      Rendre libres
                    </button>
                  )}
                </>
              ) : (
                <button disabled={enCours || !cochees.length} onClick={() => void agir(() => onReserver(cochees))}
                  style={{ ...boutonPrincipal, opacity: enCours || !cochees.length ? .5 : 1 }}>
                  {enCours ? 'Réservation…' : `Réserver ${cochees.length || ''}`}
                </button>
              )}
              <button onClick={onFermer} style={boutonDiscret}>Fermer</button>
            </span>
          </div>
        </div>
      </div>
    </Portal>
  );
}
