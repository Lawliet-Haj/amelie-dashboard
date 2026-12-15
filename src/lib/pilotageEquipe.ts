/**
 * LES TABLEAUX DE BORD DE L'ÉQUIPE (lot 4, réunion du 2026-12-02).
 *
 * Deux lectures des mêmes chiffres :
 *   « Mon activité » — chaque conseillère : ses appels, ses patientes jointes, et SURTOUT les mamans
 *                      qui ont envoyé leur ordonnance après son appel. L'équipe en total, jamais
 *                      nominatif (le serveur masque les noms des collègues : rien à cacher ici).
 *   « Équipe »       — l'admin : les mêmes chiffres par conseillère, et jour par jour.
 *
 * En réel, les lignes viennent de `EL - Dashboard Appels Equipe` {action:'stats'} ; en démo, de ce
 * navigateur (`statsDemo`), sous la MÊME forme : l'écran ne sait pas d'où elles viennent.
 */
import type { Relance } from '../types';
import {
  resultatParCode, RESULTATS, fileDuJour, reservationActive, attitreeDe, repartitionReservations, type CodeResultat, type Demo, type EtatTache,
} from './appelsEquipe';
import type { LigneStat, LigneStatEtape, LigneStatHeure, RecueStat, StatsEquipe } from './appelsEquipeApi';
import { decalerJours, jourLocal, parseUtc } from './format';
import { affichageItv, aReporterALaMain, itvDeLaTache, type ItvEquipe } from './itvEquipe';

/** `perso` : une période choisie au calendrier (V1 du pilotage, 2026-12-08). */
export type Periode = 'jour' | 'semaine' | 'mois' | 'perso';
export const PERIODES: { id: Exclude<Periode, 'perso'>; libelle: string; jours: number }[] = [
  { id: 'jour', libelle: 'Aujourd’hui', jours: 1 },
  { id: 'semaine', libelle: '7 derniers jours', jours: 7 },
  { id: 'mois', libelle: '30 derniers jours', jours: 30 },
];
/**
 * La période se compte jusqu'au jour de travail (celui du serveur en réel, le jour simulé en démo).
 * `perso` : les bornes choisies, déjà vérifiées par `verifierPeriode`.
 */
export function bornes(p: Periode, auj: string, perso?: { du: string; au: string } | null): { du: string; au: string } {
  if (p === 'perso' && perso) return perso;
  const jours = PERIODES.find(x => x.id === p)?.jours ?? 1;
  return { du: decalerJours(auj, -(jours - 1)), au: auj };
}

/** Le serveur (`stats`) refuse au-delà : la période libre est bornée pareil, avant tout appel. */
export const JOURS_MAX_PERIODE = 92;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Pourquoi une période libre n'est pas lisible, ou `null` si elle l'est. */
export function verifierPeriode(du: string, au: string, auj: string): string | null {
  if (!ISO.test(du) || !ISO.test(au)) return 'choisissez les deux dates';
  if (du > au) return 'la date de début est après la date de fin';
  if (au > auj) return 'la date de fin est dans le futur';
  if (joursEntre(du, au) + 1 > JOURS_MAX_PERIODE) return `${JOURS_MAX_PERIODE} jours au plus`;
  return null;
}

/** Une ordonnance « après un appel » : reçue dans les 30 jours qui suivent un appel noté. */
export const FENETRE_RECUE_JOURS = 30;

