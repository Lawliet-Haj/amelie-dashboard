/**
 * LES APPELS DE L'ÉQUIPE RECOUVREMENT — le parcours V2, la file du jour, et ce qui l'entoure.
 *
 * ⚠️⚠️ MAQUETTE (2026-11-30), EN ATTENTE DE VALIDATION. Le calendrier suit le document
 * « Parcours de relance automatisé V2 » : un appel CHAQUE JOUR de J+1 à J+29, seul l'appelant
 * change. L'équipe appelle à J+4, J+7 et chaque jour de J+11 à J+29 ; l'IA les autres jours, et en
 * relais les jours de l'équipe. J+30 est la bascule LTTC : la relance s'arrête à J+29.
 *
 * Toutes les phases sont dans la maquette (décision du 2026-11-30), SAUF l'IA quotidienne. Le relais
 * (2026-12-07) : quand l'équipe note « Messagerie » ou « Pas de réponse », l'IA la rappelle une fois
 * le même jour, 30 min après, jamais après 17h — et les crons J+7 / J+14 n'appellent plus.
 * Voir `relaisApresNote()`.
 *
 * ⚠️⚠️ L'ÉQUIPE N'EST PAS UN RAIL, et elle ne doit PAS entrer dans `RAILS` : `railDeRelance()`
 * y choisit l'agent IA du bouton « Appeler » (`estRailJ7`) et ses tuiles comptent ce que les
 * crons appellent. Elle se place en revanche sur la MÊME échelle : l'écart passe par
 * `ecartEcheance()`, seul dépositaire de la conversion J+N → `date_echeance`.
 *
 * ⚠️ Comme `controle.ts`, ce fichier ne dépend pas de React : les chiffres de l'écran se
 * contrôlent en important la fonction que l'écran appelle, sans en recopier la règle.
 */
import type { Relance } from '../types';
import type { Ton } from '../ui/Chip';
import {
  RAILS_RELANCES, ecartEcheance, enServiceLe, estSortie, sortieManuelle, couverteAujourdhui,
  type Rail,
} from './rails';
import { canalAppel, canalSms, canalMail, type EtatCanal } from './controle';
import { aujourdhuiIso, decalerJours, ecartJours, isFixe, jourSemaineIso } from './format';

// ── Le calendrier V2 ────────────────────────────────────────────────────────────

export type Intervenant = 'ia' | 'equipe' | 'ecrit' | 'decision';
/**
 *   en-service — tourne déjà en production
 *   phase-1    — dans la maquette, à construire en premier
 *   phase-2    — l'IA quotidienne (J+2, J+3, J+5…) : NON activée pour l'instant
 *   plus-tard  — hors de l'IT ou à créer (bascule, LRE, mise en demeure)
 */
export type Phase = 'en-service' | 'phase-1' | 'phase-2' | 'plus-tard';

export interface ActionCalendrier { intervenant: Intervenant; texte: string; phase: Phase }
export interface SegmentCalendrier {
  /** J+N de début et de fin, comptés depuis la FIN DE LOCATION — comme les rails. */
  de: number;
  a: number;
  actions: ActionCalendrier[];
}

export const CALENDRIER_V2: SegmentCalendrier[] = [
  { de: 1, a: 1, actions: [
    { intervenant: 'ia', texte: 'Appel IA', phase: 'en-service' },
    { intervenant: 'ecrit', texte: 'SMS et mail après l’appel', phase: 'en-service' },
  ] },
  { de: 2, a: 3, actions: [{ intervenant: 'ia', texte: 'Appel IA chaque jour (non activé)', phase: 'phase-2' }] },
  { de: 4, a: 4, actions: [
    { intervenant: 'equipe', texte: '1er appel de l’équipe', phase: 'phase-1' },
    { intervenant: 'ia', texte: 'IA en relais si l’équipe ne la joint pas (30 min après, avant 17h)', phase: 'phase-1' },
  ] },
  { de: 5, a: 6, actions: [{ intervenant: 'ia', texte: 'Appel IA chaque jour (non activé)', phase: 'phase-2' }] },
  { de: 7, a: 7, actions: [
    { intervenant: 'equipe', texte: 'Appel de l’équipe', phase: 'phase-1' },
    // L'appel IA de 12h30 disparaît (2026-12-07) : l'IA ne passe plus qu'en relais de l'équipe.
    { intervenant: 'ia', texte: 'IA en relais si l’équipe ne la joint pas (30 min après, avant 17h)', phase: 'phase-1' },
    { intervenant: 'ecrit', texte: 'SMS (après le relais, sinon à 14h45)', phase: 'en-service' },
  ] },
  { de: 8, a: 10, actions: [{ intervenant: 'ia', texte: 'Appel IA chaque jour (non activé)', phase: 'phase-2' }] },
  { de: 11, a: 29, actions: [
    { intervenant: 'equipe', texte: 'Appel de l’équipe chaque jour', phase: 'phase-1' },
    { intervenant: 'ia', texte: 'IA en relais si l’équipe ne la joint pas (30 min après, avant 17h)', phase: 'phase-1' },
    { intervenant: 'ecrit', texte: 'Mail contentieux J+14 (en service) et J+21 (à créer)', phase: 'phase-1' },
  ] },
  { de: 30, a: 30, actions: [{ intervenant: 'decision', texte: 'Bascule LTTC par l’équipe, aucune relance', phase: 'phase-1' }] },
  { de: 33, a: 33, actions: [{ intervenant: 'decision', texte: 'LRE par le service administratif', phase: 'plus-tard' }] },
  { de: 40, a: 40, actions: [{ intervenant: 'ecrit', texte: 'SMS de mise en demeure', phase: 'plus-tard' }] },
];

/**
 * Les jours où l'équipe appelle : J+4, J+7, puis chaque jour de J+11 à J+29.
 * ⚠️ Tirés du calendrier lui-même : un seul endroit dit quels jours sont ceux de l'équipe.
 */
export const JOURS_EQUIPE: number[] = CALENDRIER_V2
  .filter(s => s.actions.some(a => a.intervenant === 'equipe' && (a.phase === 'phase-1' || a.phase === 'en-service')))
  .flatMap(s => Array.from({ length: s.a - s.de + 1 }, (_, i) => s.de + i));
export const LIBELLE_JOURS_EQUIPE = 'J+4, J+7 et de J+11 à J+29';

/**
 * ⚠️ UNE ÉTAPE DE L'ÉQUIPE DURE JUSQU'À L'APPEL (2026-12-07). Un dossier entre dans le groupe de
 * son étape le jour J et y RESTE tant que l'équipe n'a pas noté d'appel, au plus jusqu'à la veille
 * de l'étape suivante : J+4 → J+4 à J+6, J+7 → J+7 à J+10 ; de J+11 à J+29, l'équipe appelle chaque
 * jour, la fenêtre ne dure donc qu'un jour.
 * Sans cela, un J+4 tombé un samedi, un dimanche, un jour férié (25/12, 1/01) ou simplement pas
 * terminé devenait J+5 le lendemain — jour sans appel de l'équipe — et la patiente n'avait aucun
 * appel humain avant J+7.
 * Tirée de `JOURS_EQUIPE` : aucune copie des jours de l'équipe.
 * Rend, pour chaque écart sur `date_echeance`, l'écart de l'étape dont la fenêtre le contient.
 */
/**
 * Le J+N ENREGISTRÉ avec un appel de l'équipe : celui de l'ÉTAPE, pas du jour. Un J+4 rattrapé à
 * J+6 compte donc dans la ligne J+4 de « Activité équipe » — c'est l'étape qu'on veut mesurer.
 */
