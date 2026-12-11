# Réserver ses mamans avant de commencer (« Mes appels »)

Conception du 2026-12-10. Local d'abord : rien n'est déployé ni commité sans le feu vert explicite
de l'utilisateur.

## Intention

Demande remontée par l'équipe recouvrement :

> « Il existe une certaine confusion concernant les dossiers à traiter, notamment lorsque plusieurs
> agents interviennent simultanément. Serait-il possible de permettre à chaque agent de réserver sa
> liste de mamans à relancer avant de commencer le traitement, afin d'éviter les doublons et les
> interventions simultanées sur un même dossier ? »

Aujourd'hui une maman n'est « attitrée » qu'au **premier appel noté** (règle du 2026-12-08), et
cette attitrée n'empêche rien : tout le monde pioche dans la même file. Le 09/12, 145 mamans sur
230 n'avaient encore personne. Le verrou de 15 minutes (`prendre`) empêche deux appels au même
instant, mais pas deux agents de travailler la même liste dans la même matinée.

## Ce qui a été décidé avec l'utilisateur

1. **Chaque agent réserve ses mamans lui-même**, en les cochant, avant de commencer.
2. **La réservation dure tout le parcours de l'équipe** (J+4 → J+29), pas seulement la journée.
3. **La réservation est une information, pas un verrou** : si l'agente est absente, une collègue
   doit pouvoir appeler sa maman.
4. **On peut filtrer sur les réservées.**
5. **La liste à réserver** = les mamans **non réservées**, de **J+4 à J+29**, que l'équipe a
   encore à appeler (voir « Qui est réservable »).

## Objectifs

- Un agent ouvre « Réserver mes mamans », coche, valide : elles sont à lui jusqu'à la fin du
  parcours, et toute l'équipe le voit.
- « Patiente suivante » ne propose **jamais** une maman réservée par une autre : dans le travail
  normal, deux agents ne tombent plus sur la même maman.
- Une liste et un compteur « Non réservées » permettent à l'équipe de se partager le reste.
- On peut quand même appeler la maman d'une collègue (absence), en le confirmant.
- Seul un admin (la responsable) change une maman d'agente : réattribuer, ou rendre libre (2026-12-10 : une agente ne rend plus).

## Non-objectifs

- Aucun changement des crons IA (relais compris), des écrits, ni de la règle « l'équipe d'abord ».
- Pas de verrou dur : la réservation ne bloque personne côté serveur (le verrou de 15 minutes
  pendant un appel reste, lui, inchangé).
- Pas de répartition automatique (tirage, round-robin) : ce sont les agents qui choisissent.
- Les dossiers anciens (au-delà de J+30) ne sont pas réservables dans cette version.

## Anti-objectifs (ce qui en ferait un échec même si ça marche)

- Une maman **bloquée** chez une absente sans que personne puisse l'appeler.
- Une maman qui **disparaît** de la vue de tout le monde (réservée par un compte désactivé, filtre
  mal réglé) : la somme « mes réservées + celles des autres + non réservées » doit toujours faire
  la file entière.
- Deux agents qui croient tous les deux avoir réservé la même maman.

## Approches considérées

| | Principe | Ce qu'elle coûte |
|---|---|---|
| **A — Information + confirmation (retenue)** | « Patiente suivante » ignore les mamans des autres ; cliquer sur l'une d'elles demande « Réservée par Camille — l'appeler quand même ? » | rien à déclarer en cas d'absence ; un agent peut « déborder » sur la liste d'une collègue en le voulant |
| B — Bloquée sauf absence déclarée | la maman d'une autre est refusée, sauf si un admin ou l'agente déclare « absente aujourd'hui » | plus strict, mais un oubli de déclaration bloque ses mamans toute la journée |
| C — Absence déduite (« pas connectée aujourd'hui ») | B sans déclaration | écartée : à 9h, une collègue pas encore arrivée passerait pour absente |
| D — Réservation à la journée | ce qui n'est pas traité redevient libre le soir | écartée par l'utilisateur (il veut le suivi sur tout le parcours) |

L'utilisateur a choisi « tout le parcours » et « la réservation n'est qu'une information en cas
d'absence » : **A**, **validée le 2026-12-10**.

## Le comportement

### Qui est réservable

Une maman (une **fiche ORTHOP**, `orthop_benef`) est réservable si au moins un de ses dossiers :
- est entre **J+4 et J+29** aujourd'hui (écart 3 à 28 sur `date_echeance`), toutes étapes
  confondues, pas seulement les jours d'appel de l'équipe ;
- est encore dans le parcours : pas d'ordonnance reçue, pas sorti, pas couvert, avec un numéro.

Une maman suspendue (RDV, promesse, envoi promis) **reste réservable** : elle reviendra en rappel.
Une maman qui « dit avoir envoyé » n'est pas réservable (elle n'est plus appelée).
Mesure du 2026-12-10 : 378 dossiers dans la fenêtre, **377 fiches**, toutes avec un `orthop_benef`.

