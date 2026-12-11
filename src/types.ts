export interface KPIs {
  total_week: number;
  anomalies_week: number;
  avg_duration: number;
  rappels_pending: number;
  total_today: number;
}

export interface CallByDay {
  date: string;
  total: number;
  anomalies: number;
}

export interface MotifItem     { name: string; count: number; }
export interface SentimentItem { name: string; count: number; }
export interface ActionItem    { name: string; count: number; }

export interface Rappel {
  date: string;       // "DD/MM" display
  date_full?: string; // "YYYY-MM-DD" for sorting
  heure: string;
  phone: string;
  conv_id: string;
  motif: string;
  priorite: 'URGENT' | 'NORMAL';
  statut?: 'PENDING' | 'DONE';
  transcript?: string;
  rappele_le?: string;  // "DD/MM/YYYY HH:MM" — filled by W10 on mark done
  rappele_par?: string; // nom of the user who marked it
  remarque?: string;    // optional note left by the user who called back
}

export interface RecentCall {
  date: string;       // "DD/MM" display
  date_full?: string; // "YYYY-MM-DD" for filtering/sorting
  heure: string;
  phone?: string;
  duration: number;
  motif_ia: string;
  action: string;
  sentiment: 'positif' | 'neutre' | 'negatif';
  anomalie: 'OUI' | 'NON';
  transcript?: string;
  conv_id?: string;
}

export interface AuthUser {
  token: string;
  username: string;
  nom: string;
  role: 'admin' | 'conseillere' | 'recouvrement' | 'facturation';
}

export interface DashboardUser {
  id: string;
  username: string;
  nom: string;
  email: string;
  role: 'admin' | 'conseillere' | 'recouvrement' | 'facturation';
  actif: boolean;
  created_at: string;
  last_login: string;
}

