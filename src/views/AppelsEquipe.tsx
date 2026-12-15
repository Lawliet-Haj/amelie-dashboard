import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Phone, FlaskConical, RotateCcw, History, FileText, SkipForward, Coffee, ArrowRight, Search, CheckCircle2,
  CalendarClock, Download, Ban, ArrowLeftRight, Bot, Archive, Clock, PhoneOff, Headset, Undo2,
  MessageSquare, Mail, Flag, UserCheck,
} from 'lucide-react';
import type { AuthUser, Relance } from '../types';
import { Chip, TranscriptPanel } from '../ui';
import {
  fileDuJour, groupesDeLaFile, libelleGroupe, prochaine, reservationActive, resultatParCode, lireDemo, ecrireDemo,
  compteurRelances, attitreeDe, automatiqueDuJour, relaisAvantNote, relaisApresNote, texteRelais, RELAIS_RESULTATS, aBasculer, suggestionsListeRouge, suspendue, clePatiente,
  RESERVATION_MINUTES, PLAFOND_SUSPENSION_JOURS, LIBELLE_JOURS_EQUIPE, LIBELLE_JOURS_ANCIENS, DEMO_VIDE, VERROU_RESULTAT_SECONDES, resultatsVerrouilles, estRappel,
  derniersDesTaches, premiersDesTaches, dernierAppelEquipe, LIBELLE_RUBRIQUE, lireModeEquipe, ecrireModeEquipe, jourDeLEtape,
  LIBELLE_SUSPENSION, DATE_BUTOIR_ENVOI_JOURS, COLLEGUES_DEMO,
  resultatsProposes, cleFiche, reservationDe, dansLeFiltre, confirmationAppel, estResponsable, fichesReservables, repartitionReservations, reservationsUtilisables,
  type FiltreResa, type Reservation,
  type TacheEquipe, type Demo, type EtatTache, type CodeResultat, type Resultat, type Groupe, type Compteur, type Ecartees,
  type DernierAppel, type Rubrique, type EntreeRouge, type Suspension,
} from '../lib/appelsEquipe';
import { modeleDeRelance, modeleDuResultat, libelleModele, type ModeleMail } from '../lib/mailsEquipe';
import { aUnTranscript } from '../lib/transcript';
import { aujourdhuiIso, decalerJours, formatDate, formatDateLongue, formatDateTime, formatJourCourt, jourLocal, telAComposer } from '../lib/format';
import {
  lireEtatEquipe, prendreDossier, libererDossier, noterAppelLance, noterResultat, leverEffet, etatVersDemo, avecLigne, ligneVersTache,
  mettreEnListeRouge, historiqueAvecEquipe, marquerOrthop, reserverFiches, reattribuerFiches,
  type EtatServeur, type ResultatReservation, type LigneEquipe, type SortieRelance,
} from '../lib/appelsEquipeApi';
import { affichageItv, aReporterALaMain, itvDeLaTache, commentaireManque, PHRASES_ITV, type AffichageItv } from '../lib/itvEquipe';
import { chronologie, type EvenementAffiche } from '../lib/parcours';
import { ParcoursPatiente } from './ParcoursPatiente';
import { ApercuMailEquipe } from './ApercuMailEquipe';
import { CarteSynchro, LigneSynchro } from './SynchroEquipe';
import { useSynchroEquipe } from '../lib/useSynchroEquipe';
import { uneSeuleALaFois, CADENCE_ETAT_MS, CADENCE_ITV_ATTENDUE_MS } from '../lib/relecture';
import { ReserverMamans, type IssueReservation } from './ReserverMamans';

/**
 * MES APPELS — l'écran de l'équipe recouvrement (parcours V2, 2026-11-30).
 *
 * Une patiente à la fois. « Patiente suivante » choisit la prochaine dans l'ordre de priorité et
 * la RÉSERVE : personne n'a à parcourir la liste, deux conseillères ne tombent pas sur la même.
 * On appelle, on note le résultat en un clic, la suivante arrive. Autour : les rappels après un
 * RDV ou une promesse, la bascule J+30, la liste rouge et le pilotage de l'équipe.
 *
 * DEUX MODES :
 *   réel  (par défaut) — la réservation, l'heure d'appel et le résultat sont ENREGISTRÉS par
 *         `EL - Dashboard Appels Equipe` ; le nom vient du jeton, le jour du serveur. Le serveur
 *         tranche la réservation en une requête. Restent de la maquette : la bascule J+30, la
 *         référente, la règle automatique de liste rouge.
 *   démo  — rien ne part au serveur (`lireDemo`) : jouer à plusieurs, simuler un autre jour.
 *
 * ⚠️ Le panneau de la patiente s'ouvre ici SANS « Sortir du parcours ».
 * ⚠️ AUCUN CONTACT SORTANT depuis le dashboard : « Appeler » est un lien `tel:` que 3CX prend en
 * charge sur le poste ; on n'en note que l'heure.
 */
const heure = (iso?: string) => (iso ? formatDateTime(iso).slice(-5) : '');
const pluriel = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un);
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nomDe = (r: Relance) => [r.nom, r.prenom].filter(Boolean).join(' ') || '—';
const finLocation = (r: Relance) => (r.date_echeance ? decalerJours(r.date_echeance, -1) : '');
/** Pourquoi on la rappelle : la suspension arrivée à échéance, en une phrase. */
const texteSuspension = (s: Suspension) => (s.type === 'rdv' ? `Elle avait un RDV médical le ${formatDate(s.date)}`
  : s.type === 'envoi' ? `Elle avait promis d’envoyer son ordonnance avant le ${formatDate(s.date)}`
  : `Elle avait promis un paiement pour le ${formatDate(s.date)}`);
/**
 * Les choix de la carte qui partent avec la note : « Noté aussi dans ORTHOP » (enregistré, 2026-12-08)
 * et le mail automatique (démo seulement : l'envoi n'est pas activé en réel).
 */
/** `sansAppel` : noté depuis « Mettre à jour sans appeler » (2026-12-10) — pas compté comme un appel. */
export interface OptionsNote { orthop: boolean; mailAuto: boolean; sansAppel?: boolean }
/** « +33658170444 » → « 06 58 17 04 44 » : c'est ce que l'équipe lit et compose. */
function telLisible(tel: string | null | undefined): string {
  const c = String(tel || '').replace(/\D/g, '');
  const n = c.startsWith('33') && c.length === 11 ? '0' + c.slice(2) : c;
  return /^0\d{9}$/.test(n) ? n.replace(/(\d\d)(?=\d)/g, '$1 ') : String(tel || '');
}