### La clé : la fiche ORTHOP

La réservation porte sur `orthop_benef`, pas sur le dossier : elle suit la maman sur tous ses
dossiers et sur un renouvellement ultérieur. Une fiche = une réservation au plus.

### Réserver

- Bouton **« Réserver des mamans (N non réservées) »** dans « Mes appels ».
- Fenêtre : la liste des non réservées, **groupées par J+N** (du plus avancé au moins avancé),
  avec nom, J+N, prochaine action de l'équipe ; une case par maman, « tout cocher » par groupe, un
  compteur de la sélection. Valider réserve d'un coup.
- **Le serveur tranche** : si une collègue a réservé la même maman entre-temps, elle reste à la
  collègue et l'écran le dit (« 3 déjà réservées par Nadia, non ajoutées »).
- Les agents de l'équipe uniquement (comptes actifs `recouvrement` / `facturation`) ; un admin ne
  réserve pas pour lui-même.

### Quand une réservation prend fin

La réservation couvre **le parcours en cours** de la maman, pas les suivants :
- elle s'arrête dès que la maman sort de la file de l'équipe : ordonnance reçue, sortie du
  parcours, ou « dit avoir envoyé » ;
- elle s'arrête après **J+29** (passage dans les dossiers anciens), sauf si un rappel (RDV,
  promesse, envoi promis) posé pendant le parcours tombe plus tard : elle reste « à Camille »
  jusqu'à ce rappel ;
- un **renouvellement ultérieur** (nouveau parcours des mois plus tard) repart **non réservé**.

Concrètement, le serveur ne rend dans `etat` que les réservations des fiches encore dans la file
de l'équipe (ou en attente d'un rappel) ; les autres sont closes (`fin_le`) et gardées pour
l'historique. ⚠️ Choix de l'assistant, déduit de « tout le parcours ».

### Réattribuer (seule la responsable)

- ⚠️ **Modifié le 2026-12-10, à la demande de l'utilisateur : une agente ne peut PAS rendre une
  maman.** Plus de « Rendre » sur la fiche, plus d'onglet « Mes mamans » dans la fenêtre ; l'action
  serveur `rendre` est retirée (refusée, même à un admin). Pour changer une maman d'agente, c'est
  la responsable.
- Un **admin** peut réattribuer une maman, ou toutes celles d'une agente (départ, longue absence),
  à une autre ou à « non réservée ».