export interface Totaux {
  /** Appels dont le résultat est noté. */
  notes: number;
  /** Appels lancés (clic sur « Appeler ») sans résultat noté. */
  lances: number;
  jointes: number;
  /** « Jointe, va envoyer » : la promesse d'envoyer l'ordonnance. */
  vaEnvoyer: number;
  /** RDV médical ou promesse de paiement (la somme des deux suivants). */
  engagements: number;
  rdv: number;
  /** Promesse de PAIEMENT (code `promesse`). */
  promesses: number;
  /** « Dit l'avoir envoyée ». */
  declarees: number;
  /** Messagerie ou pas de réponse. */
  sansReponse: number;
  /** Refus ou « Invalide / bloqué » : sorties du parcours. */
  sorties: number;
  /** Ordonnances reçues après un appel. */
  recues: number;
  /**
   * Résultats notés SANS APPEL (« Mettre à jour sans appeler », 2026-12-10) : comptés à part, jamais
   * dans les appels, les jointes ni les taux.
   */
  sansAppel: number;
}
const vide = (): Totaux => ({ notes: 0, lances: 0, jointes: 0, vaEnvoyer: 0, engagements: 0, rdv: 0, promesses: 0, declarees: 0, sansReponse: 0, sorties: 0, recues: 0, sansAppel: 0 });

function compter(t: Totaux, resultat: CodeResultat | null, n: number, sansAppel?: boolean) {
  if (sansAppel) { t.sansAppel += n; return; }
  if (!resultat) { t.lances += n; return; }
  t.notes += n;
  if (resultatParCode(resultat)?.jointe) t.jointes += n;
  if (resultat === 'jointe_envoie') t.vaEnvoyer += n;
  if (resultat === 'rdv' || resultat === 'promesse') t.engagements += n;
  if (resultat === 'rdv') t.rdv += n;
  if (resultat === 'promesse') t.promesses += n;
  if (resultat === 'jointe_deja') t.declarees += n;
  if (resultat === 'messagerie' || resultat === 'pas_de_reponse') t.sansReponse += n;
  if (resultat === 'refus' || resultat === 'numero_invalide') t.sorties += n;
}

/** Les totaux d'un ensemble de lignes (toute l'équipe, ou les miennes ; par jour, étape ou heure). */
export function totaux(appels: Pick<LigneStat, 'resultat' | 'n' | 'sans_appel'>[], recues: RecueStat[]): Totaux {
  const t = vide();
  for (const l of appels) compter(t, l.resultat, l.n, l.sans_appel);
  t.recues = recues.length;
  return t;
}
/** Le taux de contact : patientes jointes sur appels notés. */
export const taux = (t: Totaux) => (t.notes ? Math.round(t.jointes / t.notes * 100) : 0);

/**
 * Par conseillère, la plus active d'abord. ⚠️ Sans nom (une collègue vue par une conseillère), les
 * lignes sont regroupées sous « Collègues » — en pratique, ce tableau n'est montré qu'à l'admin.
 */
export function parPersonne(s: StatsEquipe): [string, Totaux][] {
  const m = new Map<string, Totaux>();
  const de = (par: string | null) => par ?? 'Collègues';
  for (const l of s.appels) {
    const k = de(l.par);
    const t = m.get(k) ?? vide();
    compter(t, l.resultat, l.n, l.sans_appel);
    m.set(k, t);
  }
  for (const r of s.recues) {
    const k = de(r.par);
    const t = m.get(k) ?? vide();
    t.recues++;
    m.set(k, t);
  }
  return [...m.entries()].sort((a, b) => (b[1].notes + b[1].lances) - (a[1].notes + a[1].lances) || a[0].localeCompare(b[0]));
}

/** Jour par jour, chaque jour de la période présent (un jour sans appel compte zéro, il ne disparaît pas). */
export function parJour(appels: LigneStat[], du: string, au: string): { jour: string; jointes: number; autres: number; lances: number }[] {
  const out: { jour: string; jointes: number; autres: number; lances: number }[] = [];
  for (let j = du; j && j <= au; j = decalerJours(j, 1)) out.push({ jour: j, jointes: 0, autres: 0, lances: 0 });
  const parJ = new Map(out.map(x => [x.jour, x]));
  for (const l of appels) {
    const x = parJ.get(l.jour);
    if (!x || l.sans_appel) continue;   // une mise à jour sans appel n'est pas un appel
    if (!l.resultat) x.lances += l.n;
    else if (resultatParCode(l.resultat)?.jointe) x.jointes += l.n;
    else x.autres += l.n;
  }
  return out;
}

