import { useEffect, useState } from 'react';
import { X, Mail, AlertTriangle, Ban, Send, FlaskConical, CheckCircle2 } from 'lucide-react';
import { Portal } from '../ui';
import { apercuMail, type ApercuMail } from '../lib/appelsEquipeApi';
import { MODELES_MAIL, type ModeleMail } from '../lib/mailsEquipe';
import { formatDateTime } from '../lib/format';

/**
 * LE MAIL DE L'ÉQUIPE — l'aperçu, un modèle par situation et par ton (lot 3 du 2026-12-02, cinq
 * modèles depuis le 2026-12-08).
 *
 * Le texte est rendu par le SERVEUR (`EL - Dashboard Appels Equipe`, action `mail`) : l'écran
 * n'en garde aucune copie, l'aperçu montré est donc exactement ce qui partirait.
 * ⚠️⚠️ L'ENVOI N'EST PAS ACTIVÉ : en réel, « Envoyer » reste grisé tant que le client n'a pas
 * validé les textes. En démo (`demo`), l'envoi est SIMULÉ : rien ne part, la fiche le note.
 * ⚠️ Le mail s'affiche dans une iframe SANS script (`sandbox=""`) : un nom mal formé ne peut rien
 * exécuter, même si l'échappement du serveur venait à manquer.
 */