export const jourDeLEtape = (t: { jourParcours: number; retard?: number }): number => t.jourParcours - (t.retard ?? 0);

/**
 * ⚠️ À POSER LE JOUR DE LA MISE EN SERVICE (AAAA-MM-JJ). Une étape d'AVANT cette date n'est pas
 * rattrapée : l'équipe n'existait pas encore, sinon le premier jour tous les J+5, J+6, J+8, J+9 et
 * J+10 arriveraient d'un coup « en retard » (mesure du lundi 2026-12-07 : 83 dossiers de plus au
 * J+4, 50 de plus au J+7). `null` : pas de limite.
 */
export const DEBUT_RATTRAPAGE_EQUIPE: string | null = '2026-12-09';

export function etapesEquipeParEcart(): Map<number, number> {
  const ecarts = [...JOURS_EQUIPE].sort((a, b) => a - b).map(jour => ecartEcheance({ jour }));
  const m = new Map<number, number>();
  ecarts.forEach((e, i) => {
    const fin = i + 1 < ecarts.length ? ecarts[i + 1] - 1 : e;
    for (let x = e; x <= fin; x++) m.set(x, e);
  });
  return m;
}

/** Les dossiers anciens (au-delà de J+30) : l'équipe les appelle deux fois par semaine. */
export const JOURS_ANCIENS_ISO = [2, 5];           // mardi, vendredi (exemple du document)
export const LIBELLE_JOURS_ANCIENS = 'le mardi et le vendredi';
/** Une suspension (RDV, promesse) ne peut pas dépasser ce délai — « plafond à fixer » (point 4). */
export const PLAFOND_SUSPENSION_JOURS = 15;
/** La bascule LTTC : J+30. On la garde affichée trois jours, pour qu'un week-end ne la fasse pas oublier. */
export const JOUR_BASCULE = 30;

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Même patiente = mêmes neuf derniers chiffres ET même nom — jamais le numéro seul (deux sœurs). */
export const clePatiente = (r: Relance) =>
  String(r.telephone || '').replace(/\D/g, '').slice(-9) + '|' + sansAccents([r.nom, r.prenom].filter(Boolean).join(' '));

/** Encore dans le parcours, et rien ne s'oppose à la contacter : les exclusions des crons. */
function contactable(r: Relance, auj: string): boolean {
  return !estSortie(r) && !sortieManuelle(r) && !couverteAujourdhui(r, auj) && !r.ordonnance_deja_envoyee && Boolean(r.telephone);
}

/** Combien de PATIENTES seraient à contacter aujourd'hui dans ce segment du parcours. */
export function aContacterDansLeSegment(relances: Relance[], s: SegmentCalendrier, auj: string = aujourdhuiIso()): number {
  const min = ecartEcheance({ jour: s.de });
  const max = ecartEcheance({ jour: s.a });
  const vues = new Set<string>();
  for (const r of relances) {
    if (!r.date_echeance) continue;
    const e = ecartJours(r.date_echeance, auj);
    if (e < min || e > max || !contactable(r, auj)) continue;
    vues.add(clePatiente(r));
  }
  return vues.size;
}

// ── Ce que l'équipe note après un appel (page 5 du document V2) ────────────────

export type CodeResultat =
  | 'jointe_envoie' | 'jointe_deja' | 'rdv' | 'promesse' | 'messagerie' | 'pas_de_reponse' | 'refus' | 'numero_invalide'
  | 'ordonnance_recue';

export interface Resultat {
  code: CodeResultat;
  libelle: string;
  ton: Ton;
  /** Une date est demandée : celle du RDV médical, ou de la promesse de paiement. */
  avecDate: boolean;
  /** La patiente a été jointe : compte dans le taux de contact. */
  jointe: boolean;
  /** Ce que ce résultat déclenche — affiché au survol. */
  effet: string;
  /** Proposé seulement avec « Mettre à jour sans appeler » (2026-12-10) : jamais un résultat d'appel. */
  sansAppelSeul?: boolean;
}

export const RESULTATS: Resultat[] = [
  { code: 'jointe_envoie', libelle: 'Jointe, va envoyer', ton: 'ok', avecDate: false, jointe: true,
    effet: 'Elle s’engage à envoyer son ordonnance. Elle reste dans la file tant qu’ORTHOP ne l’a pas reçue.' },
  { code: 'jointe_deja', libelle: 'Dit l’avoir envoyée', ton: 'attente', avecDate: false, jointe: true,
    effet: 'Comme quand elle le dit à l’IA : plus aucune relance, et la vérification part dans le Contrôle.' },
  { code: 'rdv', libelle: 'RDV médical', ton: 'encours', avecDate: true, jointe: true,
    effet: 'Les relances sont suspendues jusqu’à cette date. Le lendemain, elle revient en « Rappel » avec le contexte.' },
  { code: 'promesse', libelle: 'Promesse de paiement', ton: 'encours', avecDate: true, jointe: true,
    effet: 'Les relances sont suspendues jusqu’à cette date. Le lendemain, elle revient en « Rappel » avec le contexte.' },
  { code: 'messagerie', libelle: 'Messagerie', ton: 'neutre', avecDate: false, jointe: false,
    effet: 'L’IA la rappelle une fois aujourd’hui, au moins 30 min après votre note (pas de relais pour une note après 16h30).' },
  { code: 'pas_de_reponse', libelle: 'Pas de réponse', ton: 'neutre', avecDate: false, jointe: false,
    effet: 'L’IA la rappelle une fois aujourd’hui, au moins 30 min après votre note (pas de relais pour une note après 16h30).' },
  { code: 'refus', libelle: 'Refus', ton: 'echec', avecDate: false, jointe: true,
    effet: 'Elle sort du parcours (plus aucun appel IA, SMS ni mail) et part en liste rouge, transmise au service administratif.' },
  // ⚠️ Libellé « Invalide / bloqué » (réunion du 2026-12-02) : numéro inexistant, coupé, ou qui
  // bloque nos appels. Le CODE reste `numero_invalide` : c'est celui de la base et des crons.
  { code: 'numero_invalide', libelle: 'Invalide / bloqué', ton: 'echec', avecDate: false, jointe: false,
    effet: 'Numéro invalide, coupé ou qui bloque nos appels : elle sort du parcours et part dans « Invalide / bloqué », à corriger dans ORTHOP.' },
  // « Ordonnance reçue » (2026-12-10, demande de l'équipe) : l'ordonnance est arrivée par un autre
  // moyen. Seulement sans appel ; le serveur refuse ce code après un appel.
  { code: 'ordonnance_recue', libelle: 'Ordonnance reçue', ton: 'ok', avecDate: false, jointe: false, sansAppelSeul: true,
    effet: 'L’ordonnance est arrivée (mail, chatbot, courrier…) : elle sort du parcours, plus aucun appel, SMS ni mail sur cette période. Pensez à l’enregistrer dans ORTHOP. Un autre résultat noté aujourd’hui l’y remet.' },
];

/** Les résultats proposés sur la fiche : « Ordonnance reçue » seulement en « Mettre à jour sans appeler ». */
export function resultatsProposes(sansAppel: boolean): Resultat[] {
  return RESULTATS.filter(r => sansAppel || !r.sansAppelSeul);
}

/**
 * Les résultats ne se notent que 15 secondes après le clic sur « Appeler » (réunion du
 * 2026-12-02) : on ne note pas « Messagerie » ou « Pas de réponse » sans avoir laissé sonner.
 * ⚠️ Écran seulement : le serveur n'en sait rien, et corriger un résultat déjà noté n'attend pas.
 */
