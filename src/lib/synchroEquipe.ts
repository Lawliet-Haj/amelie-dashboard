/**
 * LA SYNCHRONISATION ORTHOP DE L'ÉQUIPE (2026-12-09).
 *
 * L'équipe traite le matin dans ORTHOP les ordonnances reçues, et l'heure de fin varie. Tant que
 * personne n'a synchronisé, la file de « Mes appels » reste fermée ; une personne de l'équipe lance
 * la synchronisation quand le traitement est fini, et tout le monde voit l'heure et qui. Une seconde
 * est possible, une seule fois.
 *
 * Client de `EL - Synchro Equipe` (`/webhook/dashboard-synchro-equipe`). C'est le SERVEUR qui
 * tranche : qui peut lancer, combien il en reste, si la file est ouverte. Fermer l'onglet n'arrête
 * pas une synchronisation : elle tourne dans n8n.
 *
 * ⚠️ UNE PANNE NE BLOQUE JAMAIS L'ÉQUIPE : si l'état est illisible (serveur d'avant, réseau),
 *    l'écran laisse la file ouverte et le dit. Une synchronisation ratée ouvre la file aussi.
 */
const API_BASE = 'https://n8n.srv778935.hstgr.cloud';

export type StatutSynchro = 'en_cours' | 'ok' | 'incomplete' | 'echec';

/** Une synchronisation de la journée. Dates en ISO UTC (`…Z`). */
export interface Synchro {
  id: number;
  par: string;
  debut_le: string;
  fin_le: string | null;
  statut: StatutSynchro;
  /** Dates à interroger (26 : J+4 à J+29) et dates déjà faites. */
  total: number;
  dates_faites: number;
  /** Dates sans réponse d'ORTHOP. */
  dates_ko: number;
  /** Dossiers illisibles. */
  erreurs: number;
  /** Ordonnances reçues : ces patientes sortent de la file. */
  resolues: number;
  /** Tire-lait rendu : sorties du parcours. */
  sorties: number;
}

export interface EtatSynchro {
  jour: string;
  synchros: Synchro[];
  en_cours: Synchro | null;
  /** La file est-elle ouverte ? Une synchronisation finie (même ratée), ou 11h30 passée. */
  ouverte: boolean;
  /** Combien de synchronisations RÉUSSIES on peut encore lancer aujourd'hui. */
  restantes: number;
  plafond: number;
  total: number;
  /** Dernière trace du passage automatique de 11h30, s'il a eu lieu. */
  auto_le: string | null;
  /** « 11h30 ». */
  ouverture_auto: string;
}

export type ReponseSynchro =
  | { ok: true; data: EtatSynchro }
  | { ok: false; erreur: string; raison?: string; data?: EtatSynchro };

async function poster(token: string, action: 'statut' | 'lancer'): Promise<ReponseSynchro> {
  try {
    const r = await fetch(`${API_BASE}/webhook/dashboard-synchro-equipe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(15000),
    });
    // ⚠️ Un 200 à corps VIDE n'est pas un succès (chaîne morte avant `Respond`).
    const txt = await r.text();
    if (!txt.trim()) return { ok: false, erreur: `réponse vide (HTTP ${r.status})` };
    if (!r.ok) return { ok: false, erreur: `le serveur a répondu ${r.status}` };
    const un = JSON.parse(txt);
    if (!un || un.ok !== true) {
      // Un refus (« déjà en cours », « plafond ») porte aussi l'état du jour : on le garde.
      return { ok: false, erreur: String(un?.erreur || 'refusé par le serveur'), raison: un?.raison, data: un?.synchros ? un as EtatSynchro : undefined };
    }
    return { ok: true, data: un as EtatSynchro };
  } catch (e) {
    const nom = e instanceof Error ? e.name : '';
    return { ok: false, erreur: nom === 'TimeoutError' ? 'délai dépassé' : 'serveur injoignable' };
  }
}

export const lireSynchro = (token: string) => poster(token, 'statut');
export const lancerSynchro = (token: string) => poster(token, 'lancer');

/** « 9h42 », heure de Paris. */
export function heureParis(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const [h, m] = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).split(':');
  return Number(h) + 'h' + m;
}

const pl = (n: number, un: string, plusieurs: string) => n + ' ' + (n > 1 ? plusieurs : un);

/** Les synchronisations FINIES, dans l'ordre. */
export const synchrosFinies = (e: EtatSynchro) => e.synchros.filter(s => s.statut !== 'en_cours');

/** Pourquoi une synchronisation n'est pas « ok », en clair. */
export function raisonSynchro(s: Synchro): string {
  if (s.statut === 'echec') return 'interrompue';
  if (s.dates_ko > 0) return pl(s.dates_ko, 'date sans réponse d’ORTHOP', 'dates sans réponse d’ORTHOP');
  if (s.erreurs > 0) return pl(s.erreurs, 'dossier illisible', 'dossiers illisibles');
  if (s.dates_faites < s.total) return `arrêtée après ${s.dates_faites} / ${s.total} dates`;
  return '';
}

/**
 * La ligne lue par toute l'équipe : « Synchronisé à 9h42 par Camille · 31 dossiers sortis de la
 * file, puis à 14h10 par Nadia ». `ton` : 'ok' tout va bien, 'attention' la dernière a raté,
 * 'neutre' ouverte par le passage automatique.
 */
export function resumeSynchro(e: EtatSynchro): { ton: 'ok' | 'attention' | 'neutre'; texte: string } | null {
  const finies = synchrosFinies(e);
  if (finies.length === 0) {
    if (!e.ouverte) return null;
    const a = heureParis(e.auto_le);
    return { ton: 'neutre', texte: `Personne n’a synchronisé ce matin : file ouverte à ${e.ouverture_auto} par le passage automatique` + (a ? ` (dernière mise à jour ${a})` : '') };
  }
  const morceaux = finies.map((s, i) => {
    const sortis = s.resolues + s.sorties;
    const quand = `${i === 0 ? 'à' : 'puis à'} ${heureParis(s.fin_le || s.debut_le)} par ${s.par}`;
    if (s.statut === 'ok') return quand + (sortis > 0 ? ` · ${pl(sortis, 'dossier sorti', 'dossiers sortis')} de la file` : ' · aucun dossier à sortir');
    return quand + ` (incomplète : ${raisonSynchro(s)})`;
  });
  const derniere = finies[finies.length - 1];
  return {
    ton: derniere.statut === 'ok' ? 'ok' : 'attention',
    texte: 'Synchronisé ' + morceaux.join(', '),
  };
}
