/**
 * LES MAILS DE L'ÉQUIPE, UN PAR SITUATION ET PAR TON (mails du client du 2026-12-08 : « intégrer
 * l'envoi automatique d'e-mails depuis le TdB », « différents mails types pour chaque étape de
 * relance »).
 *
 * ⚠️⚠️ LES TEXTES VIVENT DANS LE SERVEUR (`n8n/appels-equipe/format.js`), et NULLE PART AILLEURS :
 * l'écran affiche l'aperçu qu'il rend (`apercuMail`). Ce fichier ne garde que la LISTE des modèles
 * et le choix selon le résultat. Les textes sont des propositions à faire valider.
 * ⚠️ L'ENVOI N'EST PAS ACTIVÉ (`ENVOI_ACTIF` du serveur) : en réel rien ne part ; en démo l'envoi
 * est simulé.
 *
 * Quel mail part avec quel résultat :
 *   Messagerie / Pas de réponse → la relance au ton du moment (courtois, ferme, contentieux :
 *                                  les paliers du compteur de relances, 1-9, 10-19, 20 et plus)
 *   Jointe, va envoyer          → « Comme convenu » : le lien, et la date butoir s'il y en a une
 *   RDV médical                 → « Après votre rendez-vous »
 *   les autres résultats        → aucun mail (elle l'a déjà envoyée, refus, promesse de paiement,
 *                                  numéro invalide)
 */
import type { CodeResultat } from './appelsEquipe';

/** = `MODELES_MAIL` du serveur (`auth-action.js`) : un code inconnu y est refusé. */
export type ModeleMail = 'relance_courtois' | 'relance_ferme' | 'relance_contentieux' | 'convenu_envoi' | 'apres_rdv';

export const MODELES_MAIL: { code: ModeleMail; libelle: string; quand: string }[] = [
  { code: 'relance_courtois', libelle: 'Relance — ton courtois', quand: 'Messagerie ou pas de réponse, 1re à 9e relance' },
  { code: 'relance_ferme', libelle: 'Relance — ton ferme', quand: 'Messagerie ou pas de réponse, 10e à 19e relance' },
  { code: 'relance_contentieux', libelle: 'Relance — ton contentieux', quand: 'Messagerie ou pas de réponse, 20e relance et plus' },
  { code: 'convenu_envoi', libelle: 'Comme convenu (envoi promis)', quand: 'Après « Jointe, va envoyer »' },
  { code: 'apres_rdv', libelle: 'Après votre rendez-vous', quand: 'Après « RDV médical »' },
];
export const libelleModele = (m: string) => MODELES_MAIL.find(x => x.code === m)?.libelle ?? m;

/** La relance au ton du palier (1 courtois, 2 ferme, 3 contentieux). */
export function modeleDeRelance(palier: 1 | 2 | 3): ModeleMail {
  return palier === 3 ? 'relance_contentieux' : palier === 2 ? 'relance_ferme' : 'relance_courtois';
}
/** Le mail qui part avec un résultat noté, ou `null` s'il n'y en a pas. */
export function modeleDuResultat(code: CodeResultat, palier: 1 | 2 | 3): ModeleMail | null {
  if (code === 'messagerie' || code === 'pas_de_reponse') return modeleDeRelance(palier);
  if (code === 'jointe_envoie') return 'convenu_envoi';
  if (code === 'rdv') return 'apres_rdv';
  return null;
}