/**
 * La démo : les mêmes lignes, tirées des appels notés dans CE navigateur. Tout est nominatif (on y
 * joue plusieurs conseillères). Les ordonnances reçues se lisent sur les vraies relances (`resolu_le`),
 * avec la même règle que le serveur : dans les 30 jours après le dernier appel noté avant elle.
 */
export function statsDemo(taches: Record<string, EtatTache>, relances: Relance[], du: string, au: string, moi: string): StatsEquipe {
  const cles = new Map<string, LigneStat>();
  const parEtapeM = new Map<string, LigneStatEtape>();
  const parHeureM = new Map<string, LigneStatHeure>();
  const echeances = new Map(relances.map(r => [String(r.id), r.date_echeance]));
  // L'étape : le J+N noté avec l'appel, sinon celui du dossier (comme le serveur).
  const etapeDe = (id: string, jour: string, e: EtatTache): number | null => {
    if (typeof e.jourParcours === 'number') return e.jourParcours;
    const ech = echeances.get(id);
    return ech ? joursEntre(ech, jour) + 1 : null;
  };
  const notesParDossier = new Map<string, { le: string; jour: string; resultat: CodeResultat; par: string; etape: number | null }[]>();
  for (const [cle, e] of Object.entries(taches)) {
    const [id, jour] = cle.split('|');
    if (e.resultat && e.faitLe && !e.sansAppel) {   // comme le serveur : l'ordonnance va au dernier VRAI appel
      const l = notesParDossier.get(id) ?? [];
      l.push({ le: e.faitLe, jour, resultat: e.resultat, par: e.faitPar ?? '—', etape: etapeDe(id, jour, e) });
      notesParDossier.set(id, l);
    }
    if (!jour || jour < du || jour > au || (!e.resultat && !e.appeleLe)) continue;
    const par = (e.resultat ? e.faitPar : e.prisPar) ?? '—';
    const resultat = e.resultat ?? null;
    const sa = e.resultat && e.sansAppel ? { sans_appel: true } : {};
    const k = [jour, par, resultat ?? '', sa.sans_appel ? 's' : ''].join('|');
    const x = cles.get(k) ?? { jour, par, moi: par === moi, resultat, ...sa, n: 0 };
    x.n++;
    cles.set(k, x);
    const etape = etapeDe(id, jour, e);
    const ke = [etape, par, resultat ?? '', sa.sans_appel ? 's' : ''].join('|');
    const xe = parEtapeM.get(ke) ?? { etape, par, moi: par === moi, resultat, ...sa, n: 0 };
    xe.n++;
    parEtapeM.set(ke, xe);
    const heure = heureParis(e.appeleLe ?? e.faitLe);
    const kh = [heure, par, resultat ?? '', sa.sans_appel ? 's' : ''].join('|');
    const xh = parHeureM.get(kh) ?? { heure, par, moi: par === moi, resultat, ...sa, n: 0 };
    xh.n++;
    parHeureM.set(kh, xh);
  }
  const recues: RecueStat[] = [];
  for (const r of relances) {
    const notes = notesParDossier.get(String(r.id));
    const recue = parseUtc(r.resolu_le);
    if (!notes || !recue) continue;
    const recueLe = jourLocal(r.resolu_le);
    if (recueLe < du || recueLe > au) continue;
    const avant = notes
      .filter(n => { const t = Date.parse(n.le); return t < recue.getTime() && recue.getTime() <= t + FENETRE_RECUE_JOURS * 86_400_000; })
      .sort((a, b) => b.le.localeCompare(a.le))[0];
    if (!avant) continue;
    recues.push({ relance_id: r.id, nom: r.nom ?? null, prenom: r.prenom ?? null, recue_le: recueLe, appel_jour: avant.jour,
      resultat: avant.resultat, etape: avant.etape, par: avant.par, moi: avant.par === moi });
  }
  recues.sort((a, b) => b.recue_le.localeCompare(a.recue_le));
  return {
    du, au, aujourdhui: au, admin: true, moi: { par: moi, login: moi },
    appels: [...cles.values()].sort((a, b) => a.jour.localeCompare(b.jour)),
    etapes: [...parEtapeM.values()], heures: [...parHeureM.values()], recues,
  };
}