export const VERROU_RESULTAT_SECONDES = 15;
/**
 * Les résultats sont-ils encore grisés ? Oui tant que « Appeler » n'a pas été cliqué (et 15 s après),
 * sauf pour une CORRECTION d'un résultat déjà noté, et sauf « Mettre à jour sans appeler »
 * (2026-12-10, demande de l'équipe) : tous les résultats tout de suite, notés « sans appel ».
 */
export function resultatsVerrouilles({ dejaFait, sansAppel, resteSecondes }: { dejaFait: boolean; sansAppel: boolean; resteSecondes: number | null }): boolean {
  return !dejaFait && !sansAppel && (resteSecondes === null || resteSecondes > 0);
}

export function resultatParCode(code: string | undefined): Resultat | undefined {
  return RESULTATS.find(r => r.code === code);
}

// ── L'état de la maquette ───────────────────────────────────────────────────────

export interface EtatTache {
  prisPar?: string;
  prisLe?: string;
  appeleLe?: string;
  resultat?: CodeResultat;
  dateResultat?: string;
  commentaire?: string;
  faitPar?: string;
  faitLe?: string;
  /** Le J+N du parcours le jour de l'appel (démo, depuis le 2026-12-04 : « Activité équipe » par étape). */
  jourParcours?: number;
  /** MAQUETTE (2026-12-08) : l'appel a aussi été reporté dans ORTHOP (démo seulement). */
  orthop?: boolean;
  /** Le résultat a été noté SANS APPEL (« Mettre à jour sans appeler », 2026-12-10). */
  sansAppel?: boolean;
  /**
   * MAQUETTE (2026-12-08) : le mail parti avec la note (`auto`) ou depuis le bouton « Mail ».
   * ⚠️ Démo : RIEN ne part, l'envoi est simulé. Un seul mail par patiente et par jour.
   */
  mail?: { modele: string; objet: string; le: string; auto: boolean };
}
/**
 * `envoi` : « Jointe, va envoyer » avec une DATE BUTOIR (maquette du 2026-12-08, mail du client) —
 * pas de relance jusqu'à cette date ; si l'ordonnance n'est pas arrivée, elle revient le lendemain
 * en « Rappel envoi promis ». Le serveur l'enregistre (`date_resultat`, bornée à +15 jours) depuis
 * le 2026-12-08.
 */
export type TypeSuspension = 'rdv' | 'promesse' | 'envoi';
export const LIBELLE_SUSPENSION: Record<TypeSuspension, string> = {
  rdv: 'RDV médical', promesse: 'Promesse de paiement', envoi: 'Envoi promis',
};
/** La date butoir proposée par défaut pour un envoi promis : dans 3 jours (modifiable). */
export const DATE_BUTOIR_ENVOI_JOURS = 3;
export interface Suspension {
  type: TypeSuspension;
  /** La date du RDV ou de la promesse : relances suspendues jusqu'à ce jour inclus. */
  date: string;
  par: string;
  le: string;
  commentaire?: string;
  /** Le rappel du lendemain a été fait : la patiente retrouve le parcours normal. */
  rappelFait?: boolean;
  /** Le jour où ce rappel a été fait : elle reste dans les « Rappels » de ce jour-là, notée. */
  rappelLe?: string;
  /**
   * Un NOUVEAU RDV ou une nouvelle promesse noté pendant le rappel remplace la suspension : on
   * garde ici le type du rappel fait aujourd'hui, pour que la patiente reste dans SA rubrique
   * (« Rappel RDV médical » ou « Rappel promesse ») le reste de la journée.
   */
  rappelDe?: TypeSuspension;
}
/**
 * ⚠️⚠️ LISTE ROUGE ET « INVALIDE / BLOQUÉ » SORTENT LA PATIENTE DU PARCOURS (réunion du 2026-12-02) :
 * en réel, c'est `relances.sorti_le` — le mécanisme de « Sortir du parcours », lu par tous les
 * crons et boutons d'envoi. La RUBRIQUE se lit sur le préfixe de `sorti_motif`, écrit par le
 * serveur `dashboard-appels-equipe` (mêmes chaînes, à garder identiques) : une remise dans le
 * parcours depuis le Contrôle la retire donc d'elle-même de la liste.
 */
export type Rubrique = 'liste_rouge' | 'invalide';
export const PREFIXE_SORTIE: Record<Rubrique, string> = { liste_rouge: 'Liste rouge : ', invalide: 'Invalide / bloqué : ' };
export const LIBELLE_RUBRIQUE: Record<Rubrique, string> = { liste_rouge: 'Liste rouge', invalide: 'Invalide / bloqué' };
/** La rubrique où la patiente a été sortie du parcours, ou `null` (dans le parcours, ou sortie pour une autre raison). */
export function rubriqueDeSortie(r: Pick<Relance, 'sorti_le' | 'sorti_motif'>): Rubrique | null {
  if (!r.sorti_le || !r.sorti_motif) return null;
  if (r.sorti_motif.startsWith(PREFIXE_SORTIE.liste_rouge)) return 'liste_rouge';
  if (r.sorti_motif.startsWith(PREFIXE_SORTIE.invalide)) return 'invalide';
  return null;
}
/** Le motif écrit après le préfixe : « refus à l’appel — … », ou ce que la conseillère a tapé. */
export function motifDeSortie(r: Pick<Relance, 'sorti_motif'>): string {
  const m = r.sorti_motif ?? '';
  for (const p of Object.values(PREFIXE_SORTIE)) if (m.startsWith(p)) return m.slice(p.length);
  return m;
}

export interface EntreeRouge {
  rubrique: Rubrique;
  /** D'où elle vient : un résultat d'appel, la règle automatique (démo), ou le bouton. */
  motif: 'refus' | 'numero_invalide' | 'examen' | 'manuel';
  par: string;
  le: string;
  commentaire?: string;
  /** Le motif complet, tel qu'écrit dans la sortie du parcours. */
  texte?: string;
  /** Elle est réellement sortie du parcours (`sorti_le`). Faux pour une entrée d'avant le 2026-12-02. */
  sortie?: boolean;
}
export interface Bascule { par: string; le: string }

/** Le dernier appel NOTÉ par l'équipe sur une patiente, tous jours confondus (réunion du 2026-12-02). */
export interface DernierAppel {
  par: string;
  /** Quand le résultat a été noté (ISO UTC). */
  le: string;
  /** Le jour de travail (Paris) de cet appel. */
  jour: string;
  resultat: CodeResultat;
  date_resultat?: string | null;
  commentaire?: string | null;
  /** Noté sans appel (2026-12-10). Absent d'un serveur d'avant : un appel. */
  sans_appel?: boolean;
}

/** Le plus récent des derniers appels de ses dossiers : une patiente est appelée une fois pour tous. */
export function dernierAppelEquipe(ids: number[], derniers: Record<string, DernierAppel> | undefined): DernierAppel | null {
  let d: DernierAppel | null = null;
  for (const id of ids) {
    const x = derniers?.[String(id)];
    if (x && (!d || x.le > d.le)) d = x;
  }
  return d;
}

/**
 * ⚠️ MAQUETTE : rien de ceci ne part au serveur. Le stockage local sert seulement à ce que la
 * démonstration survive à un rechargement. En production, ces états vivront en base et le nom
 * viendra du JETON, comme pour « Traiter ».
 *
 * `taches` est indexé par `id|jour` (un appel par jour) ; le reste par PATIENTE (`clePatiente`),
 * parce qu'une suspension ou une liste rouge vaut pour tous ses dossiers.
 */