export function ApercuMailEquipe({ token, ids, nom, modeleInitial = 'relance_contentieux', date, apresAppel, demo, onClose }: {
  token: string;
  ids: number[];
  nom: string;
  modeleInitial?: ModeleMail;
  /** La date butoir (envoi promis) ou celle du RDV, citée par « Comme convenu » / « Après votre rendez-vous ». */
  date?: string | null;
  apresAppel?: boolean;
  /** Démonstration : l'envoi est simulé ; un seul mail par patiente et par jour. */
  demo?: { dejaEnvoye: { objet: string; le: string } | null; onEnvoyer: (modele: ModeleMail, objet: string) => void };
  onClose: () => void;
}) {
  const [modele, setModele] = useState<ModeleMail>(modeleInitial);
  const [etat, setEtat] = useState<{ modele: ModeleMail; r: { ok: true; m: ApercuMail } | { ok: false; erreur: string } } | null>(null);

  // Clé texte : le parent recrée le tableau `ids` à chaque relecture (toutes les 20 s), ce qui
  // relancerait l'aperçu pour rien.
  const cleIds = ids.join(',');
  useEffect(() => {
    let annule = false;
    const id = window.setTimeout(async () => {
      const r = await apercuMail(token, cleIds.split(',').map(Number), { modele, date, apresAppel });
      if (!annule) setEtat({ modele, r: r.ok ? { ok: true, m: r.data } : { ok: false, erreur: r.erreur } });
    }, 0);
    return () => { annule = true; window.clearTimeout(id); };
  }, [token, cleIds, modele, date, apresAppel]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const ligne = (l: string, v: string) => (
    <div style={{ display: 'flex', gap: 10, fontSize: 13, padding: '3px 0' }}>
      <span style={{ width: 92, flexShrink: 0, color: 'var(--muted)' }}>{l}</span>
      <span style={{ color: 'var(--text)', minWidth: 0, overflowWrap: 'anywhere' }}>{v}</span>
    </div>
  );
  // L'aperçu affiché est celui du modèle choisi : pendant le rechargement, on n'en montre pas un autre.
  const pret = etat && etat.modele === modele ? etat.r : null;
  const m = pret?.ok ? pret.m : null;
  // ⚠️ Un serveur d'avant le 2026-12-08 ignore le modèle et rend toujours la relance contentieux.
  const ancienServeur = Boolean(m && !m.modele && modele !== 'relance_contentieux');
  const dejaEnvoye = demo?.dejaEnvoye ?? null;
  const envoiPossible = Boolean(demo && m && m.bloque.length === 0 && !dejaEnvoye && !ancienServeur);

  return (
    <Portal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 16px', overflowY: 'auto' }}>
        <div role="dialog" aria-modal="true" aria-label={'Mail — ' + nom} onClick={e => e.stopPropagation()}
          style={{ width: '100%', maxWidth: 720, background: 'white', borderRadius: 'var(--r-xl)', boxShadow: '0 20px 50px rgba(0,0,0,.25)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
            <Mail size={18} style={{ color: 'var(--blue)' }} />
            <h2 style={{ margin: 0, fontFamily: 'Lexend,sans-serif', fontSize: 16, fontWeight: 800, flex: 1 }}>Mail · {nom}</h2>
            <button onClick={onClose} aria-label="Fermer" style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--muted)', padding: 4 }}><X size={18} /></button>
          </div>

          <div style={{ padding: '14px 18px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, marginBottom: 8 }}>
              <span style={{ width: 92, flexShrink: 0, color: 'var(--muted)' }}>Modèle</span>
              <select value={modele} onChange={e => setModele(e.target.value as ModeleMail)}
                style={{ flex: 1, minHeight: 32, padding: '0 8px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'inherit', fontSize: 13, color: 'var(--text)', background: 'white' }}>
                {MODELES_MAIL.map(x => <option key={x.code} value={x.code}>{x.libelle} · {x.quand}</option>)}
              </select>
            </label>
            {!pret && <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Préparation de l’aperçu…</p>}
            {pret && !pret.ok && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--st-echec-fg)' }}>Aperçu impossible : {pret.erreur}.</p>}
            {m && (
              <>
                {ligne('De', m.de)}
                {ligne('À', m.a || '—')}
                {ligne('Réponses à', m.repondre_a)}
                {ligne('Objet', m.objet)}

                {ancienServeur && (
                  <div role="alert" style={{ marginTop: 10, padding: '8px 12px', background: 'var(--st-attente-bg)', border: '1px solid var(--st-attente-bd)', borderRadius: 'var(--r-md)', fontSize: 13, color: 'var(--st-attente-fg)' }}>
                    Le serveur n’a pas encore les cinq modèles : il montre la relance au ton contentieux.
                  </div>
                )}
                {m.bloque.length > 0 && (
                  <div role="alert" style={{ marginTop: 10, padding: '8px 12px', background: 'var(--st-echec-bg)', border: '1px solid var(--st-echec-bd)', borderRadius: 'var(--r-md)', fontSize: 13, color: 'var(--st-echec-fg)' }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Ban size={14} /> Ce mail ne partirait pas :</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{m.bloque.map(b => <li key={b}>{b}</li>)}</ul>
                  </div>
                )}
                {dejaEnvoye && (
                  <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, padding: '8px 12px', background: 'var(--st-attente-bg)', border: '1px solid var(--st-attente-bd)', borderRadius: 'var(--r-md)', fontSize: 13, color: 'var(--st-attente-fg)' }}>
                    <CheckCircle2 size={14} /> Déjà envoyé aujourd’hui à {formatDateTime(dejaEnvoye.le).slice(-5)} (« {dejaEnvoye.objet} ») : un seul mail par patiente et par jour.
                  </div>
                )}
                {m.avertissements.length > 0 && (
                  <div style={{ marginTop: 10, padding: '8px 12px', background: 'var(--st-attente-bg)', border: '1px solid var(--st-attente-bd)', borderRadius: 'var(--r-md)', fontSize: 13, color: 'var(--st-attente-fg)' }}>
                    {m.avertissements.map(a => <div key={a} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><AlertTriangle size={14} /> {a}</div>)}
                  </div>
                )}

                <iframe title="Aperçu du mail" srcDoc={m.html} sandbox=""
                  style={{ display: 'block', width: '100%', height: 520, marginTop: 12, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: '#f1f5f9' }} />
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 18px', borderTop: '1px solid var(--border)', background: '#f8fafc' }}>
            {demo
              ? <span style={{ flex: 1, minWidth: 220, fontSize: 12.5, color: 'var(--st-fort-fg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <FlaskConical size={13} /> Démonstration : l’envoi est simulé, rien ne part. Textes à valider.
                </span>
              : <span style={{ flex: 1, minWidth: 220, fontSize: 12.5, color: 'var(--st-attente-fg)' }}>
                  Envoi pas encore activé : les textes attendent leur validation. Rien ne part d’ici.
                </span>}
            <button onClick={onClose} style={{ minHeight: 34, padding: '0 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'white', cursor: 'pointer', fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)' }}>Fermer</button>
            <button disabled={!envoiPossible} title={demo ? 'Démonstration : rien ne part' : 'Envoi pas encore activé : textes à valider'}
              onClick={() => { if (demo && m) { demo.onEnvoyer(modele, m.objet); onClose(); } }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 34, padding: '0 14px', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--blue)', color: 'white', opacity: envoiPossible ? 1 : .45, cursor: envoiPossible ? 'pointer' : 'not-allowed', fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 700 }}>
              <Send size={14} /> Envoyer
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