/** L'écart en jours entre l'appel et la réception (affiché « 3 jours après »). */
export function joursEntre(du: string, au: string): number {
  return Math.round((Date.parse(au + 'T12:00:00Z') - Date.parse(du + 'T12:00:00Z')) / 86_400_000);
}

// ── Améliorations du 2026-12-03 : filtre par conseillère, évolution, rendement, délai ──────────
// Toutes calculées sur ce que `stats` renvoie DÉJÀ : aucune modification du serveur.

/** La période d'avant, de même longueur : la veille pour « aujourd'hui », les 7 ou 30 jours d'avant. */
export function periodeAvant(du: string, au: string): { du: string; au: string } {
  const n = joursEntre(du, au) + 1;
  return { du: decalerJours(du, -n), au: decalerJours(du, -1) };
}
/** La période d'avant dans une phrase : « +8 par rapport à la veille », « aucune activité la veille ». */
export const AVANT: Record<Periode, { vs: string; sur: string }> = {
  jour: { vs: 'à la veille', sur: 'la veille' },
  semaine: { vs: 'aux 7 jours d’avant', sur: 'les 7 jours d’avant' },
  mois: { vs: 'aux 30 jours d’avant', sur: 'les 30 jours d’avant' },
  perso: { vs: 'à la période d’avant', sur: 'la période d’avant' },
};

/** L'écart avec la période d'avant, écrit pour une tuile : « +8 », « −3 », « = ». */
export function ecart(maintenant: number, avant: number): string {
  const d = maintenant - avant;
  return d > 0 ? '+' + d : d < 0 ? '−' + Math.abs(d) : '=';
}
/** Rien du tout sur une période (ni appel ni ordonnance) : un écart n'y voudrait rien dire. */
export const periodeVide = (t: Totaux) => !t.notes && !t.lances && !t.recues;

/**
 * Les conseillères nommées dans les lignes. ⚠️ Seuls l'admin (le serveur lui donne les noms) et la
 * démo en voient : pour une conseillère, ses collègues arrivent SANS nom et ne sont pas filtrables.
 */
export function personnes(...ss: (StatsEquipe | null | undefined)[]): string[] {
  const noms = new Set<string>();
  for (const s of ss) {
    if (!s) continue;
    for (const l of s.appels) if (l.par) noms.add(l.par);
    for (const r of s.recues) if (r.par) noms.add(r.par);
  }
  return [...noms].sort((a, b) => a.localeCompare(b, 'fr'));
}
/** Les lignes d'une seule conseillère (le filtre de la vue « Équipe »). */
export function dePersonne(s: StatsEquipe, qui: string): StatsEquipe {
  return { ...s, appels: s.appels.filter(l => l.par === qui), etapes: (s.etapes ?? []).filter(l => l.par === qui),
           heures: (s.heures ?? []).filter(l => l.par === qui), recues: s.recues.filter(r => r.par === qui) };
}
/** Mes lignes seulement (« Mon activité ») : `moi` est posé par le serveur, sur le login du jeton. */
export function deMoi(s: StatsEquipe): StatsEquipe {
  return { ...s, appels: s.appels.filter(l => l.moi), etapes: (s.etapes ?? []).filter(l => l.moi),
           heures: (s.heures ?? []).filter(l => l.moi), recues: s.recues.filter(r => r.moi) };
}

/**
 * LE RENDEMENT : ordonnances reçues pour 100 patientes jointes, sur la même période.
 * ⚠️ Les deux chiffres ne portent pas exactement sur les mêmes patientes (une ordonnance reçue cette
 *    semaine peut suivre un appel de la semaine d'avant) : c'est un ratio de période, qui ne se lit
 *    bien que sur 7 ou 30 jours. Sur une seule journée il peut dépasser 100 : l'écran ne l'y montre pas.
 * ⚠️ On ne le calcule PAS « par résultat d'appel » : l'ordonnance est attribuée au DERNIER appel noté,
 *    et une patiente jointe puis rappelée (messagerie) changerait de colonne. Le total, lui, est juste.
 */