export interface Demo {
  taches: Record<string, EtatTache>;
  suspensions: Record<string, Suspension>;
  listeRouge: Record<string, EntreeRouge>;
  basculees: Record<string, Bascule>;
  /** Le dernier appel noté par l'équipe, par DOSSIER (id) : du serveur en réel, des tâches en démo. */
  derniers?: Record<string, DernierAppel>;
  /**
   * Le PREMIER appel noté par l'équipe, par DOSSIER : c'est lui qui donne la conseillère attitrée
   * (`attitreeDe`). Absent d'un serveur d'avant : pas d'attitrée du tout, plutôt qu'une fausse.
   */
  premiers?: Record<string, PremierAppel>;
  /**
   * RÉSERVER SES MAMANS (2026-12-10) : les réservations ACTIVES, par fiche ORTHOP (`orthop_benef`).
   * Absent d'un serveur d'avant : l'écran garde alors l'ancienne ligne « attitrées ».
   */
  reservations?: Record<string, Reservation>;
}
/**
 * Une maman réservée par une agente de l'équipe, pour son parcours en cours (J+4 → J+29). C'est
 * une INFORMATION, pas un verrou : une collègue absente peut être relayée par plusieurs agentes.
 */
export interface Reservation {
  par: string;
  login: string;
  le: string;
  origine: 'choix' | 'appel' | 'reprise' | 'admin';
  /** L'échéance du parcours réservé (`date_echeance` la plus récente de la fiche). */
  echeance_ref: string;
}
/** Le premier appel noté sur un dossier par une conseillère de l'équipe (`etat.premiers`). */
export interface PremierAppel {
  par: string;
  login?: string;
  /** Quand le résultat a été noté (ISO UTC). */
  le: string;
}
export const DEMO_VIDE: Demo = { taches: {}, suspensions: {}, listeRouge: {}, basculees: {} };
const CLE_DEMO = 'demo_appels_equipe_v3';

/**
 * Le mode réel / démo de « Mes appels », mémorisé dans ce navigateur. La page « Activité équipe »
 * (menu) le SUIT sans le proposer : on choisit le mode là où l'on travaille, pas là où l'on lit.
 */
export const CLE_MODE_EQUIPE = 'appels_equipe_mode';
export function lireModeEquipe(): 'reel' | 'demo' {
  try { return localStorage.getItem(CLE_MODE_EQUIPE) === 'demo' ? 'demo' : 'reel'; } catch { return 'reel'; }
}
export function ecrireModeEquipe(m: 'reel' | 'demo'): void {
  try { localStorage.setItem(CLE_MODE_EQUIPE, m); } catch { /* navigation privée */ }
}

export function lireDemo(): Demo {
  try {
    const d = { ...DEMO_VIDE, ...(JSON.parse(localStorage.getItem(CLE_DEMO) || '{}') as Partial<Demo>) };
    // Une démo enregistrée avant le 2026-12-02 n'avait pas de rubrique : on la déduit du motif.
    for (const e of Object.values(d.listeRouge)) e.rubrique ??= e.motif === 'numero_invalide' ? 'invalide' : 'liste_rouge';
    return d;
  } catch { return { ...DEMO_VIDE }; }
}

/** En démo : le dernier appel noté de chaque dossier, d'après les tâches enregistrées dans ce navigateur. */
export function derniersDesTaches(taches: Record<string, EtatTache>): Record<string, DernierAppel> {
  const out: Record<string, DernierAppel> = {};
  for (const [cle, e] of Object.entries(taches)) {
    if (!e.resultat || !e.faitLe) continue;
    const [id, jour] = cle.split('|');
    if (!out[id] || e.faitLe > out[id].le) {
      out[id] = { par: e.faitPar ?? '—', le: e.faitLe, jour, resultat: e.resultat, date_resultat: e.dateResultat ?? null, commentaire: e.commentaire ?? null,
                  ...(e.sansAppel ? { sans_appel: true } : {}) };
    }
  }
  return out;
}
/** En démo : le premier appel noté de chaque dossier, d'après les tâches de ce navigateur. */
export function premiersDesTaches(taches: Record<string, EtatTache>): Record<string, PremierAppel> {
  const out: Record<string, PremierAppel> = {};
  for (const [cle, e] of Object.entries(taches)) {
    if (!e.resultat || !e.faitLe || !e.faitPar) continue;
    const id = cle.split('|')[0];
    if (!out[id] || e.faitLe < out[id].le) out[id] = { par: e.faitPar, le: e.faitLe };
  }
  return out;
}
export function ecrireDemo(d: Demo): void {
  try { localStorage.setItem(CLE_DEMO, JSON.stringify(d)); } catch { /* navigation privée : la démo reste en mémoire */ }
}

/** Suspendue ce jour-là : un RDV ou une promesse dont la date n'est pas encore passée. */
export function suspendue(s: Suspension | undefined, auj: string): boolean {
  return Boolean(s && !s.rappelFait && auj <= s.date);
}
/** Le rappel contextualisé est dû : la date est passée et personne ne l'a encore rappelée. */
export function rappelDu(s: Suspension | undefined, auj: string): boolean {
  return Boolean(s && !s.rappelFait && auj > s.date);
}

// ── La conseillère référente ────────────────────────────────────────────────────

/** Les collègues jouées en démo, à côté de soi (« Mes appels » et « Activité équipe »). */
export const COLLEGUES_DEMO = ['Collègue A', 'Collègue B'];

/**
 * LA CONSEILLÈRE ATTITRÉE d'une patiente (2026-12-08, décision de l'utilisateur) : on n'attribue
 * plus par tirage. Elle revient à la PREMIÈRE conseillère de l'équipe qui a NOTÉ un appel avec elle
 * (le plus souvent à J+4), et le reste jusqu'au bout du parcours. Avant ce premier appel, elle est
 * « à prendre » : '' ici.
 *
 * C'est le SERVEUR qui sait qui a noté le premier appel (`etat.premiers`, par dossier) : seuls les
 * comptes ACTIFS de l'équipe comptent — un admin ne prend pas la patiente, et un compte désactivé
 * la rend à la collègue de l'équipe qui l'a appelée ensuite. En démo : les tâches de ce navigateur.
 * Une patiente à plusieurs dossiers revient à celle qui a noté le plus TÔT, tous dossiers confondus.
 * Non bloquante : n'importe qui peut l'appeler, tout reste tracé au nom de celle qui a appelé.
 * ⚠️ Le document V2 prévoit une affectation par extraction ORTHOP (par intervenant) : à reprendre
 * quand elle existera.
 */
export function attitreeDe(ids: number[], premiers: Record<string, PremierAppel> | undefined): string {
  let p: PremierAppel | null = null;
  for (const id of ids) {
    const x = premiers?.[String(id)];
    if (x && (!p || x.le < p.le)) p = x;
  }
  return p?.par ?? '';
}

// ── Réserver ses mamans (2026-12-10) ─────────────────────────────────────────────

/** La fiche ORTHOP d'un dossier, seulement si elle n'est faite que de chiffres (comme le serveur). */
export const cleFiche = (r: Relance): string | null => {
  const b = String(r.orthop_benef ?? '').trim();
  return /^[0-9]{1,12}$/.test(b) ? b : null;
};

/** La réservation de la maman d'une ligne (sa fiche ORTHOP), ou null si elle est libre. */
export function reservationDe(t: { r: Relance }, reservations: Record<string, Reservation> | undefined): Reservation | null {
  const b = cleFiche(t.r);
  return (b && reservations?.[b]) || null;
}

