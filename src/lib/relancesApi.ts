/**
 * LA LISTE DES RELANCES (`EL - Dashboard Relances Data`), lue par l'écran Recouvrement et, depuis
 * le 2026-12-08, par « Activité équipe » (l'avancée de la file du jour se calcule sur elle).
 */
import type { Relance, RelancesStats, BatchGroup } from '../types';

const API_BASE = 'https://n8n.srv778935.hstgr.cloud';

/**
 * ⚠️⚠️ `return await r.json()`, JAMAIS `return r.json()` (corrigé le 2026-11-30). Sans `await`, une
 * erreur pendant la LECTURE du corps échappe au `catch` : `load()` lève, `setLoading(false)` et le
 * message d'erreur ne s'exécutent jamais, et l'écran reste VIDE, sans un mot. C'est arrivé quand la
 * réponse a dépassé 11 Mo (6 484 relances, dont 4,4 Mo de transcripts) : 7 s de téléchargement
 * contre un délai de 10 s qui couvre AUSSI la lecture du corps.
 * Le délai passe à 45 s. Le vrai remède est d'alléger la réponse (transcripts chargés à la demande).
 */
export async function fetchRelances(token: string): Promise<{ relances: Relance[]; stats: RelancesStats; batches: BatchGroup[] } | null> {
  try {
    const r = await fetch(`${API_BASE}/webhook/dashboard-relances-data`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(45000) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