export const rendement = (t: Totaux): number | null => (t.jointes ? Math.round(t.recues / t.jointes * 100) : null);

/**
 * Le délai moyen, en jours, entre le DERNIER appel noté et la réception de l'ordonnance (celles
 * reçues sur la période). Un dixième près ; `null` sans ordonnance.
 */
export function delaiMoyen(recues: RecueStat[]): number | null {
  if (!recues.length) return null;
  const somme = recues.reduce((s, r) => s + Math.max(0, joursEntre(r.appel_jour, r.recue_le)), 0);
  return Math.round(somme / recues.length * 10) / 10;
}

// ── Points 5 et 6 (2026-12-04) : par étape du parcours, et par heure de l'appel ─────────────────
// Le serveur renvoie les mêmes appels regroupés par J+N et par heure de Paris (`etapes`, `heures`).

/** Sous ce nombre d'appels notés, un taux se lit avec prudence : l'écran le grise. */
export const PEU_D_APPELS = 10;
/** À partir de J+30 : les dossiers anciens, sur une seule ligne. */
export const ETAPE_ANCIENS = 30;

/** L'heure de Paris (0-23) d'un horodatage ISO, `null` s'il manque. */
export function heureParis(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  // ⚠️ formatToParts : en français, `format` rend « 09 h », que Number() lit comme NaN.
  const partie = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' })
    .formatToParts(d).find(x => x.type === 'hour');
  const h = Number(partie?.value);
  return partie && Number.isFinite(h) ? h : null;
}

export interface LigneEtape { cle: string; libelle: string; t: Totaux }
/**
 * Par étape, dans l'ordre du parcours : chaque J+N appelé avant J+30, puis les dossiers anciens
 * (J+30 et plus) sur une ligne, puis une étape inconnue s'il y en a. Une étape sans appel n'apparaît
 * pas. ⚠️ Les ordonnances vont à l'étape du DERNIER appel noté avant elles (même règle qu'ailleurs).
 */
export function parEtape(s: StatsEquipe): LigneEtape[] {
  const m = new Map<string, { ordre: number; libelle: string; t: Totaux }>();
  const ligne = (etape: number | null | undefined) => {
    const cle = etape == null ? 'inconnue' : etape >= ETAPE_ANCIENS ? 'anciens' : 'J+' + etape;
    const ordre = etape == null ? 10_000 : etape >= ETAPE_ANCIENS ? 9_999 : etape;
    const libelle = etape == null ? 'Étape inconnue' : etape >= ETAPE_ANCIENS ? `J+${ETAPE_ANCIENS} et plus (dossiers anciens)` : 'J+' + etape;
    const x = m.get(cle) ?? { ordre, libelle, t: vide() };
    m.set(cle, x);
    return x;
  };
  for (const l of s.etapes ?? []) compter(ligne(l.etape).t, l.resultat, l.n, l.sans_appel);
  for (const r of s.recues) ligne(r.etape).t.recues++;
  return [...m.entries()].sort((a, b) => a[1].ordre - b[1].ordre).map(([cle, x]) => ({ cle, libelle: x.libelle, t: x.t }));
}

export interface LigneHeure { heure: number | null; libelle: string; t: Totaux }
/** Par heure de Paris, de la première à la dernière heure appelée : une heure creuse au milieu compte zéro. */
export function parHeure(s: StatsEquipe): LigneHeure[] {
  const m = new Map<number | null, Totaux>();
  for (const l of s.heures ?? []) {
    const t = m.get(l.heure) ?? vide();
    compter(t, l.resultat, l.n, l.sans_appel);
    m.set(l.heure, t);
  }
  const heures = [...m.keys()].filter((h): h is number => h !== null);
  const out: LigneHeure[] = [];
  if (heures.length) {
    for (let h = Math.min(...heures); h <= Math.max(...heures); h++) {
      out.push({ heure: h, libelle: `${h}h – ${h + 1}h`, t: m.get(h) ?? vide() });
    }
  }
  if (m.has(null)) out.push({ heure: null, libelle: 'Heure inconnue', t: m.get(null) as Totaux });
  return out;
}