export interface Relance {
  id: number;
  nom: string | null;
  prenom?: string | null;             // optional first name (split from nom if absent)
  telephone: string | null;
  date_echeance: string | null;
  date_debut_location?: string | null; // date de début de location (YYYY-MM-DD)
  // « Raccroché » = quelqu'un a décroché puis coupé pendant l'annonce, sans parler.
  // Distinct de « Répondeur » : le transcript est identique, seul termination_reason
  // (ElevenLabs) permet de trancher — c'est W3 qui l'applique de façon déterministe.
  statut: 'À appeler' | 'Non répondu' | 'Répondeur' | 'Raccroché' | 'Répondu SMS' | 'Répondu transfert';
  nb_tentatives: number;
  dernier_appel: string | null;
  resultat: string | null;
  conv_id: string | null;
  importe_le: string | null;
  notes: string | null;
  updated_at: string | null;
  // Post-call enrichment (populated by W3 outbound branch)
  // ⚠️ Depuis le 2026-11-30, la liste ne porte plus le TEXTE (`transcript` absent) mais
  // `a_transcript` ; le texte se charge à l'ouverture (`src/lib/transcript.ts`). Tester la
  // présence par `aUnTranscript(r)`, jamais par `r.transcript` seul.
  transcript?: string | null;
  a_transcript?: boolean | null;
  duree_sec?: number | null;
  sentiment?: string | null;
  resultat_ia?: string | null;
  // Batch / campaign tracking
  batch_id?: string | null;
  batch_label?: string | null;
  // SMS failure flag (set by W8 when Brevo delivery fails for an outbound SMS)
  sms_echec?: boolean | null;
  // Suivi d'envoi du SMS ordonnance :
  //   'envoye'      → W3 : Brevo a accepté l'envoi (messageId reçu), en attente du rapport
  //   'echec_envoi' → W3 : l'appel API Brevo a échoué (aucun messageId)
  //   'livre'       → W8 : Brevo confirme la livraison
  //   'echec'       → W8 : bounce / rejet
  //   null          → aucun SMS tenté (fixe, statut non éligible) OU panne silencieuse d'envoi
  sms_statut?: 'envoye' | 'echec_envoi' | 'livre' | 'echec' | null;
  sms_le?: string | null;
  // Email de relance ordonnance (colonne « Email » de l'export ORTHOP)
  email?: string | null;
  // Progression, alimentée par W3 à l'envoi puis par W19 (événements Brevo) :
  // envoye → livre → ouvert → clique. Un événement ne fait jamais régresser l'état.
  email_statut?: 'envoye' | 'echec_envoi' | 'livre' | 'ouvert' | 'clique' | 'echec' | null;
  email_le?: string | null;
  email_ouvert_le?: string | null;
  email_clic_le?: string | null;
  // Dernier lien cliqué — distingue « envoie son ordonnance » de « veut rendre le matériel »
  email_clic_url?: string | null;
  // Le message vocal a-t-il réellement été déposé sur la messagerie ?
  //   'depose_el'      → ElevenLabs a joué son champ voicemail_message (détection réussie)
  //   'depose_agent'   → Amélie a récité le message après l'annonce
  //   'non_applicable' → serveur de filtrage : aucun message n'est attendu
  //   'non_depose'     → ⚠️ messagerie atteinte et AUCUN message laissé
  //   null             → l'appel n'est pas tombé sur une messagerie
  vocal_statut?: 'depose_el' | 'depose_agent' | 'non_applicable' | 'non_depose' | null;
  // Call failure tracking — W12 sets 'Échec déclenchement' on trigger failure, W3 sets 'Appel échoué' on technical call failure; cleared on success
  echec_motif?: string | null;
  dernier_echec?: string | null;
  // Patiente a signalé pendant l'appel avoir déjà envoyé son ordonnance (détecté par W3) — à vérifier
  ordonnance_deja_envoyee?: boolean | null;
  // ── SORTIE DU PARCOURS DE RELANCES ────────────────────────────────────────────
  // L'ordonnance a été renouvelée. Constaté DANS ORTHOP — la prescription disparaît de
  // l'écran « Demande de renouvellement » — et nulle part ailleurs : un SMS livré ou un
  // mail cliqué ne prouve rien. C'est la SEULE condition de sortie absolue ; les autres
  // règles d'arrêt (statut, contact écrit) sont internes à un rail.
  resolu_le?: string | null;
  // ── LA COUVERTURE EN COURS ────────────────────────────────────────────────────
  // `EndApplicationDate` du bloc <Prescription> de CETTE prescription : la date jusqu'à
  // laquelle une ordonnance couvre la période. Tant qu'elle est dans le futur, il n'y a
  // RIEN à demander à la patiente — la relancer est l'erreur signalée par le client le
  // 2026-09-14 (« des SMS alors que l'ordonnance était à jour »).
  //
  // ⚠️ OUVERTE PAR DÉFAUT : `null` laisse relancer. Une colonne non renseignée ne doit pas
  // pouvoir faire taire la campagne — le silence total serait pire que quelques appels de
  // trop. C'est l'inverse du choix fait pour l'interrupteur de pause, et c'est délibéré.
  //
  // ⚠️ À la différence de `resolu_le`, ce n'est PAS une sortie du parcours : c'est une
  // SUSPENSION. Quand la date est passée, la ligne redevient relançable d'elle-même.
  fin_application?: string | null;
  // ── LA SORTIE MANUELLE DU PARCOURS (2026-09-25) ───────────────────────────────
  // Posée par l'équipe (bouton « Sortir du parcours » du panneau de la patiente) : plus
  // aucun appel, SMS ni mail de relance — les crons ET les boutons la lisent. RÉVERSIBLE.
  // ⚠️ Distincte de `resolu_le`, que l'extraction ORTHOP recalcule chaque matin : poser
  // `resolu_le` à la main aurait été levé dès le lendemain.
  sorti_le?: string | null;
  sorti_par?: string | null;
  sorti_motif?: string | null;
  // ⚠️ Une ligne SANS numéro de prescription ne pourra JAMAIS être déclarée résolue. Les
  // 153 lignes de la cohorte Excel du 25/08 sont dans ce cas, et elles sont toutes déjà
  // jointes par écrit : ce ne sont pas des dossiers en retard, ce sont des dossiers sans
  // suivi ORTHOP. Elles sortent par le plafond de 5 tentatives, pas par le signal.
  orthop_prescription?: string | null;
  // La fiche ORTHOP de la maman (2026-12-10) : c'est à elle que se rattache une réservation de
  // l'équipe (« Réserver ses mamans »). Absente d'un serveur d'avant : tout paraît alors libre.
  orthop_benef?: string | null;
}

export interface BatchGroup {
  batch_id: string;
  batch_label: string | null;
  date_import: string;
  total: number;
  repondu_sms: number;
  repondu_transfert: number;
  repondeur: number;
  non_repondu: number;
  a_appeler: number;
}

export interface RelancesStats {
  total: number;
  a_appeler: number;
  non_repondu: number;
  repondeur: number;
  repondu_sms: number;
  repondu_transfert: number;
}

export interface DashboardData {
  kpis: KPIs;
  calls_by_day: CallByDay[];
  motifs: MotifItem[];
  sentiment: SentimentItem[];
  actions: ActionItem[];
  rappels: Rappel[];
  recent_calls: RecentCall[];
}

// ─── Facturation : relances préventives par SMS avant échéance ────────────────
// Table PostgreSQL `facturation`, volontairement DISTINCTE de `relances` : l'index unique
// de `relances` porte sur `orthop_prescription` seul, donc y insérer un palier J-30
// bloquerait ensuite le J-15 ET l'extraction recouvrement du jour J, en silence.
// Ici la clé de déduplication est (orthop_prescription, palier).

/** J-30 et J-15 sont deux paliers distincts : le message envoyé n'est pas le même. */
export type Palier = 'J30' | 'J15';