const boutonPrincipal: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '0 20px', minHeight: 42,
  borderRadius: 'var(--r-md)', border: 'none', background: 'var(--blue)', color: 'white', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 14, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap',
};
const boutonDiscret: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 34, borderRadius: 'var(--r-md)',
  border: '1px solid var(--border)', background: 'white', color: 'var(--text-2)', cursor: 'pointer',
  fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
};
const lien: React.CSSProperties = {
  border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: 'var(--blue)', fontWeight: 600, fontSize: 12.5,
  display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit',
};
/** Une phrase en un clic (intervention automatique, 2026-12-14) : elle remplit le commentaire. */
const pucePhrase: React.CSSProperties = {
  minHeight: 28, padding: '0 11px', borderRadius: 999, border: '1px solid var(--st-encours-bd)', background: 'white',
  color: 'var(--st-encours-fg)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600,
};
const carte: React.CSSProperties = { background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', overflow: 'hidden' };
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 12px', fontSize: 11, fontWeight: 700, letterSpacing: '.3px', textTransform: 'uppercase', color: 'var(--muted)', background: '#f8fafc', borderBottom: '1px solid var(--border)' };
const td: React.CSSProperties = { padding: '8px 12px', fontSize: 13, color: 'var(--text-2)', borderBottom: '1px solid var(--blue-faint)', verticalAlign: 'top' };

const ICONE_EVT: Record<EvenementAffiche['type'], typeof Phone> = {
  entree: Archive, appel: Bot, 'appel-rate': PhoneOff, sms: MessageSquare, mail: Mail,
  alerte: Flag, controle: UserCheck, orthop: CheckCircle2, equipe: Headset, sortie: Ban,
};

/**
 * LES DERNIERS ÉCHANGES — ce qui s'est passé récemment avec la patiente, sur la fiche même
 * (réunion du 2026-12-02) : appels de l'IA et de l'équipe, SMS, mails, signalements, sortie.
 *
 * ⚠️ Lu à l'OUVERTURE de la fiche, comme le panneau « Parcours de la patiente » (même source,
 * même chronologie) : charger l'historique de toute la file ferait des milliers de lectures.
 * En démo, les appels de l'équipe viennent de ce navigateur (`equipeDemo`), le reste du serveur.
 */
function DerniersEchanges({ token, ids, auj, equipeDemo, onHistorique }: {
  token: string;
  ids: number[];
  auj: string;
  equipeDemo?: LigneEquipe[];
  onHistorique: () => void;
}) {
  const cle = ids.join(',');
  const [rep, setRep] = useState<{ cle: string; r: Awaited<ReturnType<typeof historiqueAvecEquipe>> } | null>(null);
  useEffect(() => {
    let vivant = true;
    void historiqueAvecEquipe(token, cle.split(',').map(Number)).then(r => { if (vivant) setRep({ cle, r }); });
    return () => { vivant = false; };
  }, [token, cle]);
  const courant = rep && rep.cle === cle ? rep.r : null;
  const evts = useMemo(() => {
    if (!courant?.ok) return [];
    return chronologie(courant.h, auj, equipeDemo ?? courant.equipe)
      .flatMap(d => d.evenements).filter(e => e.type !== 'entree').sort((a, b) => b.t - a.t);
  }, [courant, auj, equipeDemo]);
  const MAX = 5;

  return (
    <div style={{ marginTop: 12 }}>
      <p style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
        Derniers échanges
        {courant?.ok && evts.length > MAX && <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--muted)' }}>{MAX} sur {evts.length}</span>}
        <button onClick={onHistorique} style={{ ...lien, marginLeft: 'auto' }}><History size={13} /> Historique complet</button>
      </p>
      {!courant && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>Chargement de l’historique…</p>}
      {courant && !courant.ok && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--st-echec-fg)' }}>Historique indisponible : {courant.erreur}.</p>}
      {courant?.ok && courant.erreurEquipe && !equipeDemo && (
        <p style={{ margin: '0 0 4px', fontSize: 12, color: 'var(--st-attente-fg)' }}>Les appels de l’équipe n’ont pas pu être lus ({courant.erreurEquipe}).</p>
      )}
      {courant?.ok && evts.length === 0 && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>Rien encore depuis son entrée dans le parcours.</p>}
      {courant?.ok && evts.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
          {evts.slice(0, MAX).map((e, i) => {
            const Icone = ICONE_EVT[e.type];
            return (
              <li key={i} style={{ display: 'grid', gridTemplateColumns: '84px 16px minmax(0,1fr)', gap: 8, alignItems: 'start', padding: '6px 10px',
                                   borderTop: i ? '1px solid var(--blue-faint)' : 'none', fontSize: 12.5, background: e.type === 'equipe' ? '#f8fafc' : 'white' }}>
                <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{formatDateTime(e.quand)}</span>
                <Icone size={14} style={{ color: `var(--st-${e.ton}-fg)`, marginTop: 1 }} />
                <span style={{ minWidth: 0, color: 'var(--text)' }}>
                  {e.titre}
                  {e.detail && <span style={{ display: 'block', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.detail}>{e.type === 'equipe' ? '« ' + e.detail + ' »' : e.detail}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** « Samah le 28/11 à 10:12 — Messagerie » : le dernier appel de l'équipe, en une ligne. */
/** Pourquoi elle est dans la rubrique, en clair : le motif écrit dans sa sortie du parcours. */
function texteMotifRouge(e: EntreeRouge): string {
  const t = e.texte || (e.motif === 'refus' ? 'refus à l’appel' : e.motif === 'numero_invalide' ? 'numéro invalide ou bloqué'
    : e.motif === 'examen' ? 'proposée par la règle automatique' : 'mise à la main')
    + (e.commentaire && !e.texte ? ' — ' + e.commentaire : '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function texteDernierAppel(d: DernierAppel, moi: string): string {
  const res = resultatParCode(d.resultat);
  return `${d.par === moi ? 'vous' : d.par} le ${formatDate(d.jour).slice(0, 5)} à ${heure(d.le)} — ${res?.libelle ?? d.resultat}`
    + (d.date_resultat ? ` (${formatDate(d.date_resultat).slice(0, 5)})` : '')
    + (d.sans_appel ? ' · sans appel' : '');
}

/**
 * LA CARTE D'APPEL — ce qu'il faut pour UN appel, et rien d'autre.
 *
 * ⚠️ Un vrai composant, déclaré hors de la vue et remonté à chaque patiente (`key`) : son état
 * (commentaire, date) appartient à la patiente affichée, et défini dans la vue, React le
 * recréerait à chaque frappe — la zone de texte perdrait le focus.
 */
function CarteAppel({ t, etat, moi, auj, compteur, refe, aPrendre, resa, occupe, erreurServeur, token, dernierEquipe, equipeDemo, maquette,
  itvActive = false, itvAllumee = false, itv = null, estAdmin = false,
  onAppeler, onNoter, onPasser, onPause, onHistorique, onTranscript, onListeRouge, onOrthop, onMail }: {
  t: TacheEquipe;
  /**
   * L'INTERVENTION ORTHOP AUTOMATIQUE (2026-12-14, `itvEquipe.ts`). `itvActive` : le serveur crée une
   * intervention pour mes notes — le commentaire devient obligatoire et l'état de l'intervention
   * remplace la case « Noté aussi dans ORTHOP ». `itvAllumee` sans `itvActive` : pas pour mon compte.
   */
  itvActive?: boolean;
  itvAllumee?: boolean;
  /** Où en est l'intervention de la note du jour (`null` : rien à dire). */
  itv?: AffichageItv | null;
  estAdmin?: boolean;
  /**
   * Mode démo : l'appel est simulé, et le mail part pour de faux (avec la note ou depuis le bouton
   * « Mail »). En réel, l'envoi des mails n'est pas activé : aperçu seulement.
   */
  maquette: boolean;
  /** Cocher / décocher « Noté aussi dans ORTHOP » sur un appel déjà noté. */
  onOrthop: (v: boolean) => void;
  /** Démo : un mail envoyé depuis le bouton « Mail » (simulé). */
  onMail: (modele: ModeleMail, objet: string) => void;
  /** Pour lire l'historique de la patiente à l'ouverture de la fiche. */
  token: string;
  /** Le dernier appel noté par l'équipe sur ses dossiers, tous jours confondus. */
  dernierEquipe: DernierAppel | null;
  /** En démo : ses appels de l'équipe, tirés de ce navigateur. */
  equipeDemo?: LigneEquipe[];
  /** La mettre en liste rouge (sortie du parcours). Rend la raison d'un refus, ou `null`. */
  onListeRouge: (motif: string) => Promise<string | null>;
  etat: EtatTache;
  moi: string;
  auj: string;
  compteur: Compteur;
  /** La conseillère attitrée : la première de l'équipe qui a noté un appel avec elle ('' sinon). */
  refe: string;
  /** Personne ne l'a encore appelée : elle sera à celle qui note le premier appel. */
  aPrendre?: boolean;
  /**
   * RÉSERVER SES MAMANS (2026-12-10) : qui l'a réservée (`null` : personne). `undefined` : serveur
   * d'avant, la fiche montre alors l'ancienne conseillère attitrée.
   */
  resa?: { par: string; aMoi: boolean } | null;
  /** Un enregistrement est en cours : les boutons attendent. */
  occupe?: boolean;
  /** Le serveur a refusé ou n'a pas répondu : le résultat n'est PAS enregistré. */
  erreurServeur?: string;
  onAppeler: () => void;
  onNoter: (code: CodeResultat, date: string | undefined, commentaire: string, options: OptionsNote) => void;
  onPasser: () => void;
  onPause: () => void;
  onHistorique: () => void;
  onTranscript: () => void;
}) {
  const [commentaire, setCommentaire] = useState(etat.commentaire ?? '');
  const [avecDate, setAvecDate] = useState<Resultat | null>(null);
  const [date, setDate] = useState(etat.dateResultat ?? '');
  const [erreur, setErreur] = useState('');
  /**
   * Le verrou des résultats : l'heure du clic sur « Appeler » DANS CE NAVIGATEUR (l'horloge du
   * serveur peut différer de quelques secondes), sinon celle qu'il a enregistrée si la carte est
   * rouverte après un clic. Une correction d'un résultat déjà noté n'attend pas.
   */
  const [appelClic, setAppelClic] = useState<number | null>(null);
  /**
   * « Mettre à jour sans appeler » (2026-12-10, demande de l'équipe) : pour un dossier qui n'a pas
   * besoin d'un appel. Tous les résultats se débloquent tout de suite, avec les mêmes effets ; la
   * note est marquée « sans appel » et ne compte pas comme un appel dans « Activité équipe ».
   */
  const [sansAppel, setSansAppel] = useState(false);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const [mailOuvert, setMailOuvert] = useState(false);
  // « Noté aussi dans ORTHOP » (enregistré) et le mail qui part avec la note (démo seulement).
  const [orthop, setOrthop] = useState(Boolean(etat.orthop));
  const [mailAuto, setMailAuto] = useState(maquette && Boolean(t.r.email) && !etat.mail);
  /** RDV, promesse, et la DATE BUTOIR d'un envoi promis (2026-12-08). */
  const avecDateDe = (res: Resultat) => res.avecDate || res.code === 'jointe_envoie';
  /** Le formulaire « Liste rouge » : fermé, ou ouvert avec son motif. */
  const [rouge, setRouge] = useState<{ motif: string; erreur: string; enCours: boolean } | null>(null);
  const confirmerRouge = async () => {
    if (!rouge || rouge.motif.trim().length < 3 || rouge.enCours) return;
    setRouge({ ...rouge, enCours: true, erreur: '' });
    const err = await onListeRouge(rouge.motif.trim());
    if (err) setRouge(x => (x ? { ...x, enCours: false, erreur: err } : x));
  };
  const r = t.r;
  const dejaFait = Boolean(etat.resultat);
  /** La note du jour est suivie par une intervention automatique (voir `affichageItv`). */
  const suivie = dejaFait && itv !== null;
  const debutAppel = appelClic ?? (etat.appeleLe ? Date.parse(etat.appeleLe) : null);
  const resteSecondes = debutAppel === null ? null : Math.max(0, Math.ceil((debutAppel + VERROU_RESULTAT_SECONDES * 1000 - maintenant) / 1000));
  const verrouille = resultatsVerrouilles({ dejaFait, sansAppel, resteSecondes });
  // Une CORRECTION garde « sans appel » tant qu'aucun appel n'a été lancé depuis.
  const noteSansAppel = dejaFait ? Boolean(etat.sansAppel) && !etat.appeleLe && appelClic === null : sansAppel;
  useEffect(() => {
    if (!verrouille || debutAppel === null) return;
    const id = window.setInterval(() => setMaintenant(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [verrouille, debutAppel]);
  const dateMax = decalerJours(auj, PLAFOND_SUSPENSION_JOURS);
  // ⚠️ Plus de trame d'appel dans la carte (retirée le 2026-12-01) : `src/lib/trames.ts` reste
  // de côté, non importé, tant que les trames ne sont pas validées par le client.
  // Le relais IA (2026-12-07) vaut pour TOUTES les rubriques, rappels et dossiers anciens compris :
  // avant la note on l'annonce, après on donne l'heure prévue (ou pourquoi il n'y en aura pas).
  const relais = relaisApresNote(etat.resultat, etat.faitLe, r.dernier_appel);
  const auto = [
    relais ? { texte: texteRelais(relais), relais: relais.etat !== 'aucun' } : { texte: relaisAvantNote(), relais: true },
    ...(estRappel(t.groupe) || t.groupe === 'anciens' ? [] : automatiqueDuJour(t.jourParcours)),
  ];

  const options = (): OptionsNote => ({ orthop, mailAuto: maquette && mailAuto && Boolean(r.email) && !etat.mail, sansAppel: noteSansAppel });
  /**
   * Intervention automatique : un résultat cliqué SANS commentaire n'est pas enregistré, il attend
   * ici le commentaire (phrases en un clic, puis « Valider »). Avec un commentaire déjà tapé, le
   * clic enregistre tout de suite, comme avant.
   */
  const [enAttente, setEnAttente] = useState<Resultat | null>(null);
  const zoneCommentaire = useRef<HTMLTextAreaElement>(null);
  const manque = commentaireManque(itvActive, commentaire);
  const choisir = (res: Resultat) => {
    if (verrouille) return;
    setErreur('');
    if (avecDateDe(res)) {
      // L'envoi promis : une date butoir proposée d'office (modifiable), pour ne pas ralentir la note.
      if (res.code === 'jointe_envoie' && !date) setDate(decalerJours(auj, DATE_BUTOIR_ENVOI_JOURS));
      setEnAttente(null); setAvecDate(res); return;
    }
    if (manque) { setAvecDate(null); setEnAttente(res); return; }
    onNoter(res.code, undefined, commentaire.trim(), options());
  };
  const validerEnAttente = () => {
    if (!enAttente || manque || verrouille) return;
    onNoter(enAttente.code, undefined, commentaire.trim(), options());
  };
  /** Une phrase en un clic : elle remplace le commentaire, qui reste modifiable. */
  const prendrePhrase = (p: string) => { setCommentaire(p); setErreur(''); zoneCommentaire.current?.focus(); };
  const enregistrerAvecDate = () => {
    if (!avecDate || verrouille) return;
    if (manque) { setErreur('Ajoutez un commentaire.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < auj) { setErreur('Indiquez une date à venir.'); return; }
    if (date > dateMax) { setErreur(`Au plus ${PLAFOND_SUSPENSION_JOURS} jours : jusqu’au ${formatDate(dateMax)}.`); return; }
    onNoter(avecDate.code, date, commentaire.trim(), options());
  };
  /** Le mail qui partirait avec chaque résultat, pour l'annoncer avant la note (démo). */
  const mailDe = (code: CodeResultat) => modeleDuResultat(code, compteur.palier.code);
  // Le bouton « Mail » : le modèle de la situation (le résultat du jour s'il y en a un), et la date
  // qu'il cite (date butoir ou RDV) — le texte vient du serveur.
  const modeleMail = (etat.resultat ? mailDe(etat.resultat) : null) ?? modeleDeRelance(compteur.palier.code);
  const dateMail = etat.dateResultat ?? t.suspension?.date ?? null;

  const ligneIA = [
    t.relanceIA ? `IA ${t.relanceIA.libelle} : ${t.appel.texte.toLowerCase()}` : 'Pas encore appelée par l’IA',
    'SMS : ' + t.sms.texte.toLowerCase().replace(/^sms /, ''),
    t.mail ? 'mail : ' + t.mail.texte.toLowerCase().replace(/^mail /, '') : null,
  ].filter(Boolean).join(' · ');

  return (
    <section style={{ background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', padding: '18px 22px' }}>
      {/* Qui, et pourquoi on l'appelle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: 'var(--muted)', letterSpacing: '.3px' }}>
            {dejaFait ? 'MODIFIER LE RÉSULTAT' : t.groupe === 'rappel_rdv' ? 'RAPPEL SUITE RDV MÉDICAL' : t.groupe === 'rappel_envoi' ? 'RAPPEL SUITE ENVOI PROMIS' : t.groupe === 'rappel_promesse' ? 'RAPPEL SUITE PROMESSE'
              : t.groupe === 'anciens' ? 'DOSSIER ANCIEN' : 'À APPELER'} · J+{t.jourParcours}
            {(t.retard ?? 0) > 0 && <span style={{ color: 'var(--st-attente-fg)' }}> · appel de J+{jourDeLEtape(t)} en retard de {t.retard} {t.retard === 1 ? 'jour' : 'jours'}</span>}
          </p>
          <button onClick={onHistorique} title="Voir tout son parcours"
            style={{ border: 'none', background: 'none', padding: 0, margin: '3px 0 0', cursor: 'pointer', fontFamily: 'Lexend,sans-serif',
                     fontSize: 21, fontWeight: 800, color: 'var(--text)', textAlign: 'left' }}>
            {nomDe(r)}
          </button>
          <p style={{ margin: '3px 0 0', fontSize: 13.5, color: 'var(--text-2)' }}>
            Fin de location le {formatDate(finLocation(r))} · ordonnance attendue depuis <strong>{t.jourParcours} jours</strong>
          </p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 7 }}>
            <Chip texte={`Relance n° ${compteur.n + 1} depuis le ${formatDate(compteur.depuis).slice(0, 5)}`} ton="encours"
              titre={`Déjà ${compteur.n} : ${compteur.ia} appels IA, ${compteur.ecrits} écrits, ${compteur.equipe} appels de l’équipe. Maquette : les écrits sont comptés d’après le calendrier.`} />
            <Chip texte={compteur.palier.texte} ton={compteur.palier.ton} titre="Paliers du document : 1 à 9, 10 à 19, 20 et plus" />
            {resa !== undefined && (resa
              ? <>
                  <Chip texte={resa.aMoi ? 'Votre maman réservée' : 'Réservée par ' + resa.par} ton={resa.aMoi ? 'encours' : 'neutre'}
                    titre={resa.aMoi ? 'Vous la suivez jusqu’à J+29.' : 'Une collègue la suit jusqu’à J+29. Non bloquant : vous pouvez l’appeler, en cas d’absence notamment.'} />
                </>
              : <Chip texte="Non réservée" ton="attente" titre="Personne ne la suit encore : elle sera à vous si vous notez cet appel." />)}
            {resa === undefined && refe && <Chip texte={refe === moi ? 'Votre patiente attitrée' : 'Attitrée à ' + refe} ton={refe === moi ? 'encours' : 'neutre'}
              titre="Elle reste à la conseillère qui a noté le premier appel avec elle, jusqu’à la fin du parcours. Non bloquant : en cas d’absence, n’importe qui peut l’appeler." />}
            {resa === undefined && !refe && aPrendre && <Chip texte="À prendre" ton="attente"
              titre="Personne de l’équipe ne l’a encore appelée : elle sera votre patiente attitrée si vous notez cet appel, jusqu’à la fin du parcours." />}
          </div>
          {/* Qui l'a appelée à la main la dernière fois (réunion du 2026-12-02) */}
          <p style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0 0', fontSize: 13, color: dernierEquipe ? 'var(--text-2)' : 'var(--muted)' }}>
            <Headset size={14} style={{ color: dernierEquipe ? 'var(--blue)' : 'var(--muted)', flexShrink: 0 }} />
            {dernierEquipe
              ? <span>Dernier appel de l’équipe : <strong style={{ color: 'var(--text)' }}>{texteDernierAppel(dernierEquipe, moi)}</strong>
                  {dernierEquipe.commentaire && <span style={{ color: 'var(--muted)' }}> · « {dernierEquipe.commentaire} »</span>}</span>
              : 'Jamais appelée par l’équipe.'}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ margin: '0 0 7px', fontFamily: 'Lexend,sans-serif', fontSize: 18, fontWeight: 700, color: 'var(--text)', letterSpacing: '.5px' }}>
            {telLisible(r.telephone)}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {/* Le mail de l'équipe : un modèle par situation, rendu par le serveur. Aperçu seulement en
                réel (l'envoi attend la validation des textes) ; en démo, l'envoi est simulé. */}
            <button onClick={() => setMailOuvert(true)} disabled={!r.email}
              title={r.email ? (maquette ? 'Choisir un mail et l’envoyer (démonstration : rien ne part)' : 'Voir le mail qui lui serait envoyé') : 'Pas d’adresse e-mail sur ce dossier'}
              style={{ ...boutonDiscret, minHeight: 42, opacity: r.email ? 1 : .45, cursor: r.email ? 'pointer' : 'not-allowed' }}>
              <Mail size={15} /> Mail
            </button>
            {/* ⚠️ En démonstration, l'appel est SIMULÉ (2026-12-08) : on présente l'écran avec de
                vraies patientes, un clic ne doit pas les faire appeler par 3CX. */}
            {/* Format national (« 0972303786 », jamais « +33… ») : c'est ce que 3CX doit composer. */}
            <a href={'tel:' + telAComposer(r.telephone)}
              onClick={e => {
                // La maman d'une collègue : on peut l'appeler, mais on le confirme (2026-12-10).
                const question = confirmationAppel(nomDe(r), resa);
                if (question && !window.confirm(question)) { e.preventDefault(); return; }
                if (maquette) e.preventDefault(); const n = Date.now(); setAppelClic(n); setMaintenant(n); onAppeler();
              }}
              style={boutonPrincipal} title={maquette ? 'Démonstration : l’appel est simulé, 3CX ne compose rien' : 'Ouvre l’appel dans 3CX'}>
              <Phone size={16} /> {maquette ? 'Appeler (simulé)' : 'Appeler'}
            </a>
          </div>
          {mailOuvert && (
            <ApercuMailEquipe token={token} ids={t.ids} nom={nomDe(r)} modeleInitial={modeleMail} date={dateMail}
              apresAppel={etat.resultat === 'messagerie' || etat.resultat === 'pas_de_reponse'}
              demo={maquette ? { dejaEnvoye: etat.mail ?? null, onEnvoyer: onMail } : undefined}
              onClose={() => setMailOuvert(false)} />
          )}
          {maquette && etat.mail && (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--st-ok-fg)', display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
              <Mail size={12} /> Mail envoyé à {heure(etat.mail.le)} · {libelleModele(etat.mail.modele)}
            </p>
          )}
          {etat.appeleLe && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--st-encours-fg)' }}>Appel lancé à {heure(etat.appeleLe)}</p>}
          {!etat.appeleLe && etat.sansAppel && etat.faitLe && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted)' }}>Mis à jour sans appel à {heure(etat.faitLe)}</p>}
        </div>
      </div>

      {/* Le rappel contextualisé : pourquoi on la rappelle aujourd'hui */}
      {t.suspension && (
        <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--st-attente-bg)', border: '1px solid var(--st-attente-bd)', borderRadius: 'var(--r-md)', fontSize: 13, color: 'var(--st-attente-fg)' }}>
          <strong>{texteSuspension(t.suspension)}</strong>
          {' '}— noté par {t.suspension.par} le {formatDateTime(t.suspension.le)}
          {t.suspension.commentaire && <> : « {t.suspension.commentaire} »</>}
        </div>
      )}

      {/* Ce qui a déjà été fait, en une phrase, et ce que l'automate fera aujourd'hui */}
      <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--blue-faint)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: 13, lineHeight: 1.6 }}>
        <span style={{ fontWeight: 700, color: t.iaLaEue ? 'var(--st-ok-fg)' : 'var(--st-attente-fg)' }}>
          {t.iaLaEue ? 'L’IA lui a parlé' : 'L’IA ne l’a pas eue'}
        </span>
        <span style={{ color: 'var(--text-2)' }}> · {ligneIA}</span>
        {r.resultat_ia && <span style={{ display: 'block', color: 'var(--muted)' }}>Dernier résumé de l’IA : « {r.resultat_ia} »</span>}
        {auto.map((a, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 5, color: a.relais ? 'var(--st-encours-fg)' : 'var(--muted)' }}>
            <Bot size={13} /> Aujourd’hui : {a.texte}
          </span>
        ))}
        {aUnTranscript(r) && (
          <span style={{ display: 'flex', gap: 14, marginTop: 3, flexWrap: 'wrap' }}>
            <button onClick={onTranscript} style={lien}><FileText size={13} /> Lire l’appel de l’IA</button>
          </span>
        )}
      </div>

      {/* Les derniers échanges, sans ouvrir l'historique complet (réunion du 2026-12-02) */}
      <DerniersEchanges token={token} ids={t.ids} auj={auj} equipeDemo={equipeDemo} onHistorique={onHistorique} />

      {/* Le résultat */}
      <p style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', margin: '16px 0 7px', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
        {noteSansAppel ? 'Résultat (sans appel)' : 'Résultat de l’appel'}
        {verrouille && (
          <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 600, color: 'var(--st-encours-fg)' }}>
            <Clock size={13} />
            {resteSecondes === null
              ? 'Cliquez sur « Appeler » : les résultats se débloquent 15 secondes après.'
              : `Disponible dans ${resteSecondes} s`}
          </span>
        )}
        {verrouille && resteSecondes === null && (
          <button onClick={() => setSansAppel(true)} style={{ ...lien, fontSize: 12.5 }}
            title="Pour un dossier qui n’a pas besoin d’un appel : tous les résultats se débloquent, la note est marquée « sans appel » et ne compte pas comme un appel.">
            Mettre à jour sans appeler
          </button>
        )}
        {sansAppel && !dejaFait && (
          <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: 'var(--st-encours-fg)' }}>
            Sans appel : choisissez le résultat. Il ne comptera pas comme un appel.
            {/* Annuler le « sans appel » ferme aussi un résultat en attente : sinon il se validerait comme un vrai appel. */}
            <button onClick={() => { setSansAppel(false); setEnAttente(null); setAvecDate(null); setErreur(''); }} style={{ ...lien, fontSize: 12.5 }}>Annuler</button>
          </span>
        )}
      </p>
      <textarea ref={zoneCommentaire} value={commentaire} onChange={e => { setCommentaire(e.target.value); setErreur(''); }} rows={2} maxLength={1000}
        placeholder={itvActive ? 'Commentaire (obligatoire) : ce qu’elle a dit, ce qui est convenu' : 'Commentaire (facultatif) : ce qu’elle a dit, ce qui est convenu'}
        aria-label={itvActive ? 'Commentaire (obligatoire)' : 'Commentaire (facultatif)'} aria-required={itvActive || undefined}
        style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '8px 10px', borderRadius: 8, fontFamily: 'inherit', fontSize: 13, color: 'var(--text)', marginBottom: 8,
                 border: `1px solid ${manque && (enAttente || avecDate) ? 'var(--st-attente-fg)' : 'var(--border)'}` }} />
      {/* Le mail qui part avec la note (démo : simulé ; réel : pas encore activé), et le report dans ORTHOP. */}
      <div style={{ display: 'grid', gap: 6, margin: '0 0 10px', padding: '8px 12px', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: 12.5, color: 'var(--text-2)' }}>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: maquette && r.email && !etat.mail ? 'pointer' : 'default', opacity: maquette ? 1 : .7 }}>
          <input type="checkbox" checked={maquette && mailAuto && Boolean(r.email) && !etat.mail} disabled={!maquette || !r.email || Boolean(etat.mail)} onChange={e => setMailAuto(e.target.checked)} style={{ marginTop: 2 }} />
          <span>
            <strong style={{ color: 'var(--text)' }}>Envoyer le mail automatiquement avec le résultat</strong>
            <span style={{ display: 'block', color: 'var(--muted)' }}>
              {!maquette ? 'Pas encore activé : les textes des mails attendent leur validation. Le bouton « Mail » montre ce qui partirait.'
                : !r.email ? 'Pas d’adresse e-mail sur ce dossier : aucun mail ne partira.'
                : etat.mail ? `Un mail est déjà parti aujourd’hui (${libelleModele(etat.mail.modele)}) : un seul par patiente et par jour.`
                : `Messagerie ou pas de réponse : ${libelleModele(modeleDeRelance(compteur.palier.code)).toLowerCase()} · Jointe, va envoyer : « Comme convenu » · RDV médical : « Après votre rendez-vous ».`}
            </span>
          </span>
        </label>
        {/* Intervention automatique (2026-12-14). Une note SUIVIE (`itv` non nul) montre l'état de
            son intervention, même fonction coupée depuis ; la case revient si le serveur y a renoncé
            (« Notée à la main »). Une note NON suivie (d'avant l'activation, pendant une coupure, d'une
            collègue) garde la case d'aujourd'hui. Une note à venir, fonction active : l'annonce. */}
        {!suivie && !(itvActive && !dejaFait) && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={orthop} onChange={e => { setOrthop(e.target.checked); if (dejaFait) onOrthop(e.target.checked); }} style={{ marginTop: 2 }} />
            <span>
              <strong style={{ color: 'var(--text)' }}>Noté aussi dans ORTHOP</strong>
              <span style={{ display: 'block', color: 'var(--muted)' }}>Le tableau de bord n’écrit pas dans ORTHOP : reportez-y l’appel, puis cochez. Les appels non reportés sont comptés dans l’en-tête.</span>
              {itvAllumee && !itvActive && !estAdmin && (
                <span style={{ display: 'block', color: 'var(--st-attente-fg)', fontWeight: 600 }}>La création automatique n’est pas activée pour votre compte : continuez à créer vos interventions à la main.</span>
              )}
            </span>
          </label>
        )}
        {itvActive && !dejaFait && (
          <span style={{ color: 'var(--muted)' }}>
            <strong style={{ color: 'var(--text)' }}>Intervention ORTHOP créée automatiquement</strong> avec le résultat et votre commentaire, dans la minute. Ne la créez pas à la main.
          </span>
        )}
        {suivie && itv && (
          <span role="status" style={{ fontWeight: 600, color: itv.ton === 'ok' ? 'var(--st-ok-fg)' : itv.ton === 'alerte' ? 'var(--st-attente-fg)' : 'var(--muted)' }}>
            {itv.ton === 'ok' ? '✓ ' : itv.ton === 'alerte' ? '⚠ ' : ''}{itv.texte}
          </span>
        )}
        {suivie && itv?.aLaMain && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={orthop} onChange={e => { setOrthop(e.target.checked); onOrthop(e.target.checked); }} style={{ marginTop: 2 }} />
            <strong style={{ color: 'var(--text)' }}>Notée à la main dans ORTHOP</strong>
          </label>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {resultatsProposes(noteSansAppel).map(res => {
          const choisi = avecDate?.code === res.code || enAttente?.code === res.code || (!avecDate && !enAttente && etat.resultat === res.code);
          const avecMail = maquette && mailAuto && Boolean(r.email) && !etat.mail && mailDe(res.code);
          return (
            <button key={res.code} onClick={() => choisir(res)} disabled={occupe || verrouille}
              title={verrouille ? (resteSecondes === null ? 'Cliquez d’abord sur « Appeler », ou sur « Mettre à jour sans appeler »' : `Disponible dans ${resteSecondes} s`)
                : (res.code === 'jointe_envoie'
                  ? 'Elle s’engage à envoyer son ordonnance : pas de relance jusqu’à la date butoir ; si elle n’est pas arrivée, elle revient le lendemain en « Rappel envoi promis ».'
                  : res.effet) + (avecMail ? ` Mail envoyé avec la note : ${libelleModele(avecMail)}.` : '')}
              style={{
                minHeight: 40, padding: '0 10px', borderRadius: 'var(--r-md)', cursor: occupe ? 'wait' : verrouille ? 'not-allowed' : 'pointer',
                opacity: verrouille ? .4 : occupe ? .6 : 1, filter: verrouille ? 'grayscale(1)' : undefined,
                fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: 700,
                border: `1px solid var(--st-${res.ton}-bd)`, background: `var(--st-${res.ton}-bg)`, color: `var(--st-${res.ton}-fg)`,
                outline: choisi ? `2px solid var(--st-${res.ton}-fg)` : undefined, outlineOffset: 1,
              }}>
              {res.libelle}{avecDateDe(res) ? ' (date)' : ''}
              {avecMail && <Mail size={12} style={{ marginLeft: 5, verticalAlign: '-1px' }} aria-label="avec mail" />}
            </button>
          );
        })}
      </div>
      {avecDate && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10, padding: '10px 12px', background: 'var(--st-encours-bg)', border: '1px solid var(--st-encours-bd)', borderRadius: 'var(--r-md)' }}>
          <label style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600 }}>
            {avecDate.code === 'rdv' ? 'Date du rendez-vous' : avecDate.code === 'jointe_envoie' ? 'Date butoir de l’envoi' : 'Date promise'}{' '}
            <input type="date" value={date} min={auj} max={dateMax} onChange={e => { setDate(e.target.value); setErreur(''); }}
              style={{ marginLeft: 6, minHeight: 32, padding: '0 8px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'inherit' }} />
          </label>
          <button onClick={enregistrerAvecDate} disabled={occupe || verrouille} style={{ ...boutonPrincipal, minHeight: 34, fontSize: 12.5, opacity: occupe || verrouille ? .6 : 1 }}>Enregistrer</button>
          <button onClick={() => { setAvecDate(null); setErreur(''); }} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>Annuler</button>
          {itvActive && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flexBasis: '100%', fontSize: 12.5, color: 'var(--text-2)' }}>
              Commentaire obligatoire :
              {PHRASES_ITV[avecDate.code].map(p => <button key={p} type="button" onClick={() => prendrePhrase(p)} style={pucePhrase}>{p}</button>)}
            </span>
          )}
          <span style={{ fontSize: 12, color: 'var(--st-encours-fg)', flexBasis: '100%' }}>
            {avecDate.code === 'jointe_envoie'
              ? `Pas de relance jusqu’à cette date (proposée à ${DATE_BUTOIR_ENVOI_JOURS} jours, ${PLAFOND_SUSPENSION_JOURS} au plus). Si l’ordonnance n’est pas arrivée, elle revient le lendemain en « Rappel envoi promis ».`
              : `Les relances seront suspendues jusqu’à cette date (${PLAFOND_SUSPENSION_JOURS} jours au plus), puis elle reviendra en « Rappel » le lendemain.`}
          </span>
          {erreur && <span style={{ fontSize: 12.5, color: 'var(--st-echec-fg)' }}>{erreur}</span>}
        </div>
      )}

      {/* Intervention automatique : le résultat choisi attend son commentaire. */}
      {enAttente && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10, padding: '10px 12px', background: 'var(--st-encours-bg)', border: '1px solid var(--st-encours-bd)', borderRadius: 'var(--r-md)' }}>
          <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600, flexBasis: '100%' }}>Commentaire obligatoire pour « {enAttente.libelle} » :</span>
          {PHRASES_ITV[enAttente.code].map(p => <button key={p} type="button" onClick={() => prendrePhrase(p)} style={pucePhrase}>{p}</button>)}
          <span style={{ flexBasis: '100%', height: 0 }} />
          <button onClick={validerEnAttente} disabled={occupe || manque || verrouille}
            title={manque ? 'Écrivez un commentaire, ou cliquez une phrase' : undefined}
            style={{ ...boutonPrincipal, minHeight: 34, fontSize: 12.5, opacity: occupe || manque || verrouille ? .5 : 1, cursor: manque || verrouille ? 'not-allowed' : occupe ? 'wait' : 'pointer' }}>Valider</button>
          <button onClick={() => { setEnAttente(null); setErreur(''); }} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>Annuler</button>
          <span style={{ fontSize: 12, color: 'var(--st-encours-fg)', flexBasis: '100%' }}>
            Un clic sur une phrase remplit le commentaire, que vous pouvez compléter. Il sera recopié dans l’intervention ORTHOP de cet appel.
          </span>
        </div>
      )}

      {occupe && <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>Enregistrement…</p>}
      {erreurServeur && (
        <p role="alert" style={{ margin: '10px 0 0', padding: '8px 12px', fontSize: 13, color: 'var(--st-echec-fg)', background: 'var(--st-echec-bg)', border: '1px solid var(--st-echec-bd)', borderRadius: 'var(--r-md)' }}>
          {erreurServeur}
        </p>
      )}

      {/* Passer, ou faire une pause */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {!dejaFait ? (
          <>
            <button onClick={onPasser} style={boutonDiscret} title="La remettre dans la file et passer à la suivante"><SkipForward size={14} /> Passer</button>
            <button onClick={onPause} style={boutonDiscret} title="La remettre dans la file et s’arrêter"><Coffee size={14} /> Pause</button>
            {etat.prisPar === moi && etat.prisLe && (
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                Réservée pour vous jusqu’à {heure(new Date(Date.parse(etat.prisLe) + RESERVATION_MINUTES * 60_000).toISOString())}
              </span>
            )}
          </>
        ) : (
          <button onClick={onPause} style={boutonDiscret}>Fermer sans changer</button>
        )}
        {!rouge && (
          <button onClick={() => setRouge({ motif: '', erreur: '', enCours: false })}
            style={{ ...boutonDiscret, marginLeft: 'auto', color: 'var(--st-echec-fg)', borderColor: 'var(--st-echec-bd)' }}
            title="La sortir du parcours : plus aucun appel, SMS ni mail de relance">
            <Ban size={14} /> Liste rouge
          </button>
        )}
      </div>

      {/* Mettre en liste rouge : un motif, et elle sort du parcours (réunion du 2026-12-02) */}
      {rouge && (
        <div style={{ marginTop: 10, padding: '10px 12px', background: 'var(--st-echec-bg)', border: '1px solid var(--st-echec-bd)', borderRadius: 'var(--r-md)' }}>
          <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 700, color: 'var(--st-echec-fg)' }}>Mettre {nomDe(r)} en liste rouge</p>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--text-2)' }}>
            Elle sort du parcours : plus aucun appel (IA ni équipe), SMS ni mail de relance, sur tous ses dossiers. On peut l’y remettre depuis l’onglet « Liste rouge ».
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={rouge.motif} onChange={e => setRouge({ ...rouge, motif: e.target.value, erreur: '' })} maxLength={250} autoFocus
              onKeyDown={e => { if (e.key === 'Enter') void confirmerRouge(); }}
              placeholder="Motif (obligatoire) : pourquoi la sortir du parcours" aria-label="Motif de la mise en liste rouge"
              style={{ flex: 1, minWidth: 220, minHeight: 34, padding: '0 10px', borderRadius: 8, border: '1px solid var(--st-echec-bd)', fontFamily: 'inherit', fontSize: 13 }} />
            <button onClick={() => { void confirmerRouge(); }} disabled={rouge.motif.trim().length < 3 || rouge.enCours}
              style={{ ...boutonPrincipal, minHeight: 34, fontSize: 12.5, background: 'var(--st-echec-fg)', opacity: rouge.motif.trim().length < 3 || rouge.enCours ? .5 : 1 }}>
              <Ban size={14} /> {rouge.enCours ? 'Enregistrement…' : 'Confirmer'}
            </button>
            <button onClick={() => setRouge(null)} disabled={rouge.enCours} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>Annuler</button>
          </div>
          {rouge.erreur && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--st-echec-fg)' }}>Non enregistré : {rouge.erreur}.</p>}
        </div>
      )}
    </section>
  );
}