// ── V1 du pilotage (2026-12-08, retour d'un responsable) : répartition, entonnoir, file du jour ──
// Toujours calculé sur ce que `stats` renvoie DÉJÀ (et, pour la file, sur ce que lit « Mes appels »).

export interface PartResultat { code: CodeResultat; libelle: string; n: number; jointe: boolean }
/**
 * LA RÉPARTITION DES RÉSULTATS NOTÉS, le plus fréquent d'abord. Les huit résultats y sont toujours
 * (un résultat à zéro se lit aussi). Les appels lancés sans résultat n'y sont pas : ils ne sont pas
 * notés, l'écran les donne à côté.
 */
export function repartition(appels: Pick<LigneStat, 'resultat' | 'n' | 'sans_appel'>[]): PartResultat[] {
  const n = new Map<CodeResultat, number>();
  for (const l of appels) if (l.resultat && !l.sans_appel) n.set(l.resultat, (n.get(l.resultat) ?? 0) + l.n);
  // Ordre stable : à égalité, l'ordre des boutons de « Mes appels » (RESULTATS).
  const rang = (c: CodeResultat) => RESULTATS.findIndex(r => r.code === c);
  return RESULTATS.filter(r => !r.sansAppelSeul)   // jamais un résultat d'appel
    .map(r => ({ code: r.code, libelle: r.libelle, n: n.get(r.code) ?? 0, jointe: r.jointe }))
    .sort((a, b) => b.n - a.n || rang(a.code) - rang(b.code));
}

export interface Etage { cle: string; libelle: string; detail: string; n: number }
/**
 * L'ENTONNOIR : appels notés → patientes jointes → réponse favorable → ordonnances reçues.
 * « Favorable » = jointe sans refus : va l'envoyer, dit l'avoir envoyée, RDV médical, promesse.
 * ⚠️ Le dernier étage n'est PAS un sous-ensemble du précédent : une ordonnance reçue sur la période
 *    peut suivre un appel d'avant la période. L'écran le dit, et ne le lit bien que sur 7 jours ou plus.
 */
export function entonnoir(t: Totaux): Etage[] {
  return [
    { cle: 'notes', libelle: 'Appels notés', detail: t.lances ? `+ ${t.lances} lancé${t.lances > 1 ? 's' : ''} sans résultat noté` : '', n: t.notes },
    { cle: 'jointes', libelle: 'Patientes jointes', detail: 'une personne a répondu', n: t.jointes },
    { cle: 'favorables', libelle: 'Réponse favorable', detail: 'va l’envoyer, dit l’avoir envoyée, RDV, promesse de paiement',
      n: t.vaEnvoyer + t.declarees + t.engagements },
    { cle: 'recues', libelle: 'Ordonnances reçues après un appel', detail: `dans les ${FENETRE_RECUE_JOURS} jours qui suivent`, n: t.recues },
  ];
}

