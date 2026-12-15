/**
 * LES RELECTURES NE S'EMPILENT PAS (2026-12-15).
 *
 * Le 15/12 à 12h35, sous la pointe de 12h30 (appels, rapports Brevo des mails de facturation, listes
 * de 6,7 Mo), n8n mettait 40 à 70 s à répondre. Chaque écran relançait pourtant sa lecture toutes les
 * 5 s sans attendre la précédente : 9 lectures « etat » et 11 « statut » tournaient à la fois, et
 * chacune ralentissait les autres. Un navigateur qui abandonne au bout de 15 s n'arrête PAS
 * l'exécution n8n : abandonner puis relancer ajoutait encore du travail.
 *
 * `uneSeuleALaFois` : tant qu'une lecture est en cours, les appels suivants rendent la MÊME promesse
 * au lieu d'en lancer une autre. Une lecture qui échoue libère la place.
 */
export function uneSeuleALaFois<T>(lire: () => Promise<T>): () => Promise<T> {
  let enCours: Promise<T> | null = null;
  return () => {
    if (enCours) return enCours;
    enCours = lire().finally(() => { enCours = null; });
    return enCours;
  };
}

/** Relecture de « Mes appels » : l'avancée des collègues. */
export const CADENCE_ETAT_MS = 20_000;
/** Tant qu'une de MES interventions ORTHOP est en cours de création (le passage tourne chaque minute). */
export const CADENCE_ITV_ATTENDUE_MS = 10_000;
