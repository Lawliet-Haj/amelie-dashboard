/**
 * L'INTERVENTION ORTHOP AUTOMATIQUE (2026-12-14).
 *
 * Après chaque note de « Mes appels », un workflow à part (`EL - ITV Equipe`) crée une intervention
 * `REL DM` dans ORTHOP, au nom de l'agent, avec son commentaire. L'écran, lui :
 *   - exige le commentaire (il devient le texte de l'intervention) et propose des phrases en un clic ;
 *   - affiche où en est l'intervention de chaque note.
 *
 * ⚠️ Tant que le serveur ne rend pas `itv_active` dans `etat`, RIEN ne change : commentaire
 * facultatif, case « Noté aussi dans ORTHOP ». C'est aussi l'écran d'un compte pas encore activé.
 * ⚠️ L'écran n'écrit jamais dans ORTHOP et ne décide rien : il lit `relance_itv` par `etat`.
 *
 * Conception : docs/superpowers/specs/2026-12-14-itv-equipe-design.md
 */
import type { CodeResultat } from './appelsEquipe';

/**
 * Les états de `relance_itv`. `identique` : note revalidée sans changement, aucune ITV de plus (le
 * serveur y reprend le numéro de l'ITV qu'elle duplique, une fois créée). `non_concernee` : le
 * serveur ne créera pas d'ITV pour cette note (dossier sans fiche ORTHOP…) : à créer à la main.
 */
export type EtatItv = 'a_creer' | 'en_cours' | 'creee' | 'echec' | 'incertain' | 'a_verifier' | 'abandon' | 'identique' | 'non_concernee';

/**
 * La dernière intervention d'un dossier pour la journée, telle que `etat` la rend.
 * `fait_le` est la VERSION de la note qu'elle couvre : corriger une note lui donne un nouveau
 * `fait_le`, et l'intervention de l'ancienne version ne doit pas passer pour celle de la nouvelle.
 */
export interface ItvEquipe {
  etat: EtatItv;
  numero_itv?: string | null;
  erreur?: string | null;
  tentatives?: number | null;
  maj_le?: string | null;
  fait_le?: string | null;
}

/** Au-delà, le workflow abandonne et l'agent crée l'intervention à la main. */
export const ESSAIS_MAX_ITV = 5;
/** Une intervention toujours pas créée après ce délai n'est plus « en cours » : on le dit. */
export const ATTENTE_LONGUE_ITV_MS = 5 * 60_000;

/**
 * Les phrases en un clic, par résultat. Elles partent telles quelles dans ORTHOP : apostrophes
 * DROITES, comme celles que l'équipe tape au clavier (et non les apostrophes typographiques de l'écran).
 */
export const PHRASES_ITV: Record<CodeResultat, string[]> = {
  messagerie: ['Message vocal laissé', 'Messagerie pleine, pas de message'],
  pas_de_reponse: ['Sonne dans le vide', 'Appel coupé'],
  jointe_envoie: ["Envoie aujourd'hui par le chatbot", 'Envoie après son RDV'],
  jointe_deja: ["Dit l'avoir envoyée par le chatbot", "Dit l'avoir envoyée par mail"],
  rdv: ["Attend son RDV pour l'ordonnance"],
  promesse: ['Promet de régulariser'],
  refus: ['Ne veut plus être appelée'],
  numero_invalide: ['Numéro non attribué', 'Bloque nos appels'],
  ordonnance_recue: ['Reçue par mail', 'Reçue par le chatbot'],
};

/** Le commentaire est-il exigé et absent ? Des espaces seuls ne comptent pas. */
export function commentaireManque(itvActive: boolean, commentaire: string): boolean {
  return itvActive && commentaire.trim() === '';
}

/** « 1234567 » → « 1 234 567 ». Un numéro qui n'est pas fait de chiffres est rendu tel quel. */
export function numeroItvLisible(n: string | null | undefined): string {
  const s = String(n ?? '').trim();
  return /^\d+$/.test(s) ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : s;
}

/**
 * Une date du serveur à la SECONDE : `fait_le` passe par `iso()` côté lignes (tronqué à la seconde),
 * alors qu'un TIMESTAMP Postgres en porte les microseconnes. Comparer à la milliseconde ferait
 * passer une ITV créée pour celle d'une autre version de la note. NaN si illisible.
 */
const seconde = (iso: string | null | undefined): number => Math.floor(Date.parse(iso ?? '') / 1000);
const memeVersion = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const x = seconde(a), y = seconde(b);
  return !Number.isNaN(x) && x === y;
};

/**
 * L'intervention d'une patiente : elle est rattachée à UN de ses dossiers (celui qu'on a appelé).
 * S'il y en a plusieurs, celle de la VERSION de la note affichée (`faitLe`), sinon la plus récente.
 */
export function itvDeLaTache(ids: number[], itvs: Record<string, ItvEquipe> | undefined, faitLe?: string): ItvEquipe | undefined {
  if (!itvs) return undefined;
  const quand = (i: ItvEquipe) => { const t = Date.parse(i.maj_le ?? ''); return Number.isNaN(t) ? 0 : t; };
  const rang = (i: ItvEquipe) => (faitLe && memeVersion(i.fait_le, faitLe) ? 1 : 0);
  let choisie: ItvEquipe | undefined;
  for (const id of ids) {
    const i = itvs[String(id)];
    if (!i) continue;
    if (!choisie || rang(i) > rang(choisie) || (rang(i) === rang(choisie) && quand(i) > quand(choisie))) choisie = i;
  }
  return choisie;
}

