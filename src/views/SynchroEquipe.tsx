import { useState } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { resumeSynchro, synchrosFinies, heureParis, type Synchro } from '../lib/synchroEquipe';
import type { SynchroEcran } from '../lib/useSynchroEquipe';
import { formatDateLongue } from '../lib/format';

const bouton: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '0 20px', minHeight: 42,
  borderRadius: 'var(--r-md)', border: 'none', background: 'var(--blue)', color: 'white', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap',
};
const boutonPetit: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 32, borderRadius: 'var(--r-md)',
  border: '1px solid var(--border)', background: 'white', color: 'var(--text-2)', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
};

function Avancee({ s }: { s: Synchro }) {
  const pct = s.total ? Math.round((100 * s.dates_faites) / s.total) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 220 }}>
      <div style={{ flex: 1, height: 7, background: 'var(--blue-faint)', border: '1px solid var(--border)', borderRadius: 999, overflow: 'hidden' }}
        role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avancée de la synchronisation">
        <div style={{ width: pct + '%', height: '100%', background: 'var(--blue)', transition: 'width .4s' }} />
      </div>
      <span style={{ fontSize: 12.5, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{s.dates_faites} / {s.total} jours</span>
    </div>
  );
}

/** La fenêtre qui ferme la file tant que personne n'a synchronisé. */
export function CarteSynchro({ sy, jour }: { sy: SynchroEcran; jour: string }) {
  const e = sy.etat;
  if (!e) return null;
  const s = e.en_cours;
  return (
    <section role="dialog" aria-labelledby="synchro-titre"
      style={{ maxWidth: 600, margin: '24px auto', background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)',
               padding: '26px 26px 22px', boxShadow: '0 10px 30px rgba(15,40,70,.10)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{ display: 'inline-flex', width: 36, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center', background: 'var(--blue-faint)', color: 'var(--blue)' }}>
          <RefreshCw size={18} className={s ? 'animate-spin' : undefined} />
        </span>
        <h3 id="synchro-titre" style={{ fontFamily: 'Lexend,sans-serif', fontSize: 17, fontWeight: 800, margin: 0 }}>
          {s ? 'Synchronisation en cours' : 'Synchroniser la file du jour'}
        </h3>
      </div>
      {s ? (
        <>
          <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--text-2)' }}>
            Lancée par <strong style={{ color: 'var(--text)' }}>{s.par}</strong> à {heureParis(s.debut_le)}. ORTHOP est interrogé jour par jour.
          </p>
          <Avancee s={s} />
          <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
            La file s’ouvrira pour toute l’équipe dès la fin. Vous pouvez quitter cette page : la synchronisation continue sur le serveur.
          </p>
        </>
      ) : (
        <>
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text)' }}>
            La file du {formatDateLongue(jour)} n’est pas encore synchronisée avec ORTHOP.
          </p>
          <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--text-2)' }}>
            Lancez la synchronisation <strong>une fois le traitement du matin terminé dans ORTHOP</strong> : les patientes dont l’ordonnance
            vient d’être enregistrée sortiront de la file, pour toute l’équipe.
          </p>
          <button onClick={() => { void sy.lancer(); }} disabled={sy.lancement} style={{ ...bouton, opacity: sy.lancement ? .6 : 1 }}>
            <RefreshCw size={16} /> {sy.lancement ? 'Lancement…' : 'Synchroniser maintenant'}
          </button>
          <p style={{ margin: '14px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
            Quelques minutes : ORTHOP est interrogé sur les {e.total} jours de la file (J+4 à J+29). Toute l’équipe verra l’heure et votre nom.
            Sans synchronisation, la file s’ouvrira d’elle-même à {e.ouverture_auto}, avec le passage automatique.
          </p>
        </>
      )}
      {sy.message && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--st-echec-fg)' }}>{sy.message}</p>}
    </section>
  );
}

/** La ligne lue par toute l'équipe quand la file est ouverte, et le bouton « une fois de plus ». */
export function LigneSynchro({ sy }: { sy: SynchroEcran }) {
  const [confirmer, setConfirmer] = useState(false);
  const e = sy.etat;
  if (!e) {
    if (!sy.erreur) return null;
    return (
      <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
        Synchronisation indisponible ({sy.erreur}) : la file reste ouverte.
      </p>
    );
  }
  const r = resumeSynchro(e);
  const couleur = r?.ton === 'ok' ? 'var(--st-ok-fg)' : r?.ton === 'attention' ? 'var(--st-attente-fg)' : 'var(--muted)';
  const Icone = r?.ton === 'ok' ? CheckCircle2 : r?.ton === 'attention' ? AlertTriangle : Clock;
  const unePasse = synchrosFinies(e).some(s => s.statut === 'ok');
  const libelle = !unePasse && synchrosFinies(e).length > 0 ? 'Relancer la synchronisation'
    : unePasse ? `Synchroniser encore — ${e.restantes} ${e.restantes > 1 ? 'restantes' : 'restante'}` : 'Synchroniser';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '0 0 12px', padding: '8px 12px',
                  background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: 13 }}>
      {r && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: couleur }}><Icone size={15} /> <span style={{ color: 'var(--text-2)' }}>{r.texte}</span></span>}
      {e.en_cours ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginLeft: 'auto', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--text-2)' }}><RefreshCw size={13} className="animate-spin" /> Synchronisation en cours par <strong>{e.en_cours.par}</strong></span>
          <Avancee s={e.en_cours} />
        </span>
      ) : e.restantes > 0 ? (
        confirmer ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--text-2)' }}>
              {e.restantes === 1 && unePasse ? 'Ce sera la dernière synchronisation de la journée.' : 'Lancer la synchronisation ?'}
            </span>
            <button onClick={() => { setConfirmer(false); void sy.lancer(); }} disabled={sy.lancement} style={{ ...boutonPetit, background: 'var(--blue)', color: 'white', border: 'none' }}>
              Lancer
            </button>
            <button onClick={() => setConfirmer(false)} style={boutonPetit}>Annuler</button>
          </span>
        ) : (
          <button onClick={() => setConfirmer(true)} disabled={sy.lancement} style={{ ...boutonPetit, marginLeft: 'auto' }}>
            <RefreshCw size={13} /> {sy.lancement ? 'Lancement…' : libelle}
          </button>
        )
      ) : (
        <span style={{ marginLeft: 'auto', color: 'var(--muted)', fontSize: 12.5 }}>{e.plafond} synchronisations faites aujourd’hui</span>
      )}
      {sy.message && <span role="alert" style={{ flexBasis: '100%', color: 'var(--st-echec-fg)', fontSize: 12.5 }}>{sy.message}</span>}
    </div>
  );
}