/**
 * La RESPONSABLE (2026-12-10) : un admin, ou le rôle « facturation » — la responsable facturation et
 * recouvrement (Samah). Elle attribue et réattribue les mamans, n'en réserve pas pour elle, et voit
 * l'équipe par nom dans « Activité équipe ». Même règle côté serveur (auth-action.js).
 */
export function estResponsable(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'facturation';
}

/** Ce que montre la file : mes mamans et les libres (par défaut), les miennes, les libres, tout, ou une collègue (login). */
export type FiltreResa = 'miennes_et_libres' | 'miennes' | 'libres' | 'toutes' | { collegue: string };

/**
 * Ce filtre décide aussi de ce que sert « Patiente suivante » (2026-12-10, sans relais) : par défaut,
 * mes mamans et les libres ; sous « Mamans de … » ou « Toutes », aussi celles des collègues — et
 * « Appeler » demande alors confirmation (`confirmationAppel`).
 */
export function dansLeFiltre(t: TacheEquipe, f: FiltreResa, moi: string,
                             reservations: Record<string, Reservation> | undefined): boolean {
  const res = reservationDe(t, reservations);
  const aMoi = res?.login === moi;
  if (f === 'toutes') return true;
  if (f === 'libres') return !res;
  if (f === 'miennes') return aMoi;
  if (f === 'miennes_et_libres') return !res || aMoi;
  return res?.login === f.collegue;
}

/**
 * L'écran peut-il s'appuyer sur les réservations ? Il faut que le serveur les donne ET que la liste
 * des relances porte la fiche ORTHOP (`orthop_benef`) : sans elle, tout paraîtrait libre et
 * « Patiente suivante » servirait les mamans des collègues. L'écran garde alors l'ancien comportement.
 */
export function reservationsUtilisables(relances: Relance[], reservations: Record<string, Reservation> | undefined): boolean {
  return reservations !== undefined && (relances.length === 0 || relances.some(r => cleFiche(r) !== null));
}

/**
 * Appeler la maman d'une collègue : permis, mais confirmé (demande du 2026-12-10, à la place du
 * « relais »). Le texte de la confirmation, ou `null` si la maman est à moi ou non réservée.
 */
export function confirmationAppel(nom: string, resa: { par: string; aMoi: boolean } | null | undefined): string | null {
  return resa && !resa.aMoi ? `${nom} est réservée par ${resa.par}. L’appeler quand même ?` : null;
}

/** Une maman qu'on peut réserver : sa fiche, son dossier le plus récent, tous ses dossiers de la fenêtre. */
export interface FicheReservable { benef: string; r: Relance; ids: number[]; jourParcours: number; reservation: Reservation | null }

/**
 * Les mamans de la fenêtre de l'équipe (J+4 → J+29, écart 3 à 28), encore dans le parcours — le
 * même prédicat que le serveur (`FENETRE_EQUIPE`). Une entrée par fiche ORTHOP ; triées de J+29 à J+4.
 */
export function fichesReservables(relances: Relance[], auj: string, demo: Demo): FicheReservable[] {
  const parFiche = new Map<string, FicheReservable>();
  for (const r of relances) {
    const b = cleFiche(r);
    if (!b || !r.date_echeance) continue;
    const e = ecartJours(r.date_echeance, auj);
    if (e < 3 || e > 28 || !contactable(r, auj) || demo.listeRouge[clePatiente(r)]) continue;
    const f = parFiche.get(b);
    if (!f) {
      parFiche.set(b, { benef: b, r, ids: [r.id], jourParcours: e + 1, reservation: demo.reservations?.[b] ?? null });
      continue;
    }
    f.ids.push(r.id);
    // Le parcours de la fiche est celui de son échéance la plus récente (`echeance_ref` côté serveur).
    if (r.date_echeance > (f.r.date_echeance ?? '')) { f.r = r; f.jourParcours = e + 1; }
  }
  const nom = (r: Relance) => [r.nom, r.prenom].filter(Boolean).join(' ');
  return [...parFiche.values()].sort((a, b) => b.jourParcours - a.jourParcours || nom(a.r).localeCompare(nom(b.r), 'fr'));
}

/**
 * Qui a réservé combien de mamans de la file, et combien restent libres. `etats` (les tâches du
 * jour) donne « faites » : les mamans déjà notées aujourd'hui.
 */
export function repartitionReservations(taches: TacheEquipe[], reservations: Record<string, Reservation> | undefined,
                                        etats: Record<string, EtatTache> = {}): {
  parLogin: { login: string; par: string; total: number; faites: number }[]; libres: number } {
  const m = new Map<string, { login: string; par: string; total: number; faites: number }>();
  let libres = 0;
  for (const t of taches) {
    const res = reservationDe(t, reservations);
    if (!res) { libres++; continue; }
    const x = m.get(res.login) ?? { login: res.login, par: res.par, total: 0, faites: 0 };
    x.total++;
    if (etats[t.cle]?.resultat) x.faites++;
    m.set(res.login, x);
  }
  return { parLogin: [...m.values()].sort((a, b) => a.par.localeCompare(b.par, 'fr')), libres };
}


// ── Le compteur de relances ─────────────────────────────────────────────────────

export interface Compteur {
  n: number;
  ia: number;
  ecrits: number;
  equipe: number;
  /** Date de la première relance : J+1, soit `date_echeance`. */
  depuis: string;
  palier: { code: 1 | 2 | 3; texte: string; ton: Ton };
}

/**
 * Le numéro de relance, cité dans chaque message en production (« 12e relance depuis le… »).
 *
 * ⚠️ MAQUETTE : `nb_tentatives` compte bien chaque appel IA lancé, mais la base ne garde que le
 * dernier envoi de chaque canal. Les écrits sont donc comptés D'APRÈS LE CALENDRIER (SMS si mobile,
 * mail si adresse, aux étapes passées). En production, chaque envoi sera compté au moment où il part.
 * Paliers proposés par le document : 1 à 9, 10 à 19, 20 et plus.
 */
export function compteurRelances(r: Relance, ids: number[], auj: string, demo: Demo, comptesEquipe?: Record<string, number>): Compteur {
  const jour = r.date_echeance ? ecartJours(r.date_echeance, auj) + 1 : 0;
  const mobile = Boolean(r.telephone) && !isFixe(r.telephone);
  const mail = Boolean(r.email);
  const etapesEcrits = [{ j: 1, sms: true, mail: true }, { j: 7, sms: true, mail: false }, { j: 14, sms: true, mail: true }];
  let ecrits = 0;
  for (const e of etapesEcrits) {
    if (jour < e.j) continue;
    if (e.sms && mobile) ecrits++;
    if (e.mail && mail) ecrits++;
  }
  // En réel, le serveur compte les appels notés depuis toujours (`comptesEquipe`). Le résultat
  // s'écrit sur TOUS les dossiers de la patiente : on prend le plus grand, jamais la somme.
  const prefixes = ids.map(id => id + '|');
  const equipe = comptesEquipe
    ? Math.max(0, ...ids.map(id => comptesEquipe[String(id)] ?? 0))
    : Object.entries(demo.taches).filter(([k, v]) => v.resultat && prefixes.some(p => k.startsWith(p))).length;
  const ia = r.nb_tentatives ?? 0;
  const n = ia + ecrits + equipe;
  const palier = n >= 20 ? { code: 3 as const, texte: 'ton contentieux', ton: 'echec' as Ton }
    : n >= 10 ? { code: 2 as const, texte: 'ton ferme', ton: 'attente' as Ton }
    : { code: 1 as const, texte: 'ton courtois', ton: 'neutre' as Ton };
  return { n, ia, ecrits, equipe, depuis: r.date_echeance ?? '', palier };
}