export interface Facturation {
  id: number;
  palier: Palier;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  /** « Applicable du » visée par le palier — la date d'échéance de l'ordonnance. */
  date_echeance: string | null;
  /**
   * Suivi d'envoi du SMS. `null` = aucun envoi tenté — ou PANNE SILENCIEUSE d'envoi, le
   * nœud Brevo étant en `continueRegularOutput` (l'exécution s'affiche alors en « succès »).
   *
   * `non_concerne` est posé à la main, comme sur le canal mail : la ligne est exclue
   * définitivement de l'envoi sans que rien ne parte. Depuis le 2026-09-14, il sert à
   * écarter une patiente dont ORTHOP enregistre déjà l'ordonnance — la prévenir de la fin
   * de ses droits n'aurait aucun sens, et c'est ce qui a été signalé par le client.
   *
   * `ordonnance_recue` (2026-09-16) est posé par l'EXTRACTION, pas à la main : ORTHOP ne
   * réclame plus cette prescription pour cette date, donc l'ordonnance est arrivée depuis
   * l'import et il n'y a plus rien à annoncer.
   *
   * ⚠️ DISTINCT de `non_concerne`, et il faut que ça le reste : l'un est une décision
   * humaine sur une cohorte, l'autre un constat sur une patiente. Les confondre rendrait
   * impossible de dire, trois jours plus tard, pourquoi une ligne n'est pas partie.
   *
   * ⚠️ Il se LÈVE tout seul si ORTHOP réclame à nouveau la prescription (branche `rea` de
   * `Build Insert SQL`) — sans quoi un marquage erroné silencierait la patiente
   * définitivement, une date de facturation n'étant visée qu'une fois.
   */
  sms_statut?: 'envoye' | 'echec_envoi' | 'livre' | 'echec' | 'non_concerne' | 'ordonnance_recue' | null;
  sms_le?: string | null;
  sms_message_id?: string | null;
  /**
   * Suivi du mail préventif — modèles Brevo 337 (J-30) et 336 (J-15).
   *
   * ⚠️ Canal INDÉPENDANT du SMS : il a sa propre garde d'idempotence côté serveur
   * (`email_statut IS NULL`), donc son « reste à envoyer » diffère légitimement de celui du
   * SMS, et il part aussi vers les numéros FIXES que le SMS ne peut pas atteindre.
   *
   * Progression par rang, sans régression possible :
   * `envoye` 1 < `echec` 2 < `livre` 3 < `ouvert` 4 < `clique` 5.
   *
   * `non_concerne` est posé à la main : il exclut définitivement une ligne du canal mail
   * sans jamais rien envoyer. Posé le 2026-09-03 sur les 1 390 lignes antérieures à
   * l'ouverture du canal, qui avaient déjà reçu leur SMS — sans quoi le premier envoi
   * automatique aurait écrit à tout l'historique d'un coup.
   *
   * `ordonnance_recue` (2026-09-16) est posé par l'EXTRACTION, pas à la main : ORTHOP ne
   * réclame plus cette prescription pour cette date, donc l'ordonnance est arrivée depuis
   * l'import et il n'y a plus rien à annoncer.
   *
   * ⚠️ DISTINCT de `non_concerne`, et il faut que ça le reste : l'un est une décision
   * humaine sur une cohorte, l'autre un constat sur une patiente. Les confondre rendrait
   * impossible de dire, trois jours plus tard, pourquoi une ligne n'est pas partie.
   *
   * ⚠️ Il se LÈVE tout seul si ORTHOP réclame à nouveau la prescription (branche `rea` de
   * `Build Insert SQL`) — sans quoi un marquage erroné silencierait la patiente
   * définitivement, une date de facturation n'étant visée qu'une fois.
   */
  email_statut?: 'envoye' | 'echec_envoi' | 'livre' | 'ouvert' | 'clique' | 'echec' | 'non_concerne' | 'ordonnance_recue' | null;
  email_le?: string | null;
  email_message_id?: string | null;
  email_ouvert_le?: string | null;
  email_clic_le?: string | null;
  batch_id?: string | null;
  batch_label?: string | null;
  orthop_prescription?: string | null;
  orthop_dossier?: string | null;
  orthop_benef?: string | null;
  importe_le?: string | null;
  updated_at?: string | null;
}

export interface PalierStats {
  total: number;
  /** Reste à envoyer par SMS (`sms_statut IS NULL`). */
  a_envoyer: number;
  envoye: number;
  livre: number;
  echec: number;
  /** Reste à envoyer par mail (`email_statut IS NULL`) — compté séparément du SMS. */
  mail_a_envoyer: number;
  mail_envoye: number;
  mail_livre: number;
  mail_ouvert: number;
  mail_clique: number;
  mail_echec: number;
  /** Lignes volontairement exclues du canal mail (voir `email_statut`). */
  mail_non_concerne: number;
}

export interface FacturationStats extends PalierStats {
  j30: PalierStats;
  j15: PalierStats;
}

/** Un lot = une extraction (équivalent des campagnes du recouvrement). */
export interface FacturationLot extends PalierStats {
  batch_id: string;
  batch_label: string | null;
  palier: Palier;
  date_echeance: string | null;
  date_import: string;
}

export interface FacturationData {
  ok: boolean;
  facturations: Facturation[];
  stats: FacturationStats;
  lots: FacturationLot[];
}