export interface AvanceeFile {
  /** Les patientes de la file du jour (rappels, J+4, J+7, J+11 … J+29) : les dossiers anciens n'y sont pas. */
  total: number;
  /** Un résultat est noté. */
  faites: number;
  /** Une conseillère l'a en ce moment (réservation de 15 min). */
  enAppel: number;
  /** Rien de noté : `total − faites`, comme l'en-tête de « Mes appels » (celles en appel comprises). */
  restantes: number;
  /** MAQUETTE (démo) : la file de chaque conseillère attitrée. */
  parAgent?: { nom: string; total: number; faites: number }[];
  /** Pas encore appelées par l'équipe : elles iront à la première qui note un appel (2026-12-08). */
  aPrendre?: number;
  /** (2026-12-10) `parAgent` / `aPrendre` viennent des RÉSERVATIONS (et non de l'attitrée). */
  parReservation?: boolean;
  /** Appels du jour notés mais pas encore reportés dans ORTHOP — un par patiente (2026-12-08). */
  aReporterOrthop?: number;
  /** DÉMO : mails partis aujourd'hui (simulés). Absent en réel : l'envoi n'est pas activé. */
  mails?: number;
}
/**
 * L'AVANCÉE DE LA FILE DU JOUR, comptée EXACTEMENT comme l'en-tête de « Mes appels » : mêmes
 * fonctions (`fileDuJour`, `reservationActive`), mêmes exclusions, dossiers anciens à part.
 * `equipe` : la file par conseillère attitrée (vide ou absente : pas de répartition).
 * `mailsDemo` : compter les mails simulés de la démo.
 * `itvs` (2026-12-14) : les interventions ORTHOP automatiques du jour, rendues par `etat`. Une note
 * dont l'intervention est créée (ou en cours) n'est plus « à reporter » ; seules comptent les notes
 * sans intervention et celles auxquelles le serveur a renoncé — comme l'en-tête de « Mes appels ».
 */
export function avanceeFile(relances: Relance[], auj: string, demo: Demo, equipe?: string[], mailsDemo = false,
                            itvs?: Record<string, ItvEquipe>): AvanceeFile {
  const toutes = fileDuJour(relances, auj, demo).taches;
  const file = toutes.filter(t => t.groupe !== 'anciens');
  const faites = file.filter(t => demo.taches[t.cle]?.resultat).length;
  const out: AvanceeFile = {
    total: file.length, faites, restantes: file.length - faites,
    enAppel: file.filter(t => reservationActive(demo.taches[t.cle])).length,
  };
  // RÉSERVER SES MAMANS (2026-12-10) : la file par agente qui a RÉSERVÉ la maman (le nom qu'elle
  // porte, `par`), et les non réservées. Toute l'équipe est listée, même sans maman.
  if (demo.reservations) {
    const rp = repartitionReservations(file, demo.reservations, demo.taches);
    const noms = [...(equipe ?? []), ...rp.parLogin.map(x => x.par).filter(n => !(equipe ?? []).includes(n))];
    out.parAgent = noms.map(nom => {
      const x = rp.parLogin.filter(p => p.par === nom);
      return { nom, total: x.reduce((s, p) => s + p.total, 0), faites: x.reduce((s, p) => s + p.faites, 0) };
    });
    out.aPrendre = rp.libres;
    out.parReservation = true;
  } else if (equipe && equipe.length && demo.premiers) {
    // Serveur d'avant : la conseillère attitrée (la première de l'équipe qui a noté un appel).
    const premiers = demo.premiers;
    out.parAgent = equipe.map(nom => {
      const siennes = file.filter(t => attitreeDe(t.ids, premiers) === nom);
      return { nom, total: siennes.length, faites: siennes.filter(t => demo.taches[t.cle]?.resultat).length };
    });
    out.aPrendre = file.filter(t => attitreeDe(t.ids, premiers) === '').length;
  }
  // Ce qui reste à reporter dans ORTHOP : UNE fois par patiente, même à plusieurs dossiers
  // (« noter » écrit une ligne par dossier), dossiers anciens compris.
  out.aReporterOrthop = toutes.filter(t => {
    const e = demo.taches[t.cle];
    if (!e?.resultat) return false;
    // Sans prévision (aMoi faux) : seule une intervention connue du serveur retire la note du compte.
    const itv = affichageItv({ itvActive: false, itv: itvDeLaTache(t.ids, itvs, e.faitLe), faitLe: e.faitLe, aMoi: false, maintenant: 0 });
    return aReporterALaMain({ orthop: Boolean(e.orthop), itv });
  }).length;
  if (mailsDemo) out.mails = toutes.filter(t => demo.taches[t.cle]?.mail).length;
  return out;
}
