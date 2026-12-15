/**
 * LES APPELS DE L'ÉQUIPE, ENREGISTRÉS (parcours V2, phase 1, 2026-11-30).
 *
 * Client de `EL - Dashboard Appels Equipe` (`/webhook/dashboard-appels-equipe`) et traduction de
 * son état dans la forme que l'écran connaît déjà (`Demo` de `appelsEquipe.ts`) : la file, la
 * réservation et les compteurs se calculent donc EXACTEMENT comme dans la maquette, seule la
 * source change.
 *
 * ⚠️ Le serveur RÉSERVE en une requête : « Patiente suivante » propose une patiente, le serveur
 *    tranche. Deux conseillères ne tombent jamais sur la même.
 * ⚠️ Le nom vient du JETON et le jour du SERVEUR (heure de Paris) — jamais du navigateur.
 * ⚠️ Aucun contact sortant : « Appeler » est un lien `tel:` que 3CX compose ; ce client ne fait
 *    qu'en noter l'heure.
 */
import type { Relance } from '../types';
import {
  clePatiente, rubriqueDeSortie, motifDeSortie,
  type CodeResultat, type Demo, type EtatTache, type Suspension, type EntreeRouge, type Bascule, type DernierAppel, type PremierAppel, type Rubrique,
  type Reservation,
} from './appelsEquipe';
import { historiquePatiente, type HistoriquePatiente } from './controleApi';
import { jourLocal } from './format';
import type { ItvEquipe } from './itvEquipe';

const API_BASE = 'https://n8n.srv778935.hstgr.cloud';

/** Une ligne de `relance_appels_equipe` : un dossier, un jour. Dates en ISO UTC (`…Z`). */
export interface LigneEquipe {
  id: number;
  relance_id: number;
  jour: string;
  jour_parcours: number | null;
  pris_par: string | null;
  pris_par_login: string | null;
  pris_le: string | null;
  appele_le: string | null;
  resultat: CodeResultat | null;
  date_resultat: string | null;
  commentaire: string | null;
  fait_par: string | null;
  fait_par_login: string | null;
  fait_le: string | null;
  leve_le: string | null;
  leve_par: string | null;
  leve_motif: 'rappel' | 'manuel' | null;
  /** « Noté aussi dans ORTHOP » (2026-12-08). Absent d'un serveur d'avant : rien de coché. */
  orthop_le?: string | null;
  orthop_par?: string | null;
  /** Noté sans appel (« Mettre à jour sans appeler », 2026-12-10). Absent d'un serveur d'avant. */
  sans_appel?: boolean;
}

export interface EtatServeur {
  /** Le jour de travail, heure de Paris, selon le SERVEUR. */
  jour: string;
  /** Qui je suis pour le serveur : le nom affiché et l'identifiant de connexion du jeton. */
  moi: { par: string; login: string };
  /** Les lignes du jour, plus les RDV / promesses et listes rouges encore ouverts. */
  lignes: LigneEquipe[];
  /** Le nombre d'appels notés par l'équipe, par dossier, depuis toujours. */
  comptes: Record<string, number>;
  /** Le DERNIER appel noté par l'équipe, par dossier, tous jours confondus (qui, quand, résultat). */
  derniers?: Record<string, DernierAppel>;
  /**
   * L'ÉQUIPE (2026-12-08) : les comptes actifs du recouvrement et de la facturation. L'écran y
   * répartit les patientes (conseillère attitrée). Absente d'un serveur d'avant : pas d'attitrée.
   */
  equipe?: string[];
  /**
   * Le PREMIER appel noté par un compte actif de l'équipe, par dossier (2026-12-08) : il donne la
   * conseillère attitrée. Absent d'un serveur d'avant : pas d'attitrée.
   */
  premiers?: Record<string, PremierAppel>;
  /**
   * RÉSERVER SES MAMANS (2026-12-10) : les réservations actives, par fiche ORTHOP, et les comptes
   * de l'équipe (login + nom) pour le filtre « une collègue » et le relais. Absents d'un serveur d'avant.
   */
  reservations?: Record<string, Reservation>;
  equipe_comptes?: { login: string; par: string }[];
  /**
   * L'INTERVENTION ORTHOP AUTOMATIQUE (2026-12-14) — voir `itvEquipe.ts`. `itv_active` : allumée ET
   * activée pour mon compte ; `itv_allumee` : allumée, pour qui que ce soit ; `itvs` : la dernière
   * intervention du jour, par dossier (`relance_id`). Absents d'un serveur d'avant : l'écran ne change pas.
   */
  itv_active?: boolean;
  itv_allumee?: boolean;
  itvs?: Record<string, ItvEquipe>;
  /**
   * Le départ de la création automatique pour mon compte (ISO, plus tardif de l'allumage et de
   * l'activation du compte) : une note d'avant n'est jamais reprise, l'écran lui garde la case.
   */
  itv_depuis?: string;
}

