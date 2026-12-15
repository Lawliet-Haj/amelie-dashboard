import { useCallback, useEffect, useRef, useState } from 'react';
import { lireSynchro, lancerSynchro, synchrosFinies, type EtatSynchro } from './synchroEquipe';

/**
 * LA SYNCHRONISATION DE « MES APPELS » (2026-12-09) — voir `src/lib/synchroEquipe.ts`.
 *
 * `useSynchroEquipe` lit l'état toutes les 20 s (toutes les 3 s pendant une synchronisation, pour
 * l'avancée), et appelle `onSynchronise` quand une synchronisation se TERMINE : le parent recharge
 * alors les relances, et les patientes sorties disparaissent de la file — chez tout le monde.
 */
export function useSynchroEquipe(token: string, actif: boolean, onSynchronise?: () => void) {
  const [etat, setEtat] = useState<EtatSynchro | null>(null);
  const [erreur, setErreur] = useState('');
  const [lancement, setLancement] = useState(false);
  const [message, setMessage] = useState('');
  /** Les synchronisations finies déjà vues : une NOUVELLE fin recharge les relances. */
  const vues = useRef<Set<number> | null>(null);
  const rappel = useRef(onSynchronise);
  useEffect(() => { rappel.current = onSynchronise; }, [onSynchronise]);

  const appliquer = useCallback((e: EtatSynchro) => {
    setEtat(e);
    const finies = synchrosFinies(e).map(s => s.id);
    if (vues.current === null) { vues.current = new Set(finies); return; }
    const nouvelles = finies.filter(id => !vues.current!.has(id));
    finies.forEach(id => vues.current!.add(id));
    if (nouvelles.length) rappel.current?.();
  }, []);

  // ⚠️ Une seule lecture à la fois (2026-12-15, même règle que `uneSeuleALaFois` de `relecture.ts`) :
  // sous la pointe de 12h30, les lectures de l'état s'empilaient sur n8n. Tant qu'une lecture est en
  // cours, on rend la MÊME promesse ; une lecture qui échoue libère la place.
  const enLecture = useRef<Promise<void> | null>(null);
  const lireUneFois = useCallback(async () => {
    const r = await lireSynchro(token);
    if (r.ok) { appliquer(r.data); setErreur(''); }
    else { setErreur(r.erreur); if (r.data) appliquer(r.data); }
  }, [token, appliquer]);
  const lire = useCallback(() => {
    enLecture.current ??= lireUneFois().finally(() => { enLecture.current = null; });
    return enLecture.current;
  }, [lireUneFois]);

  const enCours = Boolean(etat?.en_cours);
  useEffect(() => {
    if (!actif) return;
    const t0 = window.setTimeout(() => { void lire(); }, 0);
    const id = window.setInterval(() => { void lire(); }, enCours ? 3000 : 20000);
    return () => { window.clearTimeout(t0); window.clearInterval(id); };
  }, [actif, lire, enCours]);

  const lancer = async () => {
    setLancement(true); setMessage('');
    const r = await lancerSynchro(token);
    setLancement(false);
    if (!r.ok) { setMessage(r.erreur); if (r.data) appliquer(r.data); return; }
    // La réponse est l'état d'AVANT le lancement : on relit pour voir la synchronisation en cours.
    await lire();
  };

  /** Prêt : l'état est arrivé, ou sa lecture a échoué (on n'attend pas indéfiniment). */
  const pret = etat !== null || erreur !== '';
  /**
   * ⚠️ FERMÉE seulement si le serveur le DIT. Un état illisible laisse la file ouverte : une panne
   * ne doit jamais empêcher l'équipe de travailler.
   */
  const fermee = actif && etat !== null && !etat.ouverte;
  return { etat, erreur, pret, fermee, lancement, message, lancer };
}
export type SynchroEcran = ReturnType<typeof useSynchroEquipe>;