// ── Ce qui part automatiquement ce jour-là ──────────────────────────────────────

/**
 * Les ÉCRITS qui partent tout seuls ce jour-là, en plus de l'appel de l'équipe.
 * ⚠️ L'appel IA en relais n'est PLUS ici (2026-12-07) : il dépend de la note, pas du jour —
 * voir `relaisAvantNote()` et `relaisApresNote()`. Les crons J+7 et J+14 n'appellent plus ;
 * leurs écrits de repli partent au bilan (14h45 et 15h) s'ils ne sont pas déjà partis.
 */
export function automatiqueDuJour(jour: number): { texte: string; relais: boolean }[] {
  if (jour === 7) return [
    { texte: 'SMS à 14h45, s’il n’est pas déjà parti.', relais: false },
  ];
  if (jour === 14) return [
    { texte: 'SMS et mail contentieux à 15h, s’ils ne sont pas déjà partis.', relais: false },
  ];
  if (jour === 21) return [
    { texte: 'Mail contentieux « dernière relance avant mise en demeure » (modèle à créer).', relais: false },
  ];
  return [];
}

// ── Le relais IA après un appel de l'équipe ─────────────────────────────────────

/**
 * LE RELAIS IA (décision du 2026-12-07) : quand l'équipe note « Messagerie » ou « Pas de
 * réponse », l'IA la rappelle UNE fois le même jour, au moins 30 min après la note, jamais après
 * 17h (heure de Paris). Pas d'IA si l'équipe l'a jointe.
 *
 * ⚠️ Miroir de `EL - Relais IA (équipe)` (n8n/relais-ia) : un passage toutes les 5 minutes de
 * 9h00 à 16h55 (à la seconde 50), plus un dernier à 17h00 pile, qui prend les notes vieilles
 * d'au moins 30 minutes. Une note après 16h30 n'a donc pas de relais. Changer les crons de ce
 * workflow oblige à changer `PASSAGES_RELAIS`.
 *
 * ⚠️ L'écran annonce une heure PRÉVUE. Le serveur rejuge tout au moment du passage (jointe
 * entre-temps, liste rouge, RDV, ordonnance reçue, module en pause, déjà appelée par l'IA ce
 * jour-là), et un passage prend au plus 5 patientes : en cas d'afflux, le relais glisse au suivant.
 */
export const RELAIS_RESULTATS: readonly CodeResultat[] = ['messagerie', 'pas_de_reponse'];
export const RELAIS_DELAI_MINUTES = 30;
export const RELAIS_DERNIERE_NOTE = '16h30';

/** Les passages du relais, en secondes depuis minuit (heure de Paris). */
const PASSAGES_RELAIS: number[] = [
  ...Array.from({ length: 96 }, (_, k) => 9 * 3600 + 50 + k * 300),   // 9:00:50 → 16:55:50
  17 * 3600,                                                          // 17:00:00
];

/** Jour (AAAA-MM-JJ) et secondes depuis minuit, heure de Paris. */
function horlogeParis(d: Date): { jour: string; s: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map(x => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, s: Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second) };
}
const hhmm = (s: number) => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
/** Une date de la base (UTC sans fuseau) ou ISO, en `Date`. */
function lireInstant(s: string | null | undefined): Date | null {
  if (!s) return null;
  let v = String(s).trim();
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) v = v.replace(' ', 'T') + 'Z';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Avant la note : ce que l'équipe doit savoir du relais. */
export function relaisAvantNote(): string {
  return `Si vous ne la joignez pas (Messagerie ou Pas de réponse), l’IA la rappelle une fois, ${RELAIS_DELAI_MINUTES} min après votre note — pas de relais pour une note après ${RELAIS_DERNIERE_NOTE}.`;
}

export type Relais =
  /** Le passage qui la rappellera (« 14h35 »). */
  | { etat: 'prevu'; heure: string }
  /** Un appel IA est parti après la note : le relais (ou un appel lancé à la main). */
  | { etat: 'fait'; heure: string }
  | { etat: 'aucun'; raison: string };

/**
 * Après la note : le relais prévu, passé, ou pourquoi il n'y en aura pas. `null` si rien n'est
 * noté. `dernierAppelIA` = `relances.dernier_appel` (UTC sans fuseau).
 */
export function relaisApresNote(resultat: CodeResultat | undefined, faitLe: string | undefined,
  dernierAppelIA?: string | null): Relais | null {
  if (!resultat) return null;
  if (!RELAIS_RESULTATS.includes(resultat)) {
    return { etat: 'aucun', raison: `l’appel est noté « ${resultatParCode(resultat)?.libelle ?? resultat} »` };
  }
  const note = lireInstant(faitLe);
  if (!note) return null;
  const n = horlogeParis(note);
  const ia = lireInstant(dernierAppelIA);
  if (ia) {
    const a = horlogeParis(ia);
    if (a.jour === n.jour && ia.getTime() >= note.getTime()) return { etat: 'fait', heure: hhmm(a.s) };
    if (a.jour === n.jour) return { etat: 'aucun', raison: `l’IA l’a déjà appelée aujourd’hui à ${hhmm(a.s)}` };
  }
  const passage = PASSAGES_RELAIS.find(p => p >= n.s + RELAIS_DELAI_MINUTES * 60);
  if (passage === undefined) return { etat: 'aucun', raison: `appel noté après ${RELAIS_DERNIERE_NOTE}, l’IA n’appelle plus après 17h` };
  return { etat: 'prevu', heure: hhmm(passage) };
}

/** La phrase affichée, dans la carte comme dans la file. */
export function texteRelais(r: Relais): string {
  return r.etat === 'prevu' ? `Relais IA vers ${r.heure}`
    : r.etat === 'fait' ? `Relais IA lancé à ${r.heure}`
    : `Pas de relais IA : ${r.raison}`;
}

// ── La file du jour ─────────────────────────────────────────────────────────────

/**
 * La dernière relance IA en service qu'elle a dépassée ce jour-là.
 *
 * ⚠️ Pas `railAtteint()` : elle rend aussi J+21 et au-delà, qui ne sont PAS des relances IA.
 */
export function derniereRelanceIA(r: Relance, jour: string): Rail | null {
  if (!r.date_echeance) return null;
  const j = ecartJours(r.date_echeance, jour);
  let rail: Rail | null = null;
  for (const x of RAILS_RELANCES) {
    if (enServiceLe(x, jour) && ecartEcheance(x) <= j) rail = x;
  }
  return rail;
}

/**
 * Le groupe d'une patiente dans la bande d'onglets :
 *   'rappel_rdv'      — le lendemain d'un RDV médical : rappel contextualisé, en tête
 *   'rappel_promesse' — le lendemain d'une promesse de paiement, juste après
 *   un J+N            — son jour du parcours (J+29 … J+11, J+7, J+4)
 *   'anciens'         — dossier au-delà de J+30, le mardi et le vendredi
 *
 * ⚠️ Deux rubriques de rappel et non une (demande du 2026-12-02, réunion d'équipe) : on ne
 * prépare pas l'appel de la même façon après un rendez-vous médical qu'après une promesse.
 */
export type Groupe = 'rappel_rdv' | 'rappel_envoi' | 'rappel_promesse' | 'anciens' | number;
/** Le groupe de rappel d'une suspension. */
export const GROUPE_RAPPEL: Record<TypeSuspension, 'rappel_rdv' | 'rappel_envoi' | 'rappel_promesse'> = {
  rdv: 'rappel_rdv', envoi: 'rappel_envoi', promesse: 'rappel_promesse',
};

