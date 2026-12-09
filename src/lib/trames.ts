/**
 * LES TRAMES D'APPEL DE L'ÉQUIPE — H1 à H4 du document « Parcours de relance V2 » (page 6).
 *
 * ⚠️⚠️ BROUILLONS (2026-11-30), À FAIRE VALIDER PAR SAMAH. Ce sont des TRAMES, pas des textes à
 * lire : l'appel s'appuie sur l'historique et les transcripts de l'IA. Règle du document :
 * dire « 13 semaines » plutôt que « 3 mois » pour la validité d'une ordonnance.
 *
 * Les {variables} sont remplacées à l'affichage par celles de la patiente.
 */
export interface Trame {
  code: 'H1' | 'H2' | 'H3' | 'H4';
  titre: string;
  usage: string;
  etapes: string[];
}

export const TRAMES: Trame[] = [
  {
    code: 'H1', titre: 'Premier contact de l’équipe', usage: 'J+4 et J+7',
    etapes: [
      'Se présenter : « Bonjour, je suis {conseillere}, de Tire-Lait Express, je vous appelle au sujet de la location de votre tire-lait. »',
      'Vérifier qu’on parle bien à la maman, sinon demander quand la joindre.',
      'Expliquer : l’ordonnance qui couvrait la location a pris fin le {fin_location}. Il nous faut la nouvelle pour continuer la prise en charge.',
      'Donner la solution : le lien reçu par SMS ou par mail (chatbot, rubrique renouvellement). Proposer de renvoyer le SMS si besoin.',
      'Lever les freins : sage-femme, médecin, pédiatre ou PMI peuvent la prescrire ; 13 semaines au plus ; au nom de la maman.',
      'Si elle n’a plus besoin du tire-lait : organiser le retour (tire-lait, chargeur, sac, pain de glace).',
      'Conclure par un engagement daté : date du RDV ou date d’envoi, à noter dans le résultat.',
    ],
  },
  {
    code: 'H2', titre: 'Relance ferme', usage: 'J+11 à J+29',
    etapes: [
      'Se présenter et rappeler le contexte : « c’est notre {numero_relance}e relance depuis le {premiere_relance}. »',
      'Être clair sur l’échéance : sans ordonnance, le dossier bascule le {date_bascule} (formulation à valider avec Samah).',
      'Vérifier ce qui bloque : RDV pas encore obtenu, ordonnance déjà envoyée, difficulté avec le chatbot.',
      'Si elle dit l’avoir envoyée : noter « Dit l’avoir envoyée », la vérification part dans le Contrôle.',
      'Obtenir un engagement daté (RDV ou paiement) et le noter : les relances sont suspendues jusqu’à cette date.',
      'Si refus : rester factuel, noter le motif ; le dossier part en liste rouge.',
    ],
  },
  {
    code: 'H3', titre: 'Dossier ancien', usage: 'Dossiers de M-24 à M-1',
    etapes: [
      'Se présenter, rappeler la location et la période concernée ({fin_location}).',
      'Expliquer ce qui manque : l’ordonnance couvrant la période utilisée, pour régulariser le dossier.',
      'Vérifier si le tire-lait a été rendu, et quand.',
      'Obtenir un engagement daté et le noter.',
    ],
  },
  {
    code: 'H4', titre: 'Rappel après un RDV ou une promesse', usage: 'Le lendemain de la date notée',
    etapes: [
      'Rappeler l’engagement : « vous aviez rendez-vous le {date_engagement} » ou « vous deviez nous faire parvenir… le {date_engagement} ».',
      'Demander où elle en est : ordonnance obtenue ? envoyée ? Rappeler le lien du chatbot.',
      'Si c’est fait : noter « Dit l’avoir envoyée ». Sinon : nouvel engagement daté, ou refus.',
    ],
  },
];

export function trameParCode(code: Trame['code']): Trame {
  return TRAMES.find(t => t.code === code) as Trame;
}

/** Remplace les {variables} connues ; une variable inconnue reste visible, entre accolades. */
export function remplirTrame(texte: string, v: Record<string, string>): string {
  return texte.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}
