/**
 * LES TRANSCRIPTS DES RELANCES, CHARGÉS À LA DEMANDE (2026-11-30).
 *
 * La liste des relances (`dashboard-relances-data`) pesait 11,4 Mo pour 6 484 lignes, dont
 * 4,4 Mo de transcripts : 7 s de téléchargement, et un écran vide quand le délai était dépassé.
 * Elle n'envoie plus le texte, seulement `a_transcript` ; le texte est demandé à l'ouverture du
 * panneau, pour UNE patiente, par l'historique du Contrôle.
 *
 * ⚠️ COMPATIBLE DANS LES DEUX SENS : un `transcript` encore présent (ancien serveur, historique,
 * appel de test) est utilisé tel quel. C'est ce qui permet de déployer le dashboard AVANT le
 * serveur sans rien casser.
 */
import type { Relance } from '../types';
import { historiquePatiente, type Reponse } from './controleApi';

/** Un transcript existe pour le dernier appel de cette ligne — texte présent, ou annoncé. */
export function aUnTranscript(r: Pick<Relance, 'transcript' | 'a_transcript'>): boolean {
  return Boolean(r.transcript) || r.a_transcript === true;
}

/** Le texte du transcript d'une ligne `relances`, demandé au serveur. */
export async function chargerTranscript(token: string, id: number): Promise<Reponse<string | null>> {
  const r = await historiquePatiente(token, [id]);
  if (!r.ok) return r;
  const ligne = r.data.lignes.find(l => l.id === id);
  return { ok: true, data: ligne?.transcript ?? null };
}