/** Un rappel contextualisé, quel qu'il soit. */
export const estRappel = (g: Groupe | 'tous' | null | undefined): g is 'rappel_rdv' | 'rappel_envoi' | 'rappel_promesse' =>
  g === 'rappel_rdv' || g === 'rappel_envoi' || g === 'rappel_promesse';

export interface TacheEquipe {
  /** Un appel de l'équipe par jour et par patiente : `id|jour` suffit. */
  cle: string;
  /** La patiente (même numéro ET même nom) : ses suspensions et sa liste rouge s'y rattachent. */
  patiente: string;
  r: Relance;
  /** Tous ses dossiers : une même patiente peut porter deux prescriptions. On l'appelle une fois. */
  ids: number[];
  groupe: Groupe;
  /** J+N depuis la fin de location. */
  jourParcours: number;
  /**
   * Jours de retard sur l'étape de l'équipe : un J+4 encore à appeler à J+6 porte 2 (groupe J+4).
   * 0 ou absent : le dossier est pile sur son étape. Voir `etapesEquipeParEcart`.
   */
  retard?: number;
  relanceIA: Rail | null;
  appel: EtatCanal;
  sms: EtatCanal;
  mail: EtatCanal | null;
  /** L'IA a eu une PERSONNE au téléphone à sa dernière relance. */
  iaLaEue: boolean;
  /** Le RDV ou la promesse qui motive un rappel contextualisé. */
  suspension?: Suspension;
}

export interface Ecartees {
  recues: number; sorties: number; couvertes: number; declarations: number; sansNumero: number;
  suspendues: number; listeRouge: number; invalides: number;
}

export interface FileDuJour {
  /** Toutes les tâches du jour, dossiers anciens compris (groupe 'anciens', en dernier). */
  taches: TacheEquipe[];
  /** Les exclusions de la FILE DU JOUR (rappels, J+4, J+7, J+11 … J+29). */
  ecartees: Ecartees;
  /**
   * ⚠️ Celles des dossiers ANCIENS, comptées à part : ils ont leur propre onglet et ne doivent
   * pas gonfler la file du jour — ni ses compteurs, ni la ligne « Pas dans la file ».
   */
  ecarteesAnciens: Ecartees;
  regroupes: number;
}

/**
 * Les appels de l'équipe pour la journée `auj`.
 *
 * ⚠️ Les exclusions sont celles des crons d'appels : ordonnance reçue, sortie du parcours,
 * couverture en cours, « dit avoir envoyé ». S'y ajoutent celles de la phase 3 : liste rouge,
 * et relances suspendues par un RDV ou une promesse.
 *
 * ⚠️ L'ORDRE EST LA PRIORITÉ (proposition à valider) : les rappels contextualisés d'abord (RDV
 * médical, puis promesse), puis
 * jour par jour depuis J+29 (la plus proche de la bascule), puis les dossiers anciens. Dans un
 * même jour, celles que l'IA n'a pas eues d'abord.
 *
 * ⚠️ Les dossiers anciens sont rendus ici (groupe 'anciens', en dernier) mais l'écran les tient
 * À PART de la file du jour : leur onglet, leurs compteurs, leurs exclusions (`ecarteesAnciens`).
 * Une patiente qui a aussi un dossier du jour est appelée dans la file du jour (regroupement).
 */
export function fileDuJour(relances: Relance[], auj: string = aujourdhuiIso(), demo: Demo = DEMO_VIDE,
                           debutRattrapage: string | null = DEBUT_RATTRAPAGE_EQUIPE): FileDuJour {
  const taches: TacheEquipe[] = [];
  const vide = (): Ecartees => ({ recues: 0, sorties: 0, couvertes: 0, declarations: 0, sansNumero: 0, suspendues: 0, listeRouge: 0, invalides: 0 });
  const ecarteesJour = vide();
  const ecarteesAnciens = vide();
  const etapeParEcart = etapesEquipeParEcart();
  const jourAnciens = JOURS_ANCIENS_ISO.includes(jourSemaineIso(auj));
  const ecartBascule = ecartEcheance({ jour: JOUR_BASCULE });
  // Les exclusions d'un dossier EN RETARD sur son étape ne sont pas recomptées : elles l'ont été
  // le jour de l'étape, et « Pas dans la file » gonflerait sinon de jour en jour.
  const ecarteesRetard = vide();

  for (const r of relances) {
    if (!r.date_echeance) continue;
    const e = ecartJours(r.date_echeance, auj);
    const cleP = clePatiente(r);
    const susp = demo.suspensions[cleP];
    // ⚠️ Une patiente NOTÉE aujourd'hui reste dans la file de ce jour, même si son résultat l'a
    // suspendue ou mise en liste rouge : sinon l'appel disparaîtrait des comptes de la journée.
    const tacheDuJour = demo.taches[r.id + '|' + auj];
    const noteeAujourdhui = Boolean(tacheDuJour?.resultat);
    const rappel = rappelDu(susp, auj) || Boolean(noteeAujourdhui && susp?.rappelLe === auj);
    // Le type du rappel : celui de la suspension rappelée — ou, si un nouveau RDV / une nouvelle
    // promesse l'a remplacée pendant l'appel, celui qu'elle avait (`rappelDe`).
    const typeRappel = rappelDu(susp, auj) ? susp?.type : (susp?.rappelDe ?? susp?.type);
    // L'étape de l'équipe, rattrapage compris : un dossier en retard n'y reste que si personne
    // de l'équipe ne l'a appelé depuis le jour de l'étape (un appel noté AUJOURD'HUI, ou une
    // réservation du jour, le garde dans la file de la journée).
    const ecartEtape = etapeParEcart.get(e);
    let retard = 0;
    let surEtape = ecartEtape !== undefined;
    if (surEtape && e > ecartEtape!) {
      const depuis = decalerJours(r.date_echeance, ecartEtape!);
      const dernier = demo.derniers?.[String(r.id)];
      const appeleeDepuis = Boolean(dernier && dernier.jour >= depuis && dernier.jour < auj);
      const avantLancement = Boolean(debutRattrapage && depuis < debutRattrapage);
      if ((appeleeDepuis || avantLancement) && !tacheDuJour) surEtape = false;
      else retard = e - ecartEtape!;
    }
    const ancien = jourAnciens && e > ecartBascule;
    if (!rappel && !surEtape && !ancien) continue;
    const ecartees = !rappel && !surEtape ? ecarteesAnciens : retard > 0 && !rappel ? ecarteesRetard : ecarteesJour;

    if (estSortie(r)) { ecartees.recues++; continue; }
    // ⚠️ Liste rouge et « Invalide / bloqué » AVANT la sortie du parcours : elles en sont sorties
    // par ce biais, et doivent être comptées dans leur rubrique. Notée aujourd'hui (« Refus »,
    // « Invalide / bloqué »), elle reste dans la file de la journée, sinon son appel disparaîtrait
    // des comptes au rafraîchissement suivant.
    const rouge = demo.listeRouge[cleP];
    if (rouge && !noteeAujourdhui) { if (rouge.rubrique === 'invalide') ecartees.invalides++; else ecartees.listeRouge++; continue; }
    if (sortieManuelle(r) && !noteeAujourdhui) { ecartees.sorties++; continue; }
    if (couverteAujourdhui(r, auj)) { ecartees.couvertes++; continue; }
    // ⚠️ « Dit l'avoir envoyée » noté AUJOURD'HUI par l'équipe pose ce même drapeau : elle reste
    // dans la file de la journée, sinon son appel sortirait des comptes au rafraîchissement suivant.
    if (r.ordonnance_deja_envoyee && !noteeAujourdhui) { ecartees.declarations++; continue; }
    if (!r.telephone) { ecartees.sansNumero++; continue; }
    if (!noteeAujourdhui && suspendue(susp, auj)) { ecartees.suspendues++; continue; }

    const relanceIA = derniereRelanceIA(r, auj);
    const entree = relanceIA ? decalerJours(r.date_echeance, ecartEcheance(relanceIA)) : null;
    taches.push({
      cle: r.id + '|' + auj,
      patiente: cleP,
      r, ids: [r.id],
      groupe: rappel ? GROUPE_RAPPEL[typeRappel ?? 'rdv'] : surEtape ? ecartEtape! + 1 : 'anciens',
      jourParcours: e + 1, retard: rappel || !surEtape ? 0 : retard, relanceIA,
      appel: canalAppel(r, entree),
      sms: canalSms(r, entree),
      mail: relanceIA ? canalMail(r, relanceIA, entree) : null,
      iaLaEue: r.statut === 'Répondu SMS' || r.statut === 'Répondu transfert',
      // Le contexte du rappel : la suspension en cours de rappel (pas celle qu'un résultat
      // « RDV » d'aujourd'hui vient de créer, qui concerne la PROCHAINE date).
      suspension: rappel && susp && susp.date < auj ? susp : undefined,
    });
  }

  const rang = (t: TacheEquipe) => (t.groupe === 'rappel_rdv' ? 0 : t.groupe === 'rappel_envoi' ? 0.5 : t.groupe === 'rappel_promesse' ? 1 : t.groupe === 'anciens' ? 3 : 2);
  const nom = (r: Relance) => [r.nom, r.prenom].filter(Boolean).join(' ');
  taches.sort((a, b) => rang(a) - rang(b)
    || b.jourParcours - a.jourParcours
    || Number(a.iaLaEue) - Number(b.iaLaEue)
    || nom(a.r).localeCompare(nom(b.r), 'fr'));

  // Une seule ligne par patiente : la plus prioritaire, qui garde les ids des autres.
  const parPatiente = new Map<string, TacheEquipe>();
  const uniques: TacheEquipe[] = [];
  let regroupes = 0;
  for (const t of taches) {
    const deja = parPatiente.get(t.patiente);
    if (deja) { deja.ids.push(t.r.id); regroupes++; continue; }
    parPatiente.set(t.patiente, t);
    uniques.push(t);
  }
  return { taches: uniques, ecartees: ecarteesJour, ecarteesAnciens, regroupes };
}