/**
 * Une note de MOI est-elle à reporter à la main dans ORTHOP (compteur de l'en-tête) ? Oui si elle
 * n'est pas cochée et que rien ne la suit (`itv` nul : note d'avant l'activation, fonction coupée…)
 * ou que le serveur y a renoncé. ⚠️ Une ITV créée ne se reporte JAMAIS, même fonction coupée depuis :
 * la recréer à la main la doublerait.
 */
export function aReporterALaMain({ orthop, itv }: { orthop: boolean; itv: AffichageItv | null }): boolean {
  return !orthop && (itv ? itv.aLaMain : true);
}

export interface AffichageItv {
  ton: 'attente' | 'ok' | 'alerte';
  /** La phrase complète (fiche, ligne « Enregistré »). */
  texte: string;
  /** La version courte (liste de la file). */
  court: string;
  /** Le workflow a abandonné : l'agent la crée à la main, puis coche « Notée à la main ». */
  aLaMain: boolean;
}

const heureParis = (iso: string | null | undefined): string => {
  const t = Date.parse(iso ?? '');
  if (Number.isNaN(t)) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
};

/** Ce qu'on dit à l'agent d'une erreur d'ORTHOP : sa panne la plus courante en clair, sinon son message. */
function raisonItv(erreur: string | null | undefined): string {
  const e = String(erreur ?? '').trim();
  return !e || /d[ée]lai|timeout|ECONN/i.test(e) ? 'ORTHOP ne répond pas' : e.slice(0, 80);
}

/**
 * Ce que l'écran affiche pour l'intervention d'une note, ou `null` s'il n'y a rien à dire.
 *
 * ⚠️ Sans ligne d'intervention, on n'annonce « en cours de création » que pour MA note, si la
 * création automatique est active pour moi ET si la note est postérieure à son départ (`depuis`,
 * rendu par `etat`) : le serveur ne reprend jamais une note d'avant l'activation, ni une note
 * validée pendant une coupure. Pour la note d'une collègue, on ne sait pas si son compte est
 * activé : un faux « en cours » serait pire qu'un silence. `null` = la note n'est pas suivie :
 * l'écran garde la case « Noté aussi dans ORTHOP » et le compteur d'aujourd'hui.
 */
export function affichageItv({ itvActive, itv, faitLe, depuis, aMoi, maintenant }: {
  itvActive: boolean; itv: ItvEquipe | undefined; faitLe: string | undefined; depuis?: string | null; aMoi: boolean; maintenant: number;
}): AffichageItv | null {
  // L'intervention d'une AUTRE version de la note (corrigée depuis) ne compte pas.
  const courante = itv && (!itv.fait_le || !faitLe || memeVersion(itv.fait_le, faitLe)) ? itv : undefined;

  if (courante?.etat === 'non_concernee') {
    return { ton: 'alerte', texte: 'Pas d’intervention automatique pour cette note : créez-la à la main dans ORTHOP.',
             court: 'ITV à créer à la main', aLaMain: true };
  }
  // Une note revalidée à l'identique, alors que l'ITV qu'elle duplique n'a pas encore de numéro.
  const identiqueSansNumero = courante?.etat === 'identique' && !numeroItvLisible(courante.numero_itv);
  if (!courante || courante.etat === 'a_creer' || courante.etat === 'en_cours' || identiqueSansNumero) {
    if (!courante) {
      if (!(itvActive && aMoi && faitLe)) return null;
      if (depuis && seconde(faitLe) < seconde(depuis)) return null;   // note d'avant le départ : jamais reprise
    }
    const noteLe = Date.parse(faitLe ?? courante?.fait_le ?? '');
    const longue = !Number.isNaN(noteLe) && maintenant - noteLe > ATTENTE_LONGUE_ITV_MS;
    return longue
      ? { ton: 'alerte', texte: 'Intervention ORTHOP pas encore créée — nouvel essai automatique', court: 'ITV en attente', aLaMain: false }
      : { ton: 'attente', texte: 'Intervention ORTHOP : en cours de création…', court: 'ITV en cours…', aLaMain: false };
  }
  if (courante.etat === 'creee' || courante.etat === 'identique') {
    const num = numeroItvLisible(courante.numero_itv);
    if (!num) return null;
    const h = heureParis(courante.maj_le);
    return { ton: 'ok', texte: `Intervention ORTHOP n° ${num} créée${h ? ' à ' + h : ''}`, court: `ITV n° ${num}`, aLaMain: false };
  }
  if (courante.etat === 'a_verifier') {
    // La réponse d'ORTHOP s'est perdue et la relecture n'a pas pu trancher : elle existe peut-être.
    return { ton: 'alerte', texte: 'Intervention ORTHOP peut-être déjà créée (réponse d’ORTHOP perdue) : vérifiez la fiche avant de la recréer.',
             court: 'ITV à vérifier', aLaMain: true };
  }
  if (courante.etat === 'abandon') {
    // Moins de 5 essais : abandonnée parce que la fonction a été coupée, pas par ORTHOP.
    const raison = Number(courante.tentatives ?? 0) >= ESSAIS_MAX_ITV ? `après ${ESSAIS_MAX_ITV} essais` : '(fonction coupée)';
    return { ton: 'alerte', texte: `Intervention ORTHOP non créée ${raison} : créez-la à la main dans ORTHOP.`,
             court: 'ITV à créer à la main', aLaMain: true };
  }
  // echec, incertain : le workflow réessaie seul.
  return { ton: 'alerte', texte: `Intervention ORTHOP non créée (${raisonItv(courante.erreur)}) — nouvel essai automatique`, court: 'ITV non créée', aLaMain: false };
}