/**
 * Un dossier dont la sortie du parcours vient de changer (liste rouge, « Invalide / bloqué »,
 * correction, retrait). L'écran l'applique tout de suite à sa liste, sans attendre la relecture.
 */
export interface SortieRelance { id: number; sorti_le: string | null; sorti_par: string | null; sorti_motif: string | null }

export type ReponseEquipe<T> =
  | { ok: true; data: T }
  | { ok: false; erreur: string; raison?: string; par?: string | null; ligne?: LigneEquipe | null };

async function poster<T>(token: string, corps: object, delai = 15000): Promise<ReponseEquipe<T>> {
  try {
    const r = await fetch(`${API_BASE}/webhook/dashboard-appels-equipe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(delai),
    });
    // ⚠️ Un webhook n8n répond 200 avec un corps VIDE quand la chaîne meurt avant `Respond`
    // (jeton refusé, paramètre invalide). Un 200 n'est donc PAS une preuve de succès.
    const txt = await r.text();
    if (!txt.trim()) return { ok: false, erreur: `réponse vide (HTTP ${r.status}) — session expirée, droits insuffisants, ou erreur du serveur` };
    if (!r.ok) return { ok: false, erreur: `le serveur a répondu ${r.status}` };
    const un = JSON.parse(txt);
    if (!un || un.ok !== true) {
      return { ok: false, erreur: String(un?.erreur || 'refusé par le serveur'), raison: un?.raison, par: un?.par ?? null, ligne: un?.ligne ?? null };
    }
    return { ok: true, data: un as T };
  } catch (e) {
    const nom = e instanceof Error ? e.name : '';
    return { ok: false, erreur: nom === 'TimeoutError' ? 'délai dépassé' : 'serveur injoignable' };
  }
}

// ── Réserver ses mamans (2026-12-10) ─────────────────────────────────────────────
// Le serveur accepte 200 fiches par appel : on découpe, on enchaîne (jamais en parallèle), on
// agrège. Un lot refusé arrête la suite et le dit, avec ce qui est déjà passé.
const LOT_FICHES = 200;
async function parLots<T>(token: string, benefs: string[], corps: (lot: string[]) => object, vide: T,
                          ajouter: (acc: T, d: T) => T): Promise<ReponseEquipe<T>> {
  let acc = vide, faites = 0;
  for (let i = 0; i < benefs.length; i += LOT_FICHES) {
    const lot = benefs.slice(i, i + LOT_FICHES);
    const r = await poster<T>(token, corps(lot), 30000);
    if (!r.ok) return { ...r, erreur: faites ? `${r.erreur} (après ${faites} fiches déjà traitées)` : r.erreur };
    acc = ajouter(acc, r.data);
    faites += lot.length;
  }
  return { ok: true, data: acc };
}
export interface ResultatReservation { reservees: string[]; deja: { benef: string; par: string }[]; hors_file: string[] }
export function reserverFiches(token: string, benefs: string[]) {
  return parLots<ResultatReservation>(token, benefs, lot => ({ action: 'reserver', benefs: lot }),
    { reservees: [], deja: [], hors_file: [] },
    (a, d) => ({ reservees: [...a.reservees, ...(d.reservees ?? [])], deja: [...a.deja, ...(d.deja ?? [])], hors_file: [...a.hors_file, ...(d.hors_file ?? [])] }));
}
/** Admin seulement : des fiches précises, ou toutes celles d'une agente (`de`), vers une agente (`a`) ou personne (null). */
export function reattribuerFiches(token: string, d: { benefs?: string[]; de?: string; a: string | null }) {
  if (!d.benefs?.length) return poster<{ modifiees: number }>(token, { action: 'reattribuer', de: d.de, a: d.a }, 30000);
  return parLots<{ modifiees: number }>(token, d.benefs, lot => ({ action: 'reattribuer', benefs: lot, a: d.a }),
    { modifiees: 0 }, (x, y) => ({ modifiees: x.modifiees + Number(y.modifiees || 0) }));
}

/**
 * La lecture de « Mes appels » attend 45 s (comme la liste des relances) : sous la pointe de 12h30,
 * n8n a mis jusqu'à 70 s le 15/12, et l'écran s'ouvrait sur « délai dépassé ». Les relectures, elles,
 * ne s'empilent plus (`relecture.ts`).
 */
export const DELAI_LECTURE_ETAT_MS = 45_000;
export function lireEtatEquipe(token: string) {
  return poster<EtatServeur>(token, { action: 'etat' }, DELAI_LECTURE_ETAT_MS);
}
export function prendreDossier(token: string, relanceId: number, jourParcours: number) {
  return poster<{ ligne: LigneEquipe }>(token, { action: 'prendre', relance_id: relanceId, jour_parcours: jourParcours });
}
export function libererDossier(token: string, relanceId: number) {
  return poster<{ libere: boolean }>(token, { action: 'liberer', relance_id: relanceId });
}
export function noterAppelLance(token: string, relanceId: number, jourParcours: number) {
  return poster<{ ligne: LigneEquipe }>(token, { action: 'appeler', relance_id: relanceId, jour_parcours: jourParcours });
}
export interface DemandeResultat {
  relance_id: number;
  /** Tous les dossiers de la patiente : le résultat s'écrit sur chacun, les crons lisent dossier par dossier. */
  ids: number[];
  jour_parcours: number;
  resultat: CodeResultat;
  /** RDV, promesse : obligatoire. « Jointe, va envoyer » : la date butoir, facultative (2026-12-08). */
  date_resultat?: string;
  commentaire: string;
  /** « Noté aussi dans ORTHOP » coché avec la note. */
  orthop?: boolean;
  /** « Mettre à jour sans appeler » (2026-12-10) : envoyé seulement s'il est vrai. */
  sans_appel?: boolean;
}
export function noterResultat(token: string, d: DemandeResultat) {
  return poster<{ ligne: LigneEquipe; dossiers: number; rappels_clos: number; declaration_posee: boolean; sorties: SortieRelance[] }>(token, { action: 'noter', ...d });
}
/** Cocher / décocher « Noté aussi dans ORTHOP » après la note : les lignes du jour de tous ses dossiers. */
export function marquerOrthop(token: string, relanceId: number, ids: number[], fait: boolean) {
  return poster<{ ligne: LigneEquipe | null; marquees: number }>(token, { action: 'orthop', relance_id: relanceId, ids: ids.slice(0, 30), fait });
}
/**
 * Lever une suspension, ou retirer de la liste rouge (`rouge`) / des « Invalide / bloqué »
 * (`invalide`) — ce qui REMET la patiente dans le parcours.
 */
export function leverEffet(token: string, ids: number[], quoi: 'suspension' | Rubrique) {
  return poster<{ levees: number; sorties: SortieRelance[] }>(token, { action: 'lever', ids, quoi: quoi === 'liste_rouge' ? 'rouge' : quoi });
}
/** Mettre en liste rouge (ou en « Invalide / bloqué ») hors d'un appel : la patiente sort du parcours. */
export function mettreEnListeRouge(token: string, ids: number[], rubrique: Rubrique, motif: string) {
  return poster<{ sorties: SortieRelance[]; deja: SortieRelance[] }>(token, { action: 'rouge', ids, rubrique, motif });
}
/** Les appels de l'équipe sur ces dossiers, tous jours confondus, du plus récent au plus ancien. */
export function dossierEquipe(token: string, ids: number[]) {
  return poster<{ lignes: LigneEquipe[] }>(token, { action: 'dossier', ids: ids.slice(0, 30) }, 20000);
}

/**
 * L'APERÇU du mail de relance de l'équipe (lot 3). Le texte est rendu par le serveur, seule source
 * du modèle : l'écran n'en garde aucune copie. ⚠️ L'envoi n'est pas activé (`envoi_actif: false`).
 */
export interface ApercuMail {
  de: string;
  repondre_a: string;
  a: string;
  objet: string;
  html: string;
  texte: string;
  /** Pourquoi il ne partirait pas (ordonnance reçue, sortie du parcours, couverte, pas d'adresse). */
  bloque: string[];
  /** Ce qui mérite un coup d'œil sans bloquer (« dit l'avoir envoyée »). */
  avertissements: string[];
  envoi_actif: boolean;
  /** Le modèle rendu (absent d'un serveur d'avant le 2026-12-08 : toujours la relance contentieux). */
  modele?: string;
}
/**
 * `modele` : l'un des cinq de `mailsEquipe.ts` (absent ⇒ la relance contentieux) ; `date` : la date
 * butoir ou celle du RDV, citée dans le mail ; `apresAppel` : « nous avons essayé de vous joindre ».
 */
export function apercuMail(token: string, ids: number[], opts: { modele?: string; date?: string | null; apresAppel?: boolean } = {}) {
  return poster<ApercuMail>(token, {
    action: 'mail', ids: ids.slice(0, 30), apercu: true,
    ...(opts.modele ? { modele: opts.modele } : {}), ...(opts.date ? { date: opts.date } : {}), ...(opts.apresAppel ? { apres_appel: true } : {}),
  }, 20000);
}

/** Une ligne des tableaux de bord : un nombre d'appels pour un jour, une personne et un résultat. */
export interface LigneStat {
  jour: string;
  /** Le nom — `null` pour une collègue quand on n'est pas admin (masqué PAR LE SERVEUR). */
  par: string | null;
  moi: boolean;
  /** `null` : appel lancé (clic sur « Appeler ») sans résultat noté. */
  resultat: CodeResultat | null;
  n: number;
  /** Résultat noté SANS APPEL (2026-12-10) : pas compté comme un appel. Absent d'un serveur d'avant. */
  sans_appel?: boolean;
}
/** Une ordonnance reçue dans les 30 jours après un appel noté, attribuée au dernier appel. */
/**
 * Les mêmes appels, par ÉTAPE du parcours (J+N le jour de l'appel) ou par HEURE de Paris (celle du
 * clic sur « Appeler », sinon de la note) — points 5 et 6, serveur du 2026-12-04.
 */
export interface LigneStatEtape { etape: number | null; par: string | null; moi: boolean; resultat: CodeResultat | null; sans_appel?: boolean; n: number }
export interface LigneStatHeure { heure: number | null; par: string | null; moi: boolean; resultat: CodeResultat | null; sans_appel?: boolean; n: number }
export interface RecueStat {
  relance_id: number | null;
  nom: string | null;
  prenom: string | null;
  recue_le: string;
  appel_jour: string;
  resultat: CodeResultat;
  /** Le J+N du dernier appel noté avant l'ordonnance (absent d'un serveur d'avant le 2026-12-04). */
  etape?: number | null;
  par: string | null;
  moi: boolean;
}
export interface StatsEquipe {
  du: string;
  au: string;
  aujourdhui: string;
  admin: boolean;
  moi: { par: string; login: string };
  appels: LigneStat[];
  /** ⚠️ Optionnels : un serveur d'avant le 2026-12-04 ne les renvoie pas. */
  etapes?: LigneStatEtape[];
  heures?: LigneStatHeure[];
  recues: RecueStat[];
}
export function statsEquipe(token: string, du: string, au: string) {
  return poster<StatsEquipe>(token, { action: 'stats', du, au }, 30000);
}

/**
 * L'historique d'une patiente AVEC les appels de l'équipe : celui du Contrôle (appels de l'IA,
 * écrits, signalements, gestes) et celui de « Mes appels ». On demande les appels de l'équipe sur
 * TOUS les dossiers rendus par l'historique (il est élargi au même bénéficiaire ORTHOP).
 * ⚠️ Si seuls les appels de l'équipe manquent, on rend quand même l'historique, et on le dit.
 */
export async function historiqueAvecEquipe(token: string, ids: number[]): Promise<
  { ok: true; h: HistoriquePatiente; equipe: LigneEquipe[]; erreurEquipe: string } | { ok: false; erreur: string }
> {
  const h = await historiquePatiente(token, ids);
  if (!h.ok) return { ok: false, erreur: h.erreur };
  const tous = [...new Set([...ids, ...h.data.lignes.map(l => l.id)])];
  const e = await dossierEquipe(token, tous);
  return e.ok ? { ok: true, h: h.data, equipe: e.data.lignes, erreurEquipe: '' } : { ok: true, h: h.data, equipe: [], erreurEquipe: e.erreur };
}

/** Une ligne du serveur, vue comme l'état d'une tâche de l'écran. */
export function ligneVersTache(l: LigneEquipe): EtatTache {
  return {
    prisPar: l.pris_par ?? undefined,
    prisLe: l.pris_le ?? undefined,
    appeleLe: l.appele_le ?? undefined,
    resultat: l.resultat ?? undefined,
    dateResultat: l.date_resultat ?? undefined,
    commentaire: l.commentaire ?? undefined,
    faitPar: l.fait_par ?? undefined,
    faitLe: l.fait_le ?? undefined,
    orthop: l.orthop_le ? true : undefined,
    sansAppel: l.sans_appel ? true : undefined,
  };
}

/** Remplace (ou ajoute) une ligne dans l'état, sans attendre la relecture complète. */
export function avecLigne(e: EtatServeur, l: LigneEquipe): EtatServeur {
  const autres = e.lignes.filter(x => !(x.relance_id === l.relance_id && x.jour === l.jour));
  return { ...e, lignes: [...autres, l] };
}

/**
 * L'état du serveur dans la forme de l'écran.
 *
 *   taches       les lignes DU JOUR, indexées `id|jour` comme dans la maquette
 *   suspensions  par PATIENTE : son dernier RDV / sa dernière promesse non levés à la main. Levé
 *                par un rappel (`leve_motif = 'rappel'`), il reste connu avec `rappelFait` : c'est
 *                le contexte affiché le jour du rappel.
 *   listeRouge   par PATIENTE : sortie du parcours en « Liste rouge » ou « Invalide / bloqué »
 *                (préfixe de `sorti_motif`), lue dans les RELANCES — plus dans ces lignes
 *   derniers     le dernier appel noté par l'équipe, par dossier (tous jours confondus)
 *   basculees    ⚠️ toujours la maquette (local) : la bascule J+30 n'est pas encore en base
 */
export function etatVersDemo(e: EtatServeur, relances: Relance[], basculees: Record<string, Bascule>): Demo {
  const parId = new Map(relances.map(r => [r.id, r]));
  const taches: Record<string, EtatTache> = {};
  const suspensions: Record<string, Suspension> = {};
  const listeRouge: Record<string, EntreeRouge> = {};
  const rappelAujourdhui = new Set<string>();

  const triees = [...e.lignes].sort((a, b) => (a.fait_le ?? a.jour).localeCompare(b.fait_le ?? b.jour) || a.id - b.id);
  for (const l of triees) {
    if (l.jour === e.jour) taches[l.relance_id + '|' + l.jour] = ligneVersTache(l);
    const r = parId.get(l.relance_id);
    if (!r) continue;   // dossier hors des données chargées (purgé, ou plus servi par l'API)
    const cleP = clePatiente(r);
    // `jointe_envoie` + date : la date butoir de l'envoi promis (2026-12-08). Un serveur d'avant ne
    // l'enregistre pas (`date_resultat` reste vide) : sans effet tant qu'il n'est pas déployé.
    if ((l.resultat === 'rdv' || l.resultat === 'promesse' || l.resultat === 'jointe_envoie') && l.date_resultat && l.leve_motif !== 'manuel') {
      const leveLe = l.leve_le ? jourLocal(l.leve_le) : '';
      if (l.leve_motif === 'rappel' && leveLe === e.jour) rappelAujourdhui.add(cleP);
      // Triées par date de saisie : la plus récente l'emporte. Si elle remplace le RDV / la
      // promesse rappelé AUJOURD'HUI, elle en garde le type : la patiente reste dans sa rubrique.
      const prec = suspensions[cleP];
      const rappelDe = prec?.rappelFait && prec.rappelLe === e.jour ? (prec.rappelDe ?? prec.type) : undefined;
      suspensions[cleP] = {
        type: l.resultat === 'jointe_envoie' ? 'envoi' : l.resultat, date: l.date_resultat, par: l.fait_par ?? '—', le: l.fait_le ?? '',
        commentaire: l.commentaire ?? undefined,
        rappelFait: l.leve_motif === 'rappel',
        rappelLe: l.leve_motif === 'rappel' ? leveLe : undefined,
        rappelDe,
      };
    }
  }
  // Un nouveau RDV noté PENDANT un rappel : la patiente reste dans les « Rappels » de la journée.
  for (const cleP of rappelAujourdhui) {
    const s = suspensions[cleP];
    if (s && !s.rappelFait) s.rappelLe = e.jour;
  }
  // ⚠️⚠️ LA LISTE ROUGE SE LIT SUR LA SORTIE DU PARCOURS (`relances.sorti_*`), plus sur les lignes
  // « refus » / « numéro invalide » : une remise dans le parcours depuis le Contrôle la retire
  // ainsi d'elle-même, et ce qu'affiche l'écran est exactement ce que lisent les crons.
  for (const r of relances) {
    const rubrique = rubriqueDeSortie(r);
    if (!rubrique) continue;
    const cleP = clePatiente(r);
    if (listeRouge[cleP]) continue;
    const texte = motifDeSortie(r);
    // Les deux textes posés par un résultat d'appel (serveur, `LIBELLE_RESULTAT_ROUGE`).
    const motif = texte.startsWith('refus à l’appel') ? 'refus' : texte.startsWith('numéro invalide ou bloqué, noté') ? 'numero_invalide' : 'manuel';
    listeRouge[cleP] = { rubrique, motif, par: r.sorti_par ?? '—', le: r.sorti_le ?? '', texte, sortie: true };
  }
  return { taches, suspensions, listeRouge, basculees, derniers: e.derniers ?? {}, premiers: e.premiers, reservations: e.reservations };
}

/** Applique à la liste des relances les sorties renvoyées par le serveur (sans attendre la relecture). */
export function avecSorties(relances: Relance[], sorties: SortieRelance[]): Relance[] {
  if (sorties.length === 0) return relances;
  const parId = new Map(sorties.map(s => [s.id, s]));
  return relances.map(r => {
    const s = parId.get(r.id);
    return s ? { ...r, sorti_le: s.sorti_le, sorti_par: s.sorti_par, sorti_motif: s.sorti_motif } : r;
  });
}