/** Les groupes de la bande, dans l'ordre : rappels RDV, rappels promesse, J+29 … J+11, J+7, J+4, anciens. */
export function groupesDeLaFile(taches: TacheEquipe[]): { groupe: Groupe; lignes: TacheEquipe[] }[] {
  const m = new Map<Groupe, TacheEquipe[]>();
  for (const t of taches) m.set(t.groupe, [...(m.get(t.groupe) ?? []), t]);
  return [...m.entries()].map(([groupe, lignes]) => ({ groupe, lignes }));
}

export function libelleGroupe(g: Groupe): string {
  return g === 'rappel_rdv' ? 'Rappel RDV médical' : g === 'rappel_envoi' ? 'Rappel envoi promis' : g === 'rappel_promesse' ? 'Rappel promesse' : g === 'anciens' ? 'Anciens' : 'J+' + g;
}

// ── La bascule J+30 ─────────────────────────────────────────────────────────────

export interface ABasculer { patiente: string; r: Relance; ids: number[]; jourParcours: number; faite?: Bascule }

/**
 * Les dossiers à basculer dans ORTHOP (ORG → LTTC) : arrivés à J+30 sans ordonnance. Affichés de
 * J+30 à J+32, pour qu'un week-end ne les fasse pas oublier. Aucun envoi à la patiente.
 */
export function aBasculer(relances: Relance[], auj: string, demo: Demo): ABasculer[] {
  const min = ecartEcheance({ jour: JOUR_BASCULE });
  const parP = new Map<string, ABasculer>();
  for (const r of relances) {
    if (!r.date_echeance) continue;
    const e = ecartJours(r.date_echeance, auj);
    if (e < min || e > min + 2) continue;
    if (estSortie(r) || sortieManuelle(r) || couverteAujourdhui(r, auj)) continue;
    const cleP = clePatiente(r);
    const deja = parP.get(cleP);
    if (deja) { deja.ids.push(r.id); continue; }
    parP.set(cleP, { patiente: cleP, r, ids: [r.id], jourParcours: e + 1, faite: demo.basculees[cleP] });
  }
  return [...parP.values()].sort((a, b) => b.jourParcours - a.jourParcours);
}

// ── La liste rouge ──────────────────────────────────────────────────────────────

/**
 * Les dossiers que la règle automatique proposerait pour la liste rouge (page 5 du document) :
 * écrits sans trace de réception ET appels sans réponse. Seuil proposé : cinq appels IA sans
 * jamais avoir parlé, SMS non reçu (ou fixe), mail non reçu (ou pas d'adresse).
 * ⚠️ Une PROPOSITION : c'est une conseillère qui l'y met, d'un clic.
 */
export function suggestionsListeRouge(relances: Relance[], auj: string, demo: Demo): { patiente: string; r: Relance }[] {
  const vues = new Set<string>();
  const out: { patiente: string; r: Relance }[] = [];
  for (const r of relances) {
    if (!r.date_echeance || !contactable(r, auj)) continue;
    const cleP = clePatiente(r);
    if (vues.has(cleP) || demo.listeRouge[cleP]) continue;
    const aParle = r.statut === 'Répondu SMS' || r.statut === 'Répondu transfert';
    const smsKo = !r.telephone || isFixe(r.telephone) || r.sms_statut === 'echec' || r.sms_statut === 'echec_envoi';
    const mailKo = !r.email || r.email_statut === 'echec' || r.email_statut === 'echec_envoi';
    if ((r.nb_tentatives ?? 0) >= 5 && !aParle && smsKo && mailKo) { vues.add(cleP); out.push({ patiente: cleP, r }); }
  }
  return out;
}

// ── La réservation : « Patiente suivante » ──────────────────────────────────────

/**
 * Une réservation sans résultat se libère seule au bout de ce délai : une conseillère partie
 * en pause ne bloque pas la patiente pour toute la matinée.
 */
export const RESERVATION_MINUTES = 15;

export function reservationActive(e: EtatTache | undefined, maintenant = Date.now()): boolean {
  if (!e?.prisPar || e.resultat || !e.prisLe) return false;
  return maintenant - Date.parse(e.prisLe) < RESERVATION_MINUTES * 60_000;
}

/**
 * La prochaine patiente pour `moi`, dans l'ordre de la file : ni faite, ni réservée par
 * quelqu'un d'autre, et dans le groupe choisi s'il y en a un. En production, c'est le SERVEUR
 * qui la choisit et la réserve en une seule requête — deux conseillères ne peuvent pas tomber
 * sur la même.
 */
export function prochaine(
  taches: TacheEquipe[], etats: Record<string, EtatTache>, moi: string, sauf?: string, groupe?: Groupe,
  filtre?: (t: TacheEquipe) => boolean,
): TacheEquipe | null {
  const maintenant = Date.now();
  return taches.find(t => {
    if (t.cle === sauf) return false;
    if (groupe !== undefined && t.groupe !== groupe) return false;
    if (filtre && !filtre(t)) return false;
    const e = etats[t.cle];
    if (e?.resultat) return false;
    return !reservationActive(e, maintenant) || e?.prisPar === moi;
  }) ?? null;
}