- Un compte **désactivé** perd ses réservations : ses mamans redeviennent non réservées (même règle
  qu'aujourd'hui pour l'attitrée).

### Travailler

- **« Patiente suivante »** suit **l'ordre de la file** (rappels, puis J+29 → J+4) en sautant
  seulement les mamans réservées par une autre : mes mamans et les non réservées sont donc mêlées,
  et la priorité vers la bascule J+30 est gardée. Avec un onglet de jour choisi, elle reste dans
  ce jour. ⚠️ Choix de l'assistant.
- Noter un appel sur une maman **non réservée** la réserve d'office à l'agent qui a noté (c'est la
  règle actuelle de l'attitrée, conservée) : la liste « Non réservées » se vide aussi en
  travaillant. **Validé le 2026-12-10.**
- ⚠️ **Modifié le 2026-12-10, à la demande de l'utilisateur, après relecture du mode op : pas de
  « relais ».** La fiche d'une maman réservée par une collègue s'ouvre librement ; c'est le clic sur
  **« Appeler »** qui demande « {nom} est réservée par Camille. L'appeler quand même ? » (annuler ne
  compose rien). L'appel reste tracé au nom de celle qui appelle, la réservation ne change pas.
- La file affiche « à vous », « à Camille » ou « non réservée » sur chaque ligne.

### Une collègue absente : appeler ses mamans (remplace « Prendre le relais », 2026-12-10)

Dans le filtre, choisir **« Mamans de Camille »** : « Patiente suivante » sert ses mamans (le
filtre décide seul de ce qu'elle sert ; par défaut, mes mamans et les non réservées). Chaque
« Appeler » sur une maman de Camille demande confirmation. Plusieurs collègues peuvent appeler les
mamans de la même absente : le verrou de 15 minutes empêche deux appels à la même maman.

### Pas de plafond (validé le 2026-12-10)

Une agente peut réserver autant de mamans qu'elle veut. Le nombre de réservées par agente est
affiché à toute l'équipe : un déséquilibre se voit.

### Filtrer

Un sélecteur au-dessus de la file remplace la case « Mes patientes et celles à prendre » :
**Mes mamans · Non réservées · Toutes · [une collègue]**. Par défaut : **Mes mamans + non
réservées** (ce que coche la case aujourd'hui). Les compteurs des onglets de jours suivent le
filtre ; l'avancée de la journée reste celle de toute l'équipe.

Dans « Activité équipe », le tableau « File du jour par conseillère » (`avanceeFile`) passe lui
aussi aux réservations : une seule notion de « à qui » dans tout l'écran. ⚠️ Choix de l'assistant.

La ligne « Patientes attitrées : Camille 3/17 … à prendre 145 » devient « Réservées : vous 12 ·
Camille 17 · … · non réservées 40 », sur la file du jour.

### Reprise de l'existant

À la mise en service, chaque maman qui a une attitrée aujourd'hui (premier appel noté par une
agente active) est **réservée à cette agente** : les réservations d'hier restent à celles d'hier.
**Validé le 2026-12-10.** Seules les fiches encore dans la file de l'équipe sont reprises.

## Le serveur

- Nouvelle table `relance_reservations` : `orthop_benef` (unique), `par`, `par_login`, `le`,
  `origine` (`choix` / `appel` / `reprise` / `admin`), `fin_le` (réservation close). Aucune donnée patiente autre que
  l'identifiant de fiche.
- Workflow `EL - Dashboard Appels Equipe` (`jOIscn1sZFE4RQJD`) — sources
  `Automation/n8n/appels-equipe/` :
  - `etat` rend aussi `reservations` (`{ orthop_benef: { par, login, le } }`, comptes actifs
    seulement) et n'a plus besoin de `premiers` pour l'attitrée ;
  - nouvelles actions `reserver { benefs[] }` (n'insère que les fiches libres, rend celles déjà
    prises et par qui), `reattribuer { benefs[] | de, a }` (admin ; `a: null` rend libre). ~~`rendre`~~ retirée le 2026-12-10 ;
  - `noter` réserve d'office la fiche si elle est libre.
  L'auteur vient toujours du **jeton**, jamais du corps.
- ⚠️ RGPD : la table porte un identifiant de patiente. La purge à 3 mois (`IMhnCxdx13gezkRi`) doit
  supprimer les réservations dont plus aucun dossier `relances` ne porte la fiche.

## Ce qui est laissé au constructeur

La mise en page exacte de la fenêtre de réservation et du sélecteur, les libellés, et le découpage
en fichiers (en suivant `src/lib/appelsEquipe.ts` pour la logique pure et `appelsEquipeApi.ts`
pour le client). Le mode démo doit simuler la réservation dans le navigateur, comme le reste.

## Vérification attendue

- Logique de la file rejouée sur les vraies données (comme la vérification du 09/12) : « mes
  mamans + celles des autres + non réservées = file entière », pour chaque agent.
- Concurrence : deux réservations simultanées de la même fiche → une seule gagne (essai en base).
- Aucune écriture d'essai sur de vraies fiches sans transaction annulée.
- Mode opératoire vidéo « Mes appels » à refaire après la mise en service (synchronisation +
  réservation).

## La responsable facturation et recouvrement (modification du 2026-12-10)

Demande de l'utilisateur : Samah CHANNA est la responsable du service. Le rôle stocké reste
`facturation` (elle en est le seul compte), affiché « Responsable facturation et recouvrement ».
Comme un admin, elle attribue et réattribue les mamans, n'en réserve pas pour elle, et voit
« Activité équipe » avec les noms. L'équipe (réservations, attitrées, comptes proposés à
l'attribution) devient le **recouvrement seul**. Règle écrite une fois de chaque côté :
`estResponsable()` (`src/lib/appelsEquipe.ts`) et `estAdmin` (`auth-action.js`).

## Mettre à jour un dossier sans appeler (ajout du 2026-12-10)

Demande de l'équipe (via Samah) : pouvoir choisir un résultat sans avoir appelé, pour les dossiers
qui n'ont pas besoin d'un appel. Choix de l'utilisateur : **tous les résultats**.

- Un lien « Mettre à jour sans appeler » sur la fiche, à côté de « Résultat de l'appel », visible tant
  qu'« Appeler » n'a pas été cliqué. Ouvert à toute l'équipe : pas de permission par compte.
- Les résultats ont leurs effets habituels (suspension, liste rouge, drapeau « dit l'avoir envoyée »,
  relais de l'IA après Messagerie / Pas de réponse).
- La note est marquée : colonne `relance_appels_equipe.sans_appel` (tous les dossiers de la note). Une
  note après un vrai appel la remet à faux ; une correction sans appel la garde.
- « Activité équipe » la compte à part (« N mises à jour sans appel, pas comptées comme appels ») ;
  une ordonnance reçue va au dernier vrai appel. Fiche, parcours et dernier appel disent « sans appel ».
- **« Ordonnance reçue »** (demande de l'utilisateur, même jour) : un résultat de plus, proposé
  seulement en « Mettre à jour sans appeler » (refusé par le serveur après un appel). La patiente
  sort du parcours (`sorti_le`, motif « Ordonnance reçue : … »), tous ses dossiers, comme « Refus »
  mais sans rubrique d'équipe ; corrigée le jour même, elle revient. Migration :
  `migration-sans-appel.sql` (colonne `sans_appel` + contrainte des résultats).