type Vue = 'appels' | 'anciens' | 'suspendues' | 'bascule' | 'rouge' | 'invalides';

/** Les états d'acheminement des écrits, en clair (liste rouge). */
const LIB_ECRIT: Record<string, string> = {
  envoye: 'envoyé', livre: 'livré', ouvert: 'ouvert', clique: 'cliqué', echec: 'non livré', echec_envoi: 'échec d’envoi',
  non_concerne: 'non concerné', ordonnance_recue: 'non envoyé (ordonnance reçue)',
};

export function AppelsEquipe({ relances, user, onSorties, onSynchronise }: {
  relances: Relance[];
  user: AuthUser;
  /**
   * Le serveur vient de sortir des dossiers du parcours (liste rouge, « Invalide / bloqué »), ou
   * de les y remettre : le parent applique ces sorties à sa liste, sans attendre la relecture.
   */
  onSorties?: (sorties: SortieRelance[]) => void;
  /** Une synchronisation ORTHOP vient de se terminer : le parent recharge les relances. */
  onSynchronise?: () => void;
}) {
  const moiReel = user.nom || user.username;
  /** Les membres joués en démo : soi, et deux collègues fictives. */
  const equipeDemo = useMemo(() => [moiReel, ...COLLEGUES_DEMO], [moiReel]);
  /** Réel : tout est enregistré. Démo : rien ne part au serveur. Mémorisé dans ce navigateur. */
  const [mode, setMode] = useState<'reel' | 'demo'>(lireModeEquipe);
  const reel = mode === 'reel';
  const [identiteDemo, setIdentiteDemo] = useState(moiReel);
  /** Le jour simulé (démo) : pour montrer le lendemain d'un RDV, un mardi d'anciens, une bascule. */
  const [aujDemo, setAujDemo] = useState(aujourdhuiIso());
  /** L'état de la démo, dans ce navigateur. En réel, seules les bascules J+30 y vivent encore. */
  const [local, setLocal] = useState<Demo>(() => lireDemo());
  const [serveur, setServeur] = useState<EtatServeur | null>(null);
  const [erreurLecture, setErreurLecture] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreurCarte, setErreurCarte] = useState('');
  const [vue, setVue] = useState<Vue>('appels');
  const [courantCle, setCourantCle] = useState<string | null>(null);
  const [dernier, setDernier] = useState<{ cle: string; nom: string; libelle: string } | null>(null);
  const [info, setInfo] = useState('');
  const [recherche, setRecherche] = useState('');
  const [mesDossiers, setMesDossiers] = useState(false);
  /** Réserver ses mamans (2026-12-10) : ce que montre la file (null : selon le rôle), et la fenêtre de réservation. */
  const [filtre, setFiltre] = useState<FiltreResa | null>(null);
  const [reserverOuvert, setReserverOuvert] = useState(false);
  /**
   * L'ONGLET DE JOUR. Un groupe choisi : la liste le montre ET « Patiente suivante » pioche
   * dedans. 'tous' : toute la file. null : automatique (le groupe de la patiente en cours, sinon
   * le premier où il reste quelqu'un), et « Patiente suivante » suit l'ordre de la file.
   */
  const [onglet, setOnglet] = useState<Groupe | 'tous' | null>(null);
  const [parcours, setParcours] = useState<{ ids: number[]; nom: string } | null>(null);
  const [transcrit, setTranscrit] = useState<Relance | null>(null);
  const [, setTic] = useState(0);
  const fermerParcours = useCallback(() => setParcours(null), []);
  useEffect(() => { const id = window.setInterval(() => setTic(n => n + 1), 30_000); return () => window.clearInterval(id); }, []);

  // ── Réel : l'état vient du serveur, relu toutes les 20 s pour voir l'avancée des collègues ──
  // ⚠️ Une seule lecture à la fois (`relecture.ts`) : sous la pointe de 12h30 le 15/12, les relectures
  // s'empilaient sur n8n et l'enfonçaient.
  const charger = useMemo(() => uneSeuleALaFois(async () => {
    const r = await lireEtatEquipe(user.token);
    if (r.ok) { setServeur(r.data); setErreurLecture(''); } else setErreurLecture(r.erreur);
  }), [user.token]);
  useEffect(() => {
    if (!reel) return;
    const premier = window.setTimeout(() => { void charger(); }, 0);
    const id = window.setInterval(() => { void charger(); }, CADENCE_ETAT_MS);
    return () => { window.clearTimeout(premier); window.clearInterval(id); };
  }, [reel, charger]);
  /**
   * LA SYNCHRONISATION ORTHOP (2026-12-09) : en réel, la file reste fermée tant que personne de
   * l'équipe ne l'a synchronisée (ou jusqu'à 11h30). En démo, rien n'est fermé.
   */
  const sy = useSynchroEquipe(user.token, reel, onSynchronise);
  const changerMode = (m: 'reel' | 'demo') => {
    ecrireModeEquipe(m);
    setMode(m); setCourantCle(null); setDernier(null); setInfo(''); setErreurCarte(''); setOnglet(null);
  };

  /** Qui je suis et quel jour on est : le JETON et le SERVEUR en réel, les choix du bandeau en démo. */
  const identite = reel ? (serveur?.moi.par ?? moiReel) : identiteDemo;
  const auj = reel ? (serveur?.jour ?? aujourdhuiIso()) : aujDemo;
  const demo: Demo = useMemo(
    () => (reel ? (serveur ? etatVersDemo(serveur, relances, local.basculees) : { ...DEMO_VIDE, basculees: local.basculees })
      : { ...local, reservations: local.reservations ?? {}, derniers: derniersDesTaches(local.taches), premiers: premiersDesTaches(local.taches) }),
    [reel, serveur, relances, local],
  );

  const file = useMemo(() => fileDuJour(relances, auj, demo), [relances, auj, demo]);
  const parCle = useMemo(() => new Map(file.taches.map(t => [t.cle, t])), [file]);
  /**
   * ⚠️ LES DOSSIERS ANCIENS SONT À PART (demande du 2026-12-01) : un mardi, ils étaient 691 contre
   * 279 dans la file du jour, qu'ils noyaient. Ils ont leur onglet ; ils ne comptent ni dans
   * l'avancée de la journée, ni dans « Tous », et « Patiente suivante » de l'onglet Appels ne les
   * propose jamais — même quand la file du jour est finie.
   */
  const fileJour = useMemo(() => file.taches.filter(t => t.groupe !== 'anciens'), [file]);
  const anciens = useMemo(() => file.taches.filter(t => t.groupe === 'anciens'), [file]);
  const enAnciens = vue === 'anciens';
  /** La file où l'on pioche : celle de l'onglet affiché. */
  const fileVue = enAnciens ? anciens : fileJour;
  const parPatiente = useMemo(() => {
    const m = new Map<string, Relance[]>();
    for (const r of relances) { const k = clePatiente(r); m.set(k, [...(m.get(k) ?? []), r]); }
    return m;
  }, [relances]);
  const etats = demo.taches;
  /**
   * L'ÉQUIPE où l'on répartit les patientes (conseillère attitrée, 2026-12-08) : celle du SERVEUR en
   * réel (comptes actifs du recouvrement et de la facturation), les membres joués en démo. Un serveur
   * d'avant ne la donne pas : pas d'attitrée, plutôt qu'une répartition inventée.
   */
  const equipe = useMemo(() => (reel ? serveur?.equipe ?? [] : equipeDemo), [reel, serveur, equipeDemo]);
  /** Le serveur dit-il qui a noté le premier appel ? Un serveur d'avant non : pas d'attitrée du tout. */
  const attribution = demo.premiers !== undefined;
  const refeDe = (t: TacheEquipe) => attitreeDe(t.ids, demo.premiers);
  /** « Mes patientes attitrées » n'a de sens que si l'on fait partie de l'équipe (un admin n'en fait pas partie). */
  const dansLEquipe = equipe.includes(identite);
  // Les siennes ET celles à prendre : sans ces dernières, une conseillère qui coche ne verrait jamais les nouvelles.
  const filtreMoi = dansLEquipe && mesDossiers && attribution ? (t: TacheEquipe) => { const x = refeDe(t); return x === identite || x === ''; } : undefined;
  // ── RÉSERVER SES MAMANS (2026-12-10) ──────────────────────────────────────────────
  // Chaque agente réserve les mamans qu'elle suivra de J+4 à J+29. C'est une INFORMATION : la
  // maman d'une collègue reste appelable : « Appeler » demande alors confirmation (pas de « relais »,
  // décision du 2026-12-10). Un serveur d'avant ne donne pas `reservations` : l'ancienne conseillère
  // attitrée reste alors affichée.
  const resa = demo.reservations;
  /** Sans la fiche ORTHOP dans la liste des relances, les réservations ne s'affichent pas (bandeau). */
  const avecResa = reservationsUtilisables(relances, resa);
  const resaSansFiches = resa !== undefined && !avecResa;
  /** Mon identifiant de connexion (le JETON en réel, l'identité jouée en démo). */
  const moiLogin = reel ? (serveur?.moi.login ?? user.username) : identiteDemo;
  /** Admin ou responsable facturation et recouvrement : elle attribue les mamans, n'en réserve pas. */
  const responsable = estResponsable(user.role);

  /**
   * L'INTERVENTION ORTHOP AUTOMATIQUE (2026-12-14, `itvEquipe.ts`). Tout vient de `etat` ; en démo
   * (données de ce navigateur) et avec un serveur d'avant, rien ne change.
   */
  const itvActive = reel && serveur?.itv_active === true;
  const itvAllumee = reel && serveur?.itv_allumee === true;
  const itvs = reel ? serveur?.itvs : undefined;
  /** Le départ de la création automatique pour mon compte : une note d'avant n'est jamais reprise. */
  const itvDepuis = reel ? serveur?.itv_depuis : undefined;
  // L'heure qui sert à dire « pas encore créée » après 5 minutes : relevée toutes les 30 s (jamais
  // lue pendant le rendu).
  const [horlogeItv, setHorlogeItv] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setHorlogeItv(Date.now()), 30_000); return () => window.clearInterval(id); }, []);
  const itvDe = (t: TacheEquipe): AffichageItv | null => {
    const e = etats[t.cle];
    if (!reel || !e?.resultat) return null;
    return affichageItv({ itvActive, itv: itvDeLaTache(t.ids, itvs, e.faitLe), faitLe: e.faitLe, depuis: itvDepuis,
                          aMoi: e.faitPar === identite, maintenant: horlogeItv });
  };
  // Tant qu'une de mes interventions est « en cours de création », on relit toutes les 10 s (au lieu
  // de 20) : l'agent voit le numéro arriver. S'arrête dès qu'il n'y en a plus. ⚠️ 5 s le 15/12 au
  // matin : avec les relectures qui s'empilaient, c'était trop pour n8n à la pointe de 12h30.
  const itvAttendue = itvActive && file.taches.some(t => etats[t.cle]?.faitPar === identite && itvDe(t)?.ton === 'attente');
  useEffect(() => {
    if (!itvAttendue) return;
    const id = window.setInterval(() => { void charger(); }, CADENCE_ITV_ATTENDUE_MS);
    return () => window.clearInterval(id);
  }, [itvAttendue, charger]);
  const comptesEquipe = useMemo(() => (reel ? serveur?.equipe_comptes ?? [] : equipeDemo.map(n => ({ login: n, par: n }))), [reel, serveur, equipeDemo]);
  const dansLEquipeResa = comptesEquipe.some(c => c.login === moiLogin);
  const filtreActif: FiltreResa = filtre ?? (dansLEquipeResa ? 'miennes_et_libres' : 'toutes');
  const parDe = (login: string) => comptesEquipe.find(c => c.login === login)?.par ?? login;
  const filtreListe = avecResa ? (x: TacheEquipe) => dansLeFiltre(x, filtreActif, moiLogin, resa) : filtreMoi;
  /** « Patiente suivante » sert ce que montre le filtre : par défaut, mes mamans et les non réservées. */
  const filtrePioche = filtreListe;
  const fiches = useMemo(() => (avecResa ? fichesReservables(relances, auj, demo) : []), [avecResa, relances, auj, demo]);
  const texteResa = (x: TacheEquipe) => { const r = reservationDe(x, resa); return r ? (r.login === moiLogin ? 'à vous' : 'à ' + r.par) : 'non réservée'; };
  const compteurDe = (r: Relance, ids: number[]) => compteurRelances(r, ids, auj, demo, reel ? serveur?.comptes : undefined);

  /** Une écriture LOCALE : la démo, et en réel les seules bascules J+30. Jamais au serveur. */
  const majDemo = (f: (d: Demo) => Demo) => setLocal(prev => { const d = f(prev); ecrireDemo(d); return d; });
  const majTache = (cle: string, f: (e: EtatTache) => EtatTache | null) => majDemo(d => {
    const taches = { ...d.taches };
    const n = f(taches[cle] ?? {});
    if (n) taches[cle] = n; else delete taches[cle];
    return { ...d, taches };
  });
  const appliquerLigne = (l: LigneEquipe) => setServeur(s => (s ? avecLigne(s, l) : s));
  /**
   * En démo, les appels de l'équipe ne sont nulle part en base : on les tire de ce navigateur pour
   * que la fiche les raconte comme en réel. En réel : `undefined`, le serveur les donne.
   */
  const equipeDemoDe = (ids: number[]): LigneEquipe[] | undefined => {
    if (reel) return undefined;
    const voulus = new Set(ids.map(String));
    return Object.entries(local.taches).flatMap(([cle, e], i) => {
      const [id, jour] = cle.split('|');
      if (!voulus.has(id)) return [];
      return [{
        id: -(i + 1), relance_id: Number(id), jour, jour_parcours: null,
        pris_par: e.prisPar ?? null, pris_par_login: null, pris_le: e.prisLe ?? null, appele_le: e.appeleLe ?? null,
        resultat: e.resultat ?? null, date_resultat: e.dateResultat ?? null, commentaire: e.commentaire ?? null,
        fait_par: e.faitPar ?? null, fait_par_login: null, fait_le: e.faitLe ?? null, leve_le: null, leve_par: null, leve_motif: null,
      }];
    });
  };

  /** Rendre la patiente à la file (« Passer », « Pause », ouvrir une autre). */
  const liberer = (t: TacheEquipe) => {
    if (!reel) { majTache(t.cle, e => (e.resultat ? e : (e.prisPar === identite ? null : e))); return; }
    setServeur(s => (s ? {
      ...s,
      lignes: s.lignes.map(l => (l.relance_id === t.r.id && l.jour === s.jour && !l.resultat && l.pris_par_login === s.moi.login
        ? { ...l, pris_par: null, pris_par_login: null, pris_le: null } : l)),
    } : s));
    void libererDossier(user.token, t.r.id);
  };
  /**
   * Réserver une patiente. En réel c'est le SERVEUR qui tranche : s'il répond qu'une collègue
   * vient de la prendre, on reçoit sa ligne (qui, depuis quand) et l'écran s'en souvient.
   */
  const reserver = async (t: TacheEquipe): Promise<{ ok: true } | { ok: false; erreur: string; ligne?: LigneEquipe | null }> => {
    if (!reel) { majTache(t.cle, e => ({ ...e, prisPar: identite, prisLe: new Date().toISOString(), jourParcours: e.jourParcours ?? jourDeLEtape(t) })); return { ok: true }; }
    const r = await prendreDossier(user.token, t.r.id, jourDeLEtape(t));
    if (r.ok) { appliquerLigne(r.data.ligne); return { ok: true }; }
    if (r.ligne) appliquerLigne(r.ligne);
    return { ok: false, erreur: r.erreur, ligne: r.ligne };
  };

  // La patiente en cours appartient à l'onglet affiché : un dossier ancien ne s'affiche pas dans
  // « Appels », ni une patiente du jour dans « Dossiers anciens ».
  const enCoursPourMoi = fileVue.find(t => {
    const e = etats[t.cle];
    return e && !e.resultat && e.prisPar === identite && reservationActive(e);
  });
  const choisi = courantCle ? parCle.get(courantCle) : undefined;
  const courant = (choisi && (choisi.groupe === 'anciens') === enAnciens ? choisi : null) || enCoursPourMoi || null;

  const prendreLaSuivante = async (etatsVus: Record<string, EtatTache>, sauf?: string) => {
    let groupe = !enAnciens && onglet !== null && onglet !== 'tous' ? onglet : undefined;
    let vus = etatsVus;
    // Plusieurs essais : une collègue peut avoir pris la même patiente une seconde avant.
    for (let essai = 0; essai < 8; essai++) {
      let t = prochaine(fileVue, vus, identite, sauf, groupe, filtrePioche);
      if (!t && groupe !== undefined) {
        const fini = groupe;
        t = prochaine(fileVue, vus, identite, sauf, undefined, filtrePioche);
        setInfo(t ? `${libelleGroupe(fini)} est terminé : on passe à ${libelleGroupe(t.groupe)}.` : `${libelleGroupe(fini)} est terminé.`);
        setOnglet(null);
        groupe = undefined;
      }
      if (!t) {
        setCourantCle(null);
        return;
      }
      const r = await reserver(t);
      if (r.ok) { setCourantCle(t.cle); return; }
      if (!r.ligne) { setInfo('Impossible de réserver la patiente suivante : ' + r.erreur + '.'); setCourantCle(null); return; }
      vus = { ...vus, [t.cle]: ligneVersTache(r.ligne) };
    }
    setCourantCle(null);
    setInfo('Vos collègues viennent de prendre les patientes suivantes : cliquez à nouveau sur « Patiente suivante ».');
  };
  const suivante = (sauf?: string) => { setInfo(''); setErreurCarte(''); void prendreLaSuivante(etats, sauf); };

  /**
   * Noter un résultat. En plus de la ligne du jour : un RDV ou une promesse SUSPEND les relances
   * de la patiente jusqu'à la date ; un refus ou un numéro invalide la met en LISTE ROUGE ; un
   * rappel noté clôt le rappel contextualisé. En réel, c'est le serveur qui fait tout cela et
   * l'écran le relit ; s'il refuse, RIEN ne bouge et la raison s'affiche dans la carte.
   */
  const noter = async (t: TacheEquipe, code: CodeResultat, date: string | undefined, commentaire: string, options: OptionsNote = { orthop: false, mailAuto: false }) => {
    const corrigeait = Boolean(etats[t.cle]?.resultat);
    // DÉMO : le mail qui part avec la note — un seul par patiente et par jour. (En réel, l'envoi
    // n'est pas activé : les textes attendent leur validation.)
    const modele = !reel && options.mailAuto && t.r.email && !etats[t.cle]?.mail ? modeleDuResultat(code, compteurDe(t.r, t.ids).palier.code) : null;
    const mailParti = modele ? { modele, objet: libelleModele(modele), le: new Date().toISOString(), auto: true } : null;
    setErreurCarte('');
    if (reel) {
      setOccupe(true);
      const r = await noterResultat(user.token, { relance_id: t.r.id, ids: t.ids, jour_parcours: jourDeLEtape(t), resultat: code, date_resultat: date, commentaire,
                                                  ...(options.orthop ? { orthop: true } : {}), ...(options.sansAppel ? { sans_appel: true } : {}) });
      setOccupe(false);
      if (!r.ok) { if (r.ligne) appliquerLigne(r.ligne); setErreurCarte('Non enregistré : ' + r.erreur + '.'); return; }
      appliquerLigne(r.data.ligne);
      // « Refus » / « Invalide / bloqué » : elle sort du parcours (ou y revient si l'on corrige).
      if (r.data.sorties?.length) onSorties?.(r.data.sorties);
      void charger();   // les suspensions closes et les lignes des autres dossiers de la patiente
    } else {
      const maintenant = new Date().toISOString();
      majDemo(d => {
        const taches = { ...d.taches, [t.cle]: { ...d.taches[t.cle], prisPar: d.taches[t.cle]?.prisPar ?? identite, prisLe: d.taches[t.cle]?.prisLe ?? maintenant,
                                                 resultat: code, dateResultat: date, commentaire, faitPar: identite, faitLe: maintenant,
                                                 jourParcours: d.taches[t.cle]?.jourParcours ?? jourDeLEtape(t),
                                                 orthop: options.orthop || d.taches[t.cle]?.orthop || undefined,
                                                 sansAppel: options.sansAppel || undefined,
                                                 mail: d.taches[t.cle]?.mail ?? mailParti ?? undefined } };
        const suspensions = { ...d.suspensions };
        const listeRouge = { ...d.listeRouge };
        if (t.suspension && suspensions[t.patiente]) suspensions[t.patiente] = { ...suspensions[t.patiente], rappelFait: true, rappelLe: auj };
        // RDV, promesse de paiement, ou envoi promis avec date butoir (2026-12-08).
        if ((code === 'rdv' || code === 'promesse' || code === 'jointe_envoie') && date) {
          // Un nouveau RDV noté pendant un rappel garde la trace du rappel d'aujourd'hui : la
          // patiente reste dans les « Rappels » de la journée, notée.
          suspensions[t.patiente] = { type: code === 'jointe_envoie' ? 'envoi' : code, date, par: identite, le: maintenant, commentaire: commentaire || undefined,
                                      rappelLe: t.suspension ? auj : undefined, rappelDe: t.suspension?.type };
        }
        // Comme le serveur : « Refus » → liste rouge, « Invalide / bloqué » → sa rubrique ; corriger
        // le jour même un de ces résultats la retire de la rubrique.
        const avant = d.taches[t.cle]?.resultat;
        if (code === 'refus' || code === 'numero_invalide') {
          listeRouge[t.patiente] = { rubrique: code === 'refus' ? 'liste_rouge' : 'invalide', motif: code, par: identite, le: maintenant,
                                     commentaire: commentaire || undefined, texte: resultatParCode(code)?.libelle + (commentaire ? ' — ' + commentaire : '') };
        } else if ((avant === 'refus' || avant === 'numero_invalide') && listeRouge[t.patiente]?.motif === avant) {
          delete listeRouge[t.patiente];
        }
        // Comme le serveur (2026-12-10) : noter un appel sur une maman LIBRE de J+4 à J+29 la réserve.
        const reservations = { ...(d.reservations ?? {}) };
        const b = cleFiche(t.r);
        if (b && !reservations[b] && dansLEquipeResa && t.r.date_echeance && t.jourParcours >= 4 && t.jourParcours <= 29) {
          reservations[b] = { par: identite, login: moiLogin, le: maintenant, origine: 'appel', echeance_ref: t.r.date_echeance };
        }
        return { ...d, taches, suspensions, listeRouge, reservations };
      });
    }
    setDernier({ cle: t.cle, nom: nomDe(t.r), libelle: (resultatParCode(code)?.libelle ?? code)
      + (date && code === 'jointe_envoie' ? `, date butoir le ${formatDate(date)}` : '')
      + (options.orthop && !itvActive ? ' · noté dans ORTHOP' : '')
      + (options.sansAppel ? ' · sans appel' : '')
      + (mailParti ? ` · mail « ${mailParti.objet} » envoyé (démonstration : rien n’est parti)` : '') });
    setInfo('');
    if (corrigeait) { setCourantCle(null); return; }
    await prendreLaSuivante({ ...etats, [t.cle]: { resultat: code } }, t.cle);
  };
  /**
   * Cocher / décocher « Noté aussi dans ORTHOP » APRÈS la note : enregistré en réel (toutes les
   * lignes du jour de ses dossiers), dans ce navigateur en démo. Un refus s'affiche dans la carte.
   */
  const cocherOrthop = (t: TacheEquipe, fait: boolean) => {
    if (!reel) { majTache(t.cle, e => ({ ...e, orthop: fait || undefined })); return; }
    setErreurCarte('');
    void marquerOrthop(user.token, t.r.id, t.ids, fait).then(r => {
      if (!r.ok) { setErreurCarte('ORTHOP non enregistré : ' + r.erreur + '.'); return; }
      void charger();
    });
  };
  const carteRef = useRef<HTMLDivElement>(null);
  const ouvrir = async (t: TacheEquipe) => {
    const e = etats[t.cle];
    if (!e?.resultat && reservationActive(e) && e?.prisPar !== identite) { setInfo(`${nomDe(t.r)} est en appel avec ${e?.prisPar}.`); return; }
    setInfo(''); setErreurCarte('');
    if (courant && courant.cle !== t.cle) liberer(courant);
    if (!e?.resultat) {
      const r = await reserver(t);
      if (!r.ok) { setInfo(`${nomDe(t.r)} : ${r.erreur}.`); return; }
    }
    setCourantCle(t.cle);
    // La page défile dans <main>, pas dans la fenêtre : `window.scrollTo` ne faisait rien. On ne
    // remonte que si la carte est hors de vue (une colonne, file défilée) ; en deux colonnes elle
    // est collée en haut et reste visible.
    const el = carteRef.current;
    if (el) {
      const haut = el.getBoundingClientRect().top;
      if (haut < 0 || haut > window.innerHeight - 200) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const noterAppel = (t: TacheEquipe) => {
    if (!reel) { majTache(t.cle, e => ({ ...e, appeleLe: new Date().toISOString(), jourParcours: e.jourParcours ?? jourDeLEtape(t) })); return; }
    // Le lien `tel:` part tout seul vers 3CX : on n'en note que l'heure, sans rien bloquer.
    void noterAppelLance(user.token, t.r.id, jourDeLEtape(t)).then(r => { if (r.ok) appliquerLigne(r.data.ligne); });
  };
  /**
   * Lever une suspension, ou retirer de la liste rouge / des « Invalide / bloqué » — ce qui la
   * REMET dans le parcours : les relances automatiques reprennent. Tous les dossiers de la patiente.
   */
  const lever = async (cleP: string, quoi: 'suspension' | Rubrique) => {
    if (quoi !== 'suspension') {
      const r0 = parPatiente.get(cleP)?.[0];
      if (!window.confirm(`Remettre ${r0 ? nomDe(r0) : 'cette patiente'} dans le parcours ?\n\nLes relances automatiques reprendront (appels de l’IA, SMS, mails) et elle reviendra dans la file de l’équipe.`)) return;
    }
    if (!reel) {
      majDemo(d => {
        if (quoi === 'suspension') { const suspensions = { ...d.suspensions }; delete suspensions[cleP]; return { ...d, suspensions }; }
        const listeRouge = { ...d.listeRouge }; delete listeRouge[cleP]; return { ...d, listeRouge };
      });
      return;
    }
    const ids = (parPatiente.get(cleP) ?? []).map(r => r.id).slice(0, 30);
    if (ids.length === 0) return;
    const r = await leverEffet(user.token, ids, quoi);
    if (!r.ok) { window.alert('Non enregistré : ' + r.erreur); return; }
    if (r.data.sorties?.length) onSorties?.(r.data.sorties);
    await charger();
  };

  /**
   * Mettre en liste rouge (ou en « Invalide / bloqué ») hors d'un résultat d'appel : un motif, et
   * elle SORT du parcours — tous ses dossiers. Rend la raison d'un refus, ou `null`.
   */
  const mettreEnRouge = async (cleP: string, rubrique: Rubrique, motif: string): Promise<string | null> => {
    const ids = (parPatiente.get(cleP) ?? []).map(r => r.id).slice(0, 30);
    if (ids.length === 0) return 'dossier introuvable';
    if (!reel) {
      majDemo(d => ({ ...d, listeRouge: { ...d.listeRouge, [cleP]: { rubrique, motif: 'manuel', par: identite, le: new Date().toISOString(), texte: motif } } }));
      return null;
    }
    const r = await mettreEnListeRouge(user.token, ids, rubrique, motif);
    if (r.ok) { onSorties?.(r.data.sorties); return null; }
    return r.erreur;
  };
  const reinitialiser = () => {
    if (!window.confirm('Effacer toute la démonstration : réservations, résultats, suspensions, liste rouge, bascules ?')) return;
    setLocal({ ...DEMO_VIDE }); ecrireDemo({ ...DEMO_VIDE }); setCourantCle(null); setDernier(null); setInfo('');
  };

  // ── Réserver, attribuer (2026-12-10 ; pas de « rendre » : seule la responsable réattribue). En réel, le SERVEUR tranche ; en démo, ce navigateur. ──
  const texteReservation = (d: ResultatReservation): string => {
    const parts = [`${d.reservees.length} ${pluriel(d.reservees.length, 'maman réservée', 'mamans réservées')}`];
    const parPar = new Map<string, number>();
    for (const x of d.deja) parPar.set(x.par, (parPar.get(x.par) ?? 0) + 1);
    for (const [par, n] of parPar) parts.push(`${n} déjà ${pluriel(n, 'réservée', 'réservées')} par ${par}, non ${pluriel(n, 'ajoutée', 'ajoutées')}`);
    if (d.hors_file.length) parts.push(`${d.hors_file.length} plus dans la file (ordonnance reçue, sortie ou hors J+4 → J+29)`);
    return parts.join(' · ') + '.';
  };
  const reserverMamans = async (benefs: string[]): Promise<IssueReservation> => {
    if (reel) {
      const r = await reserverFiches(user.token, benefs);
      if (!r.ok) return { ok: false, erreur: r.erreur };
      void charger();
      return { ok: true, texte: texteReservation(r.data) };
    }
    const parFiche = new Map(fiches.map(x => [x.benef, x]));
    const res: Record<string, Reservation> = { ...(local.reservations ?? {}) };
    const d: ResultatReservation = { reservees: [], deja: [], hors_file: [] };
    const le = new Date().toISOString();
    for (const b of benefs) {
      const fi = parFiche.get(b);
      if (!fi) { d.hors_file.push(b); continue; }
      const x = res[b];
      if (x && x.login !== moiLogin) { d.deja.push({ benef: b, par: x.par }); continue; }
      res[b] = { par: identite, login: moiLogin, le, origine: 'choix', echeance_ref: fi.r.date_echeance ?? auj };
      d.reservees.push(b);
    }
    majDemo(x => ({ ...x, reservations: res }));
    return { ok: true, texte: texteReservation(d) };
  };
  const reattribuerMamans = async (benefs: string[], a: string | null): Promise<IssueReservation> => {
    const texte = (n: number) => a ? `${n} ${pluriel(n, 'maman attribuée', 'mamans attribuées')} à ${parDe(a)}.` : `${n} ${pluriel(n, 'maman rendue', 'mamans rendues')} libres.`;
    if (reel) {
      const r = await reattribuerFiches(user.token, { benefs, a });
      if (!r.ok) return { ok: false, erreur: r.erreur };
      void charger();
      return { ok: true, texte: texte(r.data.modifiees) };
    }
    const parFiche = new Map(fiches.map(x => [x.benef, x]));
    const res = { ...(local.reservations ?? {}) };
    const le = new Date().toISOString();
    let n = 0;
    for (const b of benefs) {
      const fi = parFiche.get(b);
      if (a === null) { if (res[b]) { delete res[b]; n++; } continue; }
      if (!fi) continue;
      res[b] = { par: parDe(a), login: a, le, origine: 'admin', echeance_ref: fi.r.date_echeance ?? auj };
      n++;
    }
    majDemo(x => ({ ...x, reservations: res }));
    return { ok: true, texte: texte(n) };
  };

  // Les compteurs : ceux de la FILE DU JOUR en tête d'écran, ceux des anciens dans leur onglet.
  const compter = (ts: TacheEquipe[]) => {
    const total = ts.length;
    const faits = ts.filter(t => etats[t.cle]?.resultat).length;
    return {
      total, faits, restant: total - faits,
      enAppel: ts.filter(t => reservationActive(etats[t.cle])).length,
      mesFaits: ts.filter(t => etats[t.cle]?.faitPar === identite).length,
      jointes: ts.filter(t => resultatParCode(etats[t.cle]?.resultat)?.jointe).length,
    };
  };
  const jour = compter(fileJour);
  const anc = compter(anciens);
  // (2026-12-08) Mes appels du jour pas encore reportés dans ORTHOP — UN par patiente, même à
  // plusieurs dossiers —, et la répartition de la file par conseillère attitrée.
  // Intervention automatique : il ne reste à reporter que celles que le serveur a abandonnées.
  const aReporterOrthop = fileJour.concat(anciens).filter(t => {
    const e = etats[t.cle];
    return e?.resultat && e.faitPar === identite && aReporterALaMain({ orthop: Boolean(e.orthop), itv: itvDe(t) });
  }).length;
  const repartitionResa = avecResa ? repartitionReservations(fileJour, resa, etats) : null;
  const repartition = attribution && !avecResa ? equipe.map(nom => {
    const siennes = fileJour.filter(t => refeDe(t) === nom);
    const faites = siennes.filter(t => etats[t.cle]?.resultat).length;
    return { nom, total: siennes.length, faites };
  }) : [];
  /** Pas encore appelées par l'équipe : elles iront à celle qui note le premier appel. */
  const aPrendreJour = attribution ? fileJour.filter(t => refeDe(t) === '').length : 0;
  const { total, faits, enAppel, mesFaits, restant } = jour;
  const pct = total ? Math.round(faits / total * 100) : 0;
  /** Les compteurs de l'onglet affiché : la zone d'appel parle de SA file. */
  const vueStats = enAnciens ? anc : jour;

  // Les autres vues
  const suspensionsActives = Object.entries(demo.suspensions).filter(([, s]) => suspendue(s, auj));
  const bascules = useMemo(() => aBasculer(relances, auj, demo), [relances, auj, demo]);
  const basculesAFaire = bascules.filter(b => !b.faite).length;
  const suggestions = useMemo(() => suggestionsListeRouge(relances, auj, demo), [relances, auj, demo]);

  // La file, filtrée par la recherche et « mes dossiers »
  const q = sansAccents(recherche.trim());
  const chiffres = recherche.replace(/\D/g, '');
  const filtrer = (ts: TacheEquipe[]) => ts.filter(t =>
    (!filtreListe || filtreListe(t))
    && (!q || (chiffres.length >= 4 && String(t.r.telephone).replace(/\D/g, '').includes(chiffres.replace(/^0/, ''))) || sansAccents(nomDe(t.r)).includes(q)));
  const filtrees = filtrer(fileJour);
  const anciensFiltres = filtrer(anciens);
  const groupes = groupesDeLaFile(filtrees);
  const statsGroupe = (lignes: TacheEquipe[]) => {
    const f = lignes.filter(t => etats[t.cle]?.resultat).length;
    const a = lignes.filter(t => reservationActive(etats[t.cle])).length;
    return { total: lignes.length, faites: f, enAppel: a, reste: lignes.length - f - a };
  };
  const premierGroupeRestant = groupes.find(g => statsGroupe(g.lignes).reste > 0)?.groupe;
  const ongletAffiche: Groupe | 'tous' = onglet ?? courant?.groupe ?? premierGroupeRestant ?? 'tous';
  const lignesListe = q || ongletAffiche === 'tous' ? filtrees : (groupes.find(g => g.groupe === ongletAffiche)?.lignes ?? []);
  const avecColonneJour = Boolean(q) || ongletAffiche === 'tous' || estRappel(ongletAffiche);

  const etatLigne = (t: TacheEquipe) => {
    const e = etats[t.cle];
    const res = resultatParCode(e?.resultat);
    if (res) {
      // « Messagerie » / « Pas de réponse » : l'heure du relais IA, sous la puce (2026-12-07).
      const avecRelais = RELAIS_RESULTATS.includes(res.code) ? relaisApresNote(res.code, e?.faitLe, t.r.dernier_appel) : null;
      return (
        <>
          <Chip texte={`${res.libelle} · ${e?.faitPar === identite ? 'vous' : e?.faitPar}`} ton={res.ton} titre={`${res.libelle} — noté à ${heure(e?.faitLe)}${e?.commentaire ? ' : « ' + e.commentaire + ' »' : ''}`} />
          {/* Le report dans ORTHOP (2026-12-08), et en démo le mail parti avec la note. */}
          <span style={{ display: 'flex', gap: 8, marginTop: 3, fontSize: 11.5, whiteSpace: 'nowrap' }}>
            {!reel && e?.mail && <span title={`Mail « ${e.mail.objet} » envoyé à ${heure(e.mail.le)}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--st-ok-fg)' }}><Mail size={11} /> mail</span>}
            {(() => {
              // Intervention automatique (2026-12-14) : son état remplace « ORTHOP ✓ / à reporter ».
              const a = itvDe(t);
              if (a) {
                return a.aLaMain && e?.orthop
                  ? <span style={{ color: 'var(--st-ok-fg)' }}>ORTHOP ✓ (à la main)</span>
                  : <span title={a.texte} style={{ color: a.ton === 'ok' ? 'var(--st-ok-fg)' : a.ton === 'alerte' ? 'var(--st-attente-fg)' : 'var(--muted)', fontWeight: a.ton === 'alerte' ? 600 : undefined }}>{a.court}</span>;
              }
              // Active pour moi, mais rien à dire de cette note (celle d'une collègue, sans intervention connue).
              if (itvActive && e?.faitPar !== identite) return null;
              return e?.orthop
                ? <span style={{ color: 'var(--st-ok-fg)' }}>ORTHOP ✓</span>
                : <span title="Pas encore reporté dans ORTHOP : ouvrez la fiche pour cocher" style={{ color: 'var(--st-attente-fg)', fontWeight: 600 }}>ORTHOP à reporter</span>;
            })()}
          </span>
          {avecRelais && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3, fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                           color: avecRelais.etat === 'aucun' ? 'var(--muted)' : 'var(--st-encours-fg)' }} title={texteRelais(avecRelais)}>
              <Bot size={12} style={{ flexShrink: 0 }} /> {texteRelais(avecRelais)}
            </span>
          )}
        </>
      );
    }
    if (reservationActive(e)) return <Chip texte={'En appel · ' + (e?.prisPar === identite ? 'vous' : e?.prisPar)} ton="encours" />;
    return <Chip texte="À appeler" ton="neutre" />;
  };

  /** Une ligne de file : la même dans « Appels » et dans « Dossiers anciens ». */
  const ligneFile = (t: TacheEquipe, avecJour: boolean) => {
    // Le dernier appel de l'équipe d'un AUTRE jour (celui du jour se lit dans la colonne d'état).
    const d = dernierAppelEquipe(t.ids, demo.derniers);
    const avant = d && d.jour < auj ? d : null;
    return (
    <button key={t.cle} onClick={() => { void ouvrir(t); }}
      style={{ display: 'grid', gridTemplateColumns: avecJour ? 'minmax(0,1.4fr) 54px minmax(0,1.5fr) minmax(0,1.4fr)' : 'minmax(0,1.4fr) minmax(0,1.6fr) minmax(0,1.4fr)',
               gap: 12, alignItems: 'center', width: '100%', padding: '8px 16px', border: 'none', borderBottom: '1px solid var(--blue-faint)', textAlign: 'left',
               cursor: 'pointer', background: courant?.cle === t.cle ? 'var(--blue-faint)' : 'white', fontFamily: 'inherit' }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nomDe(t.r)}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
          {telLisible(t.r.telephone)}{avecResa ? <> · {texteResa(t)}</> : refeDe(t) ? <> · réf. {refeDe(t) === identite ? 'vous' : refeDe(t)}</> : attribution ? <> · à prendre</> : null}
          {(t.retard ?? 0) > 0 && (
            <strong style={{ color: 'var(--st-attente-fg)', fontWeight: 700, whiteSpace: 'nowrap' }}
              title={`Son appel de J+${jourDeLEtape(t)} n’a pas encore été fait (week-end, jour férié ou journée pas terminée) : elle reste dans ce groupe jusqu’à l’appel.`}>
              {' '}· en retard de {t.retard} {t.retard === 1 ? 'jour' : 'jours'}
            </strong>
          )}
        </span>
        {avant && (
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={'Dernier appel de l’équipe : ' + texteDernierAppel(avant, identite) + (avant.commentaire ? ' — « ' + avant.commentaire + ' »' : '')}>
            <Headset size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> {texteDernierAppel(avant, identite)}
          </span>
        )}
      </span>
      {avecJour && <span style={{ fontFamily: 'Lexend,sans-serif', fontWeight: 700, fontSize: 12.5, color: 'var(--text-2)' }}>J+{t.jourParcours}</span>}
      <span style={{ fontSize: 12.5, color: estRappel(t.groupe) ? 'var(--st-attente-fg)' : t.iaLaEue ? 'var(--st-ok-fg)' : 'var(--st-attente-fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {t.suspension
          ? `${LIBELLE_SUSPENSION[t.suspension.type]} ${t.suspension.type === 'envoi' ? 'pour le' : 'le'} ${formatDate(t.suspension.date).slice(0, 5)}`
          : <>{t.iaLaEue ? 'L’IA lui a parlé' : 'L’IA ne l’a pas eue'}<span style={{ color: 'var(--muted)' }}>{t.relanceIA ? ` · ${t.relanceIA.libelle}, ${t.appel.court.toLowerCase()}` : ''}</span></>}
      </span>
      <span style={{ minWidth: 0 }}>{etatLigne(t)}</span>
    </button>
    );
  };

  /** « Pas dans la file » : ce que les exclusions ont écarté, pour que les comptes s'expliquent. */
  const notePasDansLaFile = (x: Ecartees) => {
    const parts = [
      x.recues && `${x.recues} ordonnance${x.recues > 1 ? 's' : ''} reçue${x.recues > 1 ? 's' : ''}`,
      x.couvertes && `${x.couvertes} couverte${x.couvertes > 1 ? 's' : ''} par une ordonnance en cours`,
      x.suspendues && `${x.suspendues} suspendue${x.suspendues > 1 ? 's' : ''} (RDV, promesse ou envoi promis)`,
      x.listeRouge && `${x.listeRouge} en liste rouge`,
      x.invalides && `${x.invalides} « Invalide / bloqué »`,
      x.sorties && `${x.sorties} sortie${x.sorties > 1 ? 's' : ''} du parcours`,
      x.declarations && `${x.declarations} qui disent avoir envoyé (à vérifier dans le Contrôle)`,
      x.sansNumero && `${x.sansNumero} sans numéro`,
    ].filter(Boolean);
    return parts.length > 0 ? <p style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 0' }}>Pas dans la file : {parts.join(' · ')}.</p> : null;
  };

  /** La zone d'appel de l'onglet affiché : la patiente en cours, ou le bouton qui va chercher la suivante. */
  const aAppeler = vueStats.restant - vueStats.enAppel;
  const dernierIci = dernier && (parCle.get(dernier.cle)?.groupe === 'anciens') === enAnciens ? dernier : null;
  const zoneAppel = (
    <>
      {dernierIci && (
        <p style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 10px', fontSize: 13, color: 'var(--st-ok-fg)' }}>
          <CheckCircle2 size={15} /> Enregistré : {dernierIci.nom} — {dernierIci.libelle}.
          {(() => {
            // Intervention automatique : où en est celle de cette note.
            const tDernier = parCle.get(dernierIci.cle);
            const a = tDernier ? itvDe(tDernier) : null;
            return a ? <span role="status" style={{ fontWeight: 600, color: a.ton === 'ok' ? 'var(--st-ok-fg)' : a.ton === 'alerte' ? 'var(--st-attente-fg)' : 'var(--muted)' }}>{a.texte}{a.ton === 'ok' ? '.' : ''}</span> : null;
          })()}
          {parCle.get(dernierIci.cle) && <button onClick={() => setCourantCle(dernierIci.cle)} style={{ ...lien, fontSize: 13 }}>Modifier</button>}
        </p>
      )}
      {info && <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--st-attente-fg)' }}>{info}</p>}

      {courant ? (
        <CarteAppel key={courant.cle} t={courant} etat={etats[courant.cle] ?? {}} moi={identite} auj={auj}
          compteur={compteurDe(courant.r, courant.ids)} refe={refeDe(courant)} aPrendre={attribution && !refeDe(courant)} occupe={occupe} erreurServeur={erreurCarte}
          resa={avecResa ? (() => { const x = reservationDe(courant, resa); return x ? { par: x.par, aMoi: x.login === moiLogin } : null; })() : undefined}
          token={user.token} dernierEquipe={dernierAppelEquipe(courant.ids, demo.derniers)} equipeDemo={equipeDemoDe(courant.ids)}
          onListeRouge={async motif => {
            const err = await mettreEnRouge(courant.patiente, 'liste_rouge', motif);
            if (err) return err;
            setDernier({ cle: courant.cle, nom: nomDe(courant.r), libelle: 'mise en liste rouge, sortie du parcours' });
            // Elle quitte la file : on rend la réservation et on passe à la suivante (ou on ferme,
            // si son appel du jour était déjà noté — la conseillère était en train de corriger).
            if (etats[courant.cle]?.resultat) { setCourantCle(null); } else { liberer(courant); suivante(courant.cle); }
            return null;
          }}
          maquette={!reel}
          itvActive={itvActive} itvAllumee={itvAllumee} itv={itvDe(courant)} estAdmin={user.role === 'admin'}
          onOrthop={v => cocherOrthop(courant, v)}
          onMail={(modele, objet) => majTache(courant.cle, e => ({ ...e, mail: { modele, objet, le: new Date().toISOString(), auto: false } }))}
          onAppeler={() => noterAppel(courant)}
          onNoter={(code, date, commentaire, options) => { void noter(courant, code, date, commentaire, options); }}
          onPasser={() => { liberer(courant); suivante(courant.cle); }}
          onPause={() => { liberer(courant); setCourantCle(null); setErreurCarte(''); }}
          onHistorique={() => setParcours({ ids: courant.ids, nom: nomDe(courant.r) })}
          onTranscript={() => setTranscrit(courant.r)} />
      ) : (
        <section style={{ background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', padding: '26px 22px', textAlign: 'center' }}>
          {aAppeler > 0 ? (
            <>
              <p style={{ margin: '0 0 4px', fontFamily: 'Lexend,sans-serif', fontSize: 17, fontWeight: 700 }}>
                {aAppeler} {enAnciens ? pluriel(aAppeler, 'dossier ancien à appeler', 'dossiers anciens à appeler') : pluriel(aAppeler, 'patiente à appeler', 'patientes à appeler')}
              </p>
              <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
                {enAnciens
                  ? <>Du dossier le plus ancien au plus récent. Ils ne sont proposés que dans cet onglet.</>
                  : onglet !== null && onglet !== 'tous'
                    ? <>Dans « {libelleGroupe(onglet)} », celles que l’IA n’a pas eues d’abord.</>
                    : <>Les rappels d’abord, puis jour par jour depuis J+29, la plus proche de la bascule. Choisissez un jour ci-dessous pour vous y consacrer.</>}
              </p>
              <button onClick={() => suivante()} style={boutonPrincipal}>{enAnciens ? 'Dossier suivant' : 'Patiente suivante'} <ArrowRight size={16} /></button>
            </>
          ) : (
            <p style={{ margin: 0, fontFamily: 'Lexend,sans-serif', fontSize: 16, fontWeight: 700, color: 'var(--st-ok-fg)' }}>
              {enAnciens
                ? (vueStats.total === 0 ? `Aucun dossier ancien à appeler aujourd’hui : ils sont appelés ${LIBELLE_JOURS_ANCIENS}.` : 'Tous les dossiers anciens ont été appelés ou sont en cours d’appel.')
                : (vueStats.total === 0 ? 'Aucune patiente à appeler ce jour-là.' : 'Toutes les patientes du jour ont été appelées ou sont en cours d’appel.')}
            </p>
          )}
        </section>
      )}
    </>
  );

  /** L'export pour le service administratif : la liste rouge, avec ce qu'il faut pour la LRE. */
  const entreesDe = (rubrique: Rubrique) => Object.entries(demo.listeRouge).filter(([, e]) => e.rubrique === rubrique);
  const exporterListeRouge = (rubrique: Rubrique) => {
    const entetes = ['Rubrique', 'Prescription ORTHOP', 'Nom', 'Téléphone', 'Fin de location', 'Motif', 'Mis par', 'Le', 'Nombre de relances', 'Montant impayé', 'Matériel restitué'];
    const lignes = entreesDe(rubrique).map(([cleP, e]) => {
      const rs = parPatiente.get(cleP) ?? [];
      const r = rs[0];
      if (!r) return null;
      const c = compteurDe(r, rs.map(x => x.id));
      return [LIBELLE_RUBRIQUE[rubrique], r.orthop_prescription ?? '', nomDe(r), telLisible(r.telephone), formatDate(finLocation(r)),
        texteMotifRouge(e), e.par, formatDateTime(e.le), String(c.n), 'à fournir par ORTHOP', 'à fournir par ORTHOP'];
    }).filter((l): l is string[] => Boolean(l));
    const csv = '﻿' + [entetes, ...lignes].map(l => l.map(v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url;
    a.download = `${rubrique === 'liste_rouge' ? 'liste-rouge' : 'invalide-bloque'}_${auj}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  /**
   * LE TABLEAU D'UNE RUBRIQUE (liste rouge, « Invalide / bloqué ») — réunion du 2026-12-02 :
   * « plus de détails ». Pourquoi elle y est, qui l'y a mise, où elle en était dans le parcours,
   * ce que l'IA, l'équipe et les écrits ont déjà donné. Le nom ouvre l'historique complet.
   */
  const tableRouge = (rubrique: Rubrique) => {
    const entrees = entreesDe(rubrique).sort((a, b) => b[1].le.localeCompare(a[1].le));
    if (entrees.length === 0) {
      return (
        <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>
          {rubrique === 'liste_rouge'
            ? <>Personne en liste rouge. Une patiente y entre quand l’appel se termine par « Refus », par le bouton « Liste rouge » de la fiche, ou depuis les propositions ci-dessous.</>
            : <>Aucun dossier ici. Une patiente y entre quand l’appel se termine par « Invalide / bloqué ».</>}
        </p>
      );
    }
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
          <thead><tr>
            <th style={th}>Patiente</th><th style={th}>Motif</th><th style={th}>Mise par</th><th style={th}>Parcours</th>
            <th style={th}>Relances</th><th style={th}>Dernier appel équipe</th><th style={th}>Dernier appel IA</th><th style={th}>Écrits</th><th style={th} />
          </tr></thead>
          <tbody>
            {entrees.map(([cleP, e]) => {
              const rs = parPatiente.get(cleP) ?? [];
              const r = rs[0];
              const ids = rs.map(x => x.id);
              const c = r ? compteurDe(r, ids) : null;
              const dEq = dernierAppelEquipe(ids, demo.derniers);
              const jPar = r?.date_echeance ? Math.round((Date.parse(auj) - Date.parse(r.date_echeance)) / 86_400_000) + 1 : null;
              return (
                <tr key={cleP}>
                  <td style={td}>
                    {r ? <button onClick={() => setParcours({ ids, nom: nomDe(r) })} style={{ ...lien, fontSize: 13, color: 'var(--text)', fontWeight: 700 }} title="Voir tout l’historique">{nomDe(r)}</button> : '—'}
                    <br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{telLisible(r?.telephone)}{r?.orthop_prescription ? ` · presc. ${r.orthop_prescription}` : ''}</span>
                  </td>
                  <td style={{ ...td, maxWidth: 260 }}>
                    {texteMotifRouge(e)}
                  </td>
                  <td style={td}>{e.par === identite ? 'vous' : e.par}<br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{formatDateTime(e.le)}</span></td>
                  <td style={td}>{jPar !== null ? `J+${jPar}` : '—'}<br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{r ? 'fin loc. ' + formatDate(finLocation(r)) : ''}</span></td>
                  <td style={td}>{c ? <>{c.n}<br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>IA {c.ia} · équipe {c.equipe} · écrits {c.ecrits}</span></> : '—'}</td>
                  <td style={td}>{dEq ? texteDernierAppel(dEq, identite) : <span style={{ color: 'var(--muted)' }}>jamais</span>}</td>
                  <td style={td}>{r?.dernier_appel ? <>{formatDate(jourLocal(r.dernier_appel)).slice(0, 5)}<br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{r.statut ?? ''}</span></> : <span style={{ color: 'var(--muted)' }}>aucun</span>}</td>
                  <td style={{ ...td, fontSize: 12 }}>
                    SMS {r?.sms_statut ? LIB_ECRIT[r.sms_statut] ?? r.sms_statut : '—'}<br />Mail {r?.email_statut ? LIB_ECRIT[r.email_statut] ?? r.email_statut : '—'}
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <button onClick={() => { void lever(cleP, rubrique); }} style={boutonDiscret} title="Les relances automatiques reprennent">
                      <Undo2 size={13} /> Remettre dans le parcours
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const ongletVue = (id: Vue, texte: string, icone: React.ReactNode, n?: number, alerte?: boolean) => {
    const actif = vue === id;
    return (
      <button key={id} onClick={() => setVue(id)} aria-pressed={actif}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 32, borderRadius: 8, cursor: 'pointer',
                 fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: actif ? 800 : 600, border: 'none',
                 background: actif ? 'white' : 'transparent', color: actif ? 'var(--blue-dark)' : 'var(--text-2)',
                 boxShadow: actif ? '0 1px 3px rgba(0,0,0,.1)' : 'none' }}>
        {icone} {texte}
        {n !== undefined && n > 0 && (
          <span style={{ fontSize: 11, fontWeight: 800, padding: '0 6px', borderRadius: 999,
                         background: alerte ? 'var(--st-attente-bg)' : 'var(--blue-faint)', color: alerte ? 'var(--st-attente-fg)' : 'var(--blue-dark)',
                         border: `1px solid ${alerte ? 'var(--st-attente-bd)' : 'var(--border)'}` }}>{n}</span>
        )}
      </button>
    );
  };

  const petitBouton: React.CSSProperties = { border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' };
  const banniere = reel ? (
    /* Réel : ce qui est enregistré, et ce qui ne l'est pas encore */
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', marginBottom: 14,
                  background: 'var(--blue-faint)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: 12.5, color: 'var(--text-2)' }}>
      <CheckCircle2 size={14} style={{ color: 'var(--st-ok-fg)' }} />
      <span><strong style={{ color: 'var(--text)' }}>Enregistré</strong> — vous êtes <strong style={{ color: 'var(--text)' }}>{identite}</strong>. Réservations, appels et résultats sont partagés avec l’équipe.</span>
      <span style={{ flexBasis: '100%', color: 'var(--muted)' }}>
        L’IA du J+7 et du J+14 ne passe plus qu’en relais de vos appels : elle rappelle le jour même une patiente notée « Messagerie » ou « Pas de réponse ». Bascule J+30 et règle de liste rouge restent des maquettes ; l’envoi des mails attend la validation des textes.
      </span>
      {erreurLecture && serveur && (
        <span role="alert" style={{ flexBasis: '100%', color: 'var(--st-echec-fg)' }}>
          Relecture impossible ({erreurLecture}) : l’avancée des collègues peut être en retard. Le serveur continue de trancher chaque réservation.
        </span>
      )}
      <button onClick={() => changerMode('demo')} style={{ ...petitBouton, marginLeft: 'auto', color: 'var(--blue)' }}>
        <FlaskConical size={12} /> Démonstration
      </button>
    </div>
  ) : (
    /* Démo : jouer à plusieurs, simuler un jour */
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '8px 12px', marginBottom: 14,
                  background: 'var(--st-fort-bg)', border: '1px dashed var(--st-fort-bd)', borderRadius: 'var(--r-md)', fontSize: 12.5, color: 'var(--st-fort-fg)' }}>
      <FlaskConical size={14} />
      <strong>Démonstration — rien n’est enregistré.</strong>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Jouer
        <select value={identite} onChange={e => { setIdentiteDemo(e.target.value); setCourantCle(null); setInfo(''); setDernier(null); }}
          style={{ minHeight: 26, padding: '0 6px', borderRadius: 6, border: '1px solid var(--st-fort-bd)', fontFamily: 'inherit', fontSize: 12.5, background: 'white', color: 'var(--text)' }}>
          {equipeDemo.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} title="Pour voir le lendemain d’un RDV, un mardi de dossiers anciens, une bascule J+30">
        Jour simulé
        <input type="date" value={auj} onChange={e => { if (e.target.value) { setAujDemo(e.target.value); setCourantCle(null); setDernier(null); setOnglet(null); setInfo(''); } }}
          style={{ minHeight: 26, padding: '0 6px', borderRadius: 6, border: '1px solid var(--st-fort-bd)', fontFamily: 'inherit', fontSize: 12.5, background: 'white' }} />
      </label>
      <button onClick={reinitialiser} style={{ ...petitBouton, marginLeft: 'auto', color: 'var(--st-fort-fg)' }}>
        <RotateCcw size={12} /> Réinitialiser
      </button>
      <button onClick={() => changerMode('reel')} style={{ ...petitBouton, color: 'var(--blue)' }}>
        <CheckCircle2 size={12} /> Revenir au réel
      </button>
    </div>
  );

  // Réel, première lecture pas encore arrivée (ou en échec) : rien d'autre à montrer. Afficher la
  // file sans l'état du serveur laisserait croire que personne n'a rien fait aujourd'hui.
  // (De même tant que l'état de la synchronisation n'est pas arrivé : sinon la file s'affiche une
  // seconde, puis se ferme.)
  if (reel && (!serveur || !sy.pret)) {
    return (
      <div className="ae-vue">
        {banniere}
        <section style={{ background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', padding: '26px 22px', textAlign: 'center' }}>
          {erreurLecture && !serveur ? (
            <>
              <p role="alert" style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--st-echec-fg)' }}>Impossible de lire les appels de l’équipe : {erreurLecture}.</p>
              <button onClick={() => { void charger(); }} style={boutonPrincipal}>Réessayer</button>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>Chargement des appels de l’équipe…</p>
          )}
        </section>
      </div>
    );
  }

  // Personne n'a encore synchronisé avec ORTHOP : la file reste fermée, la fenêtre de synchronisation
  // la remplace. Les autres onglets du Recouvrement (Relances, Contrôle…) restent ouverts.
  if (reel && sy.fermee) {
    return (
      <div className="ae-vue">
        {banniere}
        <h2 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 20, fontWeight: 800, margin: 0 }}>
          Mes appels <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 15 }}>· {formatDateLongue(auj)}</span>
        </h2>
        <CarteSynchro sy={sy} jour={auj} />
      </div>
    );
  }

  // Toute la largeur de l'écran. Sur un écran large (`.ae-deux`, index.css), la file à gauche et
  // la fiche d'appel à droite, collée en haut : on voit la suite pendant l'appel.
  return (
    <div className="ae-vue">
      {banniere}

      {/* Où en est la journée */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <h2 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 20, fontWeight: 800, margin: 0 }}>
          Mes appels <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 15 }}>· {formatDateLongue(auj)}</span>
        </h2>
        <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
          Vous : <strong>{mesFaits}</strong> {pluriel(mesFaits, 'fait', 'faits')} · Équipe : <strong>{faits}</strong> sur {total}
          {enAppel > 0 && <> · {enAppel} en appel</>} · <strong>{restant}</strong> à appeler
          {aReporterOrthop > 0 && <> · <strong style={{ color: 'var(--st-attente-fg)' }}>{aReporterOrthop} à reporter dans ORTHOP</strong></>}
        </span>
      </div>
      <div style={{ height: 7, background: 'var(--blue-faint)', border: '1px solid var(--border)', borderRadius: 999, overflow: 'hidden', marginBottom: repartition.length || repartitionResa ? 6 : 12 }}
        role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Appels faits par l’équipe">
        <div style={{ width: pct + '%', height: '100%', background: 'var(--st-ok-fg)', transition: 'width .3s' }} />
      </div>
      {/* Chaque conseillère a ses patientes attitrées, jusqu'à la fin du parcours (2026-12-08). */}
      {repartition.length > 0 && (
        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-2)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}
          title="Une patiente devient attitrée à la conseillère qui note le premier appel avec elle (le plus souvent à J+4), et le reste jusqu’à la fin du parcours. Non bloquant : en cas d’absence, les collègues prennent le relais.">
          <span style={{ color: 'var(--muted)' }}>Patientes attitrées :</span>
          {repartition.map(x => (
            <span key={x.nom}><strong style={{ color: 'var(--text)' }}>{x.nom === identite ? 'vous' : x.nom}</strong> {x.faites} / {x.total}</span>
          ))}
          <span><strong style={{ color: 'var(--text)' }}>à prendre</strong> {aPrendreJour}</span>
        </p>
      )}

      {resaSansFiches && (
        <p role="alert" style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--st-attente-fg)' }}>
          Les réservations ne peuvent pas s’afficher : la liste des relances ne porte pas encore la fiche ORTHOP des mamans. Prévenez le responsable.
        </p>
      )}
      {/* Les réservations de la file du jour (2026-12-10) */}
      {repartitionResa && (
        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-2)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}
          title="Chaque agente réserve les mamans qu’elle suit de J+4 à J+29 (« faites » : appel noté aujourd’hui). Non bloquant : en cas d’absence, les collègues peuvent appeler ses mamans (« Appeler » demande alors confirmation).">
          <span style={{ color: 'var(--muted)' }}>Réservées :</span>
          {[...repartitionResa.parLogin].sort((a, b) => Number(b.login === moiLogin) - Number(a.login === moiLogin)).map(x => (
            <span key={x.login}><strong style={{ color: 'var(--text)' }}>{x.login === moiLogin ? 'vous' : x.par}</strong> {x.faites} / {x.total}</span>
          ))}
          <span><strong style={{ color: 'var(--text)' }}>non réservées</strong> {repartitionResa.libres}</span>
        </p>
      )}

      {/* Qui a synchronisé avec ORTHOP, à quelle heure — et la synchronisation « une fois de plus » */}
      {reel && <LigneSynchro sy={sy} />}

      {/* Les vues de l'équipe : les appels d'abord, le reste à côté */}
      <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 2, background: '#f1f5f9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
        {ongletVue('appels', 'Appels', <Phone size={13} />, restant)}
        {ongletVue('anciens', 'Dossiers anciens', <Archive size={13} />, anc.restant)}
        {ongletVue('suspendues', 'Suspendues', <CalendarClock size={13} />, suspensionsActives.length)}
        {ongletVue('bascule', 'Bascule J+30', <ArrowLeftRight size={13} />, basculesAFaire, true)}
        {ongletVue('rouge', 'Liste rouge', <Ban size={13} />, entreesDe('liste_rouge').length)}
        {ongletVue('invalides', 'Invalide / bloqué', <PhoneOff size={13} />, entreesDe('invalide').length)}
        {/* Les tableaux de bord ne sont plus ici : entrée de menu « Activité équipe » (2026-12-03). */}
      </div>

      {reserverOuvert && avecResa && (
        <ReserverMamans fiches={fiches} moi={moiLogin} admin={responsable} equipe={comptesEquipe}
          onReserver={reserverMamans} onReattribuer={reattribuerMamans} onFermer={() => setReserverOuvert(false)} />
      )}

      {vue === 'appels' && (
        <div className="ae-deux">
          <div className="ae-carte" ref={carteRef}>{zoneAppel}</div>

          {/* La file du jour */}
          <div className="ae-file">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '0 0 8px' }}>
            <h3 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 15, fontWeight: 800, margin: 0 }}>La file du jour</h3>
            <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              {LIBELLE_JOURS_EQUIPE} et les rappels
              {anc.restant > 0 && <> · <button onClick={() => setVue('anciens')} style={{ ...lien, fontSize: 12.5 }}>{anc.restant} {pluriel(anc.restant, 'dossier ancien', 'dossiers anciens')} à part</button></>}
            </span>
            {avecResa ? (
              <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select value={typeof filtreActif === 'object' ? 'c:' + filtreActif.collegue : filtreActif} aria-label="Mamans affichées"
                  onChange={e => { const v = e.target.value; setFiltre(v.startsWith('c:') ? { collegue: v.slice(2) } : v as FiltreResa); setInfo(''); }}
                  style={{ minHeight: 34, padding: '0 8px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', fontFamily: 'inherit', fontSize: 12.5, background: 'white', color: 'var(--text)' }}>
                  {dansLEquipeResa && <option value="miennes_et_libres">Mes mamans et les non réservées</option>}
                  {dansLEquipeResa && <option value="miennes">Mes mamans</option>}
                  <option value="libres">Non réservées</option>
                  <option value="toutes">Toutes les mamans</option>
                  {comptesEquipe.filter(c => c.login !== moiLogin).map(c => <option key={c.login} value={'c:' + c.login}>Mamans de {c.par}</option>)}
                </select>
                {(dansLEquipeResa || responsable) && (
                  <button onClick={() => setReserverOuvert(true)} style={boutonDiscret}>
                    <UserCheck size={13} /> {responsable ? 'Attribuer des mamans' : 'Réserver des mamans'} ({fiches.filter(x => !x.reservation).length} non réservées)
                  </button>
                )}
              </span>
            ) : dansLEquipe && attribution && (
              <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={mesDossiers} onChange={e => setMesDossiers(e.target.checked)} /> Mes patientes et celles à prendre
              </label>
            )}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 10px', minHeight: 34, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'white', minWidth: 240 }}>
              <Search size={14} style={{ color: 'var(--muted)' }} />
              <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Retrouver une patiente : nom ou numéro"
                aria-label="Retrouver une patiente" style={{ border: 'none', outline: 'none', flex: 1, fontFamily: 'inherit', fontSize: 13, background: 'transparent' }} />
            </label>
          </div>
          {/* La bande de jours : « Tous », les rappels, J+29 … J+4. Les anciens ont leur onglet. */}
          <div role="tablist" aria-label="Jours de la file" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {(() => {
              const actif = ongletAffiche === 'tous' && !q;
              return (
                <button role="tab" aria-selected={actif} onClick={() => setOnglet('tous')} title="Toute la file, dans l’ordre de priorité"
                  style={{ minWidth: 64, padding: '6px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontFamily: 'Lexend,sans-serif', textAlign: 'center',
                           border: `1.5px solid ${actif ? 'var(--blue)' : 'var(--border)'}`, background: actif ? 'var(--blue)' : 'white', color: actif ? 'white' : 'var(--text)' }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 800 }}>Tous</span>
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 500, opacity: .85 }}>{filtrees.length - filtrees.filter(t => etats[t.cle]?.resultat).length} à appeler</span>
                </button>
              );
            })()}
            {groupes.map(({ groupe, lignes }) => {
              const s = statsGroupe(lignes);
              const actif = ongletAffiche === groupe && !q;
              const fini = s.reste === 0 && s.enAppel === 0;
              const special = estRappel(groupe) ? 'attente' : null;
              // La fin de location de la cohorte PILE sur l'étape : les dossiers en retard (J+4 rattrapé
              // à J+5 ou J+6) ont une fin plus ancienne, on les compte à part.
              const fin = typeof groupe === 'number' ? decalerJours(auj, -groupe) : '';
              const enRetard = lignes.filter(t => (t.retard ?? 0) > 0).length;
              return (
                <button key={String(groupe)} role="tab" aria-selected={actif} onClick={() => { setOnglet(groupe); setInfo(''); }}
                  title={groupe === 'rappel_rdv' ? 'Rappel du jour : le lendemain de son rendez-vous médical'
                    : groupe === 'rappel_envoi' ? 'Rappel du jour : la date butoir de l’envoi promis est passée et l’ordonnance n’est pas arrivée'
                    : groupe === 'rappel_promesse' ? 'Rappel du jour : le lendemain de la date qu’elle avait promise'
                    : `J+${groupe} · fin de location ${fin ? formatJourCourt(fin) : ''} · ${s.total} ${pluriel(s.total, 'patiente', 'patientes')}`
                      + (enRetard ? `, dont ${enRetard} en retard (appel de J+${groupe} pas encore fait)` : '')}
                  style={{
                    position: 'relative', overflow: 'hidden', minWidth: 74, padding: '6px 8px 8px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontFamily: 'Lexend,sans-serif', textAlign: 'center',
                    border: `1.5px solid ${actif ? 'var(--blue)' : fini ? 'var(--st-ok-bd)' : special ? `var(--st-${special}-bd)` : 'var(--border)'}`,
                    background: actif ? 'var(--blue-light)' : fini ? 'var(--st-ok-bg)' : special ? `var(--st-${special}-bg)` : 'white',
                    color: fini ? 'var(--st-ok-fg)' : special ? `var(--st-${special}-fg)` : 'var(--text)',
                  }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 800 }}>{libelleGroupe(groupe)}</span>
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: fini ? 'var(--st-ok-fg)' : 'var(--muted)' }}>
                    {fini ? 'terminé' : s.reste > 0 ? `${s.reste} à appeler` : `${s.enAppel} en appel`}
                  </span>
                  <span aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${s.total ? Math.round(s.faites / s.total * 100) : 0}%`, background: 'var(--st-ok-fg)' }} />
                </button>
              );
            })}
          </div>

          <div style={carte}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontFamily: 'Lexend,sans-serif', fontSize: 13.5, fontWeight: 800 }}>
                {q ? `Recherche dans toute la file · ${lignesListe.length} ${pluriel(lignesListe.length, 'patiente', 'patientes')}`
                  : ongletAffiche === 'tous' ? `Toute la file · ${filtrees.length} ${pluriel(filtrees.length, 'patiente', 'patientes')}, dans l’ordre de priorité`
                  : ongletAffiche === 'rappel_rdv' ? 'Rappel du jour suite RDV médical · le lendemain du rendez-vous'
                  : ongletAffiche === 'rappel_envoi' ? 'Rappel du jour suite envoi promis · la date butoir est passée, l’ordonnance n’est pas arrivée'
                  : ongletAffiche === 'rappel_promesse' ? 'Rappel du jour suite promesse · le lendemain de la date promise'
                  : `J+${ongletAffiche} · fin de location ${formatDateLongue(typeof ongletAffiche === 'number' ? decalerJours(auj, -ongletAffiche) : finLocation(lignesListe[0]?.r ?? ({} as Relance)))}`
                    + (lignesListe.some(t => (t.retard ?? 0) > 0) ? ` · et ${lignesListe.filter(t => (t.retard ?? 0) > 0).length} en retard des jours précédents` : '')}
              </span>
              {!q && ongletAffiche !== 'tous' && (() => {
                const s = statsGroupe(lignesListe);
                return <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.total} {pluriel(s.total, 'patiente', 'patientes')} · {s.faites} {pluriel(s.faites, 'faite', 'faites')}{s.enAppel > 0 && ` · ${s.enAppel} en appel`} · {s.reste} à appeler</span>;
              })()}
            </div>
            {lignesListe.length === 0 && (
              <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>
                {q ? 'Aucune patiente de la file ne correspond.' : 'Personne à appeler ici.'}
              </p>
            )}
            {lignesListe.map(t => ligneFile(t, avecColonneJour))}
          </div>
          {notePasDansLaFile(file.ecartees)}
          {file.regroupes > 0 && (
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>
              {file.regroupes} {pluriel(file.regroupes, 'dossier regroupé', 'dossiers regroupés')} avec celui de la même patiente : elle n’est appelée qu’une fois.
            </p>
          )}
          </div>
        </div>
      )}

      {/* ── Les dossiers anciens : à part de la file du jour ── */}
      {vue === 'anciens' && (
        <>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-2)' }}>
            Dossiers au-delà de J+30, appelés {LIBELLE_JOURS_ANCIENS}. Ils sont <strong>à part</strong> : ils ne comptent pas dans l’avancée de la journée,
            et « Patiente suivante » de l’onglet Appels ne les propose jamais. Prenez-les quand la file du jour est faite.
          </p>
          <div className="ae-deux">
          <div className="ae-carte" ref={carteRef}>{zoneAppel}</div>

          <div className="ae-file">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '0 0 8px' }}>
            <h3 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 15, fontWeight: 800, margin: 0 }}>Les dossiers anciens</h3>
            {anc.total > 0 && (
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {anc.total} {pluriel(anc.total, 'patiente', 'patientes')} · {anc.faits} {pluriel(anc.faits, 'faite', 'faites')}{anc.enAppel > 0 && ` · ${anc.enAppel} en appel`} · {anc.restant} à appeler
              </span>
            )}
            <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 10px', minHeight: 34, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'white', minWidth: 240 }}>
              <Search size={14} style={{ color: 'var(--muted)' }} />
              <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Retrouver une patiente : nom ou numéro"
                aria-label="Retrouver une patiente parmi les dossiers anciens" style={{ border: 'none', outline: 'none', flex: 1, fontFamily: 'inherit', fontSize: 13, background: 'transparent' }} />
            </label>
          </div>
          <div style={carte}>
            <div style={{ padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid var(--border)', fontFamily: 'Lexend,sans-serif', fontSize: 13.5, fontWeight: 800 }}>
              {q ? `Recherche · ${anciensFiltres.length} ${pluriel(anciensFiltres.length, 'patiente', 'patientes')}` : 'Du dossier le plus ancien au plus récent'}
            </div>
            {anciensFiltres.length === 0 && (
              <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>
                {q ? 'Aucun dossier ancien ne correspond.' : `Aucun dossier ancien aujourd’hui : ils sont appelés ${LIBELLE_JOURS_ANCIENS}.`}
              </p>
            )}
            {anciensFiltres.map(t => ligneFile(t, true))}
          </div>
          {notePasDansLaFile(file.ecarteesAnciens)}
          </div>
          </div>
        </>
      )}

      {/* ── Les relances suspendues par un RDV, une promesse ou un envoi promis ── */}
      {vue === 'suspendues' && (
        <div style={carte}>
          <p style={{ margin: 0, padding: '10px 16px', fontSize: 13, color: 'var(--text-2)', background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
            Elle ne revient pas dans la file de l’équipe tant que la date n’est pas passée. Le lendemain, elle revient dans « Rappel RDV médical », « Rappel promesse » ou « Rappel envoi promis », avec le contexte.
            Plafond proposé : {PLAFOND_SUSPENSION_JOURS} jours.
          </p>
          {suspensionsActives.length === 0 ? (
            <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>Aucune relance suspendue. Elles apparaissent ici quand un appel se termine par « RDV médical » ou « Promesse de paiement ».</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Patiente</th><th style={th}>Engagement</th><th style={th}>Rappel prévu</th><th style={th}>Noté par</th><th style={th} /></tr></thead>
              <tbody>
                {suspensionsActives.map(([cleP, s]) => {
                  const r = parPatiente.get(cleP)?.[0];
                  return (
                    <tr key={cleP}>
                      <td style={td}><strong style={{ color: 'var(--text)' }}>{r ? nomDe(r) : '—'}</strong><br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{telLisible(r?.telephone)}</span></td>
                      <td style={td}>{LIBELLE_SUSPENSION[s.type]} {s.type === 'envoi' ? 'avant le' : 'le'} <strong>{formatDate(s.date)}</strong>{s.commentaire && <><br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>« {s.commentaire} »</span></>}</td>
                      <td style={td}>{formatJourCourt(decalerJours(s.date, 1))}</td>
                      <td style={td}>{s.par}<br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>{formatDateTime(s.le)}</span></td>
                      <td style={{ ...td, textAlign: 'right' }}>
                        <button onClick={() => { void lever(cleP, 'suspension'); }} style={boutonDiscret}>Lever</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ── La bascule J+30 ── */}
      {vue === 'bascule' && (
        <div style={carte}>
          <p style={{ margin: 0, padding: '10px 16px', fontSize: 13, color: 'var(--text-2)', background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
            Arrivées à J+30 sans ordonnance : à basculer d’ORG vers LTTC dans ORTHOP. Aucun envoi à la patiente. Affichées de J+30 à J+32, pour qu’un week-end ne les fasse pas oublier.
            {reel && <strong style={{ display: 'block', marginTop: 4, color: 'var(--st-fort-fg)' }}>Maquette : « Marquer basculé » reste dans ce navigateur, rien n’est enregistré.</strong>}
          </p>
          {bascules.length === 0 ? (
            <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>Aucun dossier à basculer ce jour-là.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Patiente</th><th style={th}>Étape</th><th style={th}>Prescription</th><th style={th}>État</th></tr></thead>
              <tbody>
                {bascules.map(b => (
                  <tr key={b.patiente}>
                    <td style={td}><strong style={{ color: 'var(--text)' }}>{nomDe(b.r)}</strong><br /><span style={{ fontSize: 12, color: 'var(--muted)' }}>fin de location {formatDate(finLocation(b.r))}</span></td>
                    <td style={td}>J+{b.jourParcours}</td>
                    <td style={td}>{b.r.orthop_prescription ?? '—'}</td>
                    <td style={td}>
                      {b.faite ? <Chip texte={`Basculé · ${b.faite.par} à ${heure(b.faite.le)}`} ton="ok" />
                        : <button onClick={() => majDemo(d => ({ ...d, basculees: { ...d.basculees, [b.patiente]: { par: identite, le: new Date().toISOString() } } }))} style={{ ...boutonDiscret, color: 'var(--blue)' }}>
                            Marquer basculé dans ORTHOP
                          </button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ── La liste rouge ── */}
      {vue === 'rouge' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', flex: 1, minWidth: 260 }}>
              Une patiente en liste rouge est <strong>sortie du parcours</strong> : plus aucun appel de l’IA, plus de SMS ni de mail, et elle n’est plus dans la file de l’équipe.
              Le dossier est transmis au service administratif ; au-delà de 300 € (seuil proposé) : LRE, une seule par dossier. « Remettre dans le parcours » relance tout.
            </p>
            <button onClick={() => exporterListeRouge('liste_rouge')} style={boutonDiscret} disabled={entreesDe('liste_rouge').length === 0}>
              <Download size={14} /> Exporter pour le service administratif
            </button>
          </div>
          <div style={carte}>{tableRouge('liste_rouge')}</div>
          <h3 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 14, fontWeight: 800, margin: '18px 0 6px' }}>
            Proposées par la règle automatique <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}>· {suggestions.length}</span>
          </h3>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--muted)' }}>
            Cinq appels IA ou plus sans jamais avoir parlé, et aucun écrit reçu (SMS en échec ou numéro fixe, mail en échec ou pas d’adresse). Seuil à valider : c’est une conseillère qui décide.
          </p>
          <div style={carte}>
            {suggestions.length === 0 ? (
              <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>Aucun dossier ne remplit la règle aujourd’hui.</p>
            ) : suggestions.slice(0, 30).map(s => (
              <div key={s.patiente} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px', borderBottom: '1px solid var(--blue-faint)', fontSize: 13 }}>
                <span style={{ flex: 1, minWidth: 0 }}><strong>{nomDe(s.r)}</strong> <span style={{ color: 'var(--muted)' }}>· {telLisible(s.r.telephone)} · {s.r.nb_tentatives} appels IA · dernier le {formatDate(jourLocal(s.r.dernier_appel))}</span></span>
                <button style={boutonDiscret} title="Elle sortira du parcours : plus aucune relance automatique"
                  onClick={async () => {
                    const r0 = s.r;
                    if (!window.confirm(`Mettre ${nomDe(r0)} en liste rouge ?\n\nElle sortira du parcours : plus aucun appel de l’IA, plus de SMS ni de mail.`)) return;
                    const err = await mettreEnRouge(s.patiente, 'liste_rouge',
                      `injoignable : ${r0.nb_tentatives ?? 0} appels de l’IA sans réponse, aucun écrit reçu`);
                    if (err) window.alert('Non enregistré : ' + err);
                  }}>
                  <Ban size={13} /> Mettre en liste rouge
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── « Invalide / bloqué » : un numéro qui ne mène à personne ── */}
      {vue === 'invalides' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', flex: 1, minWidth: 260 }}>
              Le numéro n’est pas attribué, ou l’appel est bloqué. La patiente est <strong>sortie du parcours</strong> comme en liste rouge, mais à part :
              il ne s’agit pas d’un refus, il faut retrouver un numéro valable. Une fois corrigé dans ORTHOP, « Remettre dans le parcours ».
            </p>
            <button onClick={() => exporterListeRouge('invalide')} style={boutonDiscret} disabled={entreesDe('invalide').length === 0}>
              <Download size={14} /> Exporter
            </button>
          </div>
          <div style={carte}>{tableRouge('invalide')}</div>
        </>
      )}

      {parcours && <ParcoursPatiente token={user.token} ids={parcours.ids} nom={parcours.nom} onClose={fermerParcours} lectureSeule />}
      {transcrit && <TranscriptPanel relance={transcrit} token={user.token} onClose={() => setTranscrit(null)} />}
    </div>
  );
}
