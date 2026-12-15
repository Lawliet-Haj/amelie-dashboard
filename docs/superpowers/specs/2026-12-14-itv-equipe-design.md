# Une intervention ORTHOP pour chaque note de « Mes appels »

Conception du 2026-12-14. Local d'abord : rien n'est déployé ni commité sans le feu vert explicite
de l'utilisateur. **Rien n'est écrit dans ORTHOP sans son accord, essai par essai.**

## Intention

Demande du client (10/12/2026) :

> « Le résultat de chaque appel doit être automatiquement reporté dans une ITV sur le dossier de la
> maman, sans intervention manuelle de l'agent. »

Précisée par deux réponses du client le 11/12 :

> « L'agent du service Recouvrement ajoutera un commentaire dans le Dashboard. Il faudra le copier
> et le reporter dans une intervention sur Orthop. »
>
> « Chaque agent devra ajouter un commentaire dans le Dashboard pour chaque cliente traitée, qu'un
> appel ait été effectué ou non. L'objectif est de garder une trace de toutes les actions réalisées
> sur chaque dossier. »

Aujourd'hui l'agent saisit deux fois : il note son appel dans « Mes appels », puis il recrée à la
main une intervention (ITV) de type `REL DM – RELANCE DOCUMENTS MANQUANTS` dans ORTHOP. Mesure :

| Jour | Appels notés dans « Mes appels » | dont commentés | ITV `REL DM` créées à la main |
|---|---|---|---|
| 09/12 | 247 | 151 | 152 |
| 10/12 | 167 | 76 | 107 |

Un appel sur trois n'a donc pas d'ITV, et la case « Noté aussi dans ORTHOP » n'a été cochée que
3 fois en deux jours.

## Ce qui a été décidé avec l'utilisateur

1. **L'ITV est créée pour les notes de l'équipe seulement**, pas pour les appels de l'IA (11/12).
2. **Imen = intervenant ORTHOP 318** (11/12).
3. **Le commentaire de l'ITV est celui que l'agent tape dans « Mes appels »** : il ne saisit qu'une
   fois (réponse du client, 11/12).
4. **Une trace pour chaque cliente traitée, avec ou sans appel** (réponse du client, 11/12).
5. **L'ITV est créée dès la validation de la note**, sans délai de correction (14/12). Conséquence
   connue et acceptée : une note corrigée le même jour donne une seconde ITV.
6. **La fonction est allumée pour toute l'équipe le même matin**, et cette première journée sert
   d'essai (14/12). Pas de démarrage par une seule agente.
7. **Le lien à la fiche de la maman suffit** (14/12) : on ne rafraîchit pas le numéro de dossier.
   L'ITV est liée à la fiche dans tous les cas, et au dossier que la base connaît, qui peut être
   le précédent de la même maman après un renouvellement. L'extraction n'est pas modifiée.

## Objectifs

- L'agent valide sa note ; dans la minute, l'ITV existe dans ORTHOP sur la fiche de la maman, au
  nom de l'agent, avec son commentaire.
- L'agent voit sur sa carte que l'ITV est créée, avec son numéro.
- Une ITV qui n'a pas pu être créée se voit (sur la carte, et par un mail en fin de journée) et se
  rattrape.

## Non-objectifs

- Pas d'ITV pour les appels de l'IA (J+1, J+7, J+14, relais).
- Pas de rattrapage des notes d'avant la mise en service, ni de celles validées pendant que la
  fonction était coupée.
- Pas d'ITV pour les gestes qui ne sont pas une note : « Liste rouge » posée hors appel (action
  `rouge`) et retrait d'une liste ou d'une suspension (action `lever`). Mesure du 09/12 au 14/12 :
  **aucun** de ces gestes, pour 496 appels notés. Ils laissent déjà une ligne datée et signée dans
  les notes du dossier. À reprendre si le client les veut aussi dans ORTHOP.
- Ni modification ni suppression d'une ITV : le service ORTHOP n'expose que la création (`SaveItv`)
  et des lectures ; modifier une ITV existante n'a jamais été essayé.
- Pas de champ « code intervenant » dans l'écran Utilisateurs dans cette version (rempli en base).
- Aucun changement des crons, des écrits, ni des règles d'appel.

## Anti-objectifs (ce qui en ferait un échec même si ça marche)

- **Une note qui ne s'enregistre plus parce qu'ORTHOP est lent ou à terre.** La panne du 11/12
  (15h22 → 15h39) a montré ce que coûte un `noter` qui échoue.
- **Deux ITV identiques** sur la fiche d'une maman (réponse d'ORTHOP perdue, puis renvoi).
- **Une ITV manquante sans que personne le sache.**
- **Une ITV sur la mauvaise maman.**
- **Un essai qui écrit dans ORTHOP** (compte admin qui teste sur une vraie ligne, sonde, test).

## Approches considérées

**Quand créer l'ITV** (choix de l'utilisateur) :

| | Principe | Ce qu'elle coûte |
|---|---|---|
| **A — Dès la validation (retenue le 14/12)** | l'ITV part aussitôt la note validée | une correction le même jour laisse deux ITV (la première, puis « CORRECTION ») |
| B — 10 minutes après | seule la dernière version de la note part | l'ITV n'est pas visible tout de suite dans ORTHOP |
| C — En fin de journée | un seul passage le soir | rien dans ORTHOP de la journée |
| D — Sur un bouton | l'agent décide | c'est encore un geste de l'agent : contraire à la demande |

**Comment la créer « dès la validation »** (mon choix, l'utilisateur ne s'est pas prononcé) :

| | Principe | Pourquoi (pas) |
|---|---|---|
| 1 — Dans l'enregistrement de la note, avant de répondre | la note et l'ITV dans le même aller-retour | écartée : ORTHOP lent ou à terre ⇒ la note est refusée ou attend 30 s |
| 2 — Dans le workflow de « Mes appels », après la réponse | l'ITV part quelques secondes après | écartée : alourdit le workflow que l'équipe utilise toute la journée, et les reprises demandent de toute façon un second mécanisme |
| **3 — Un workflow à part, qui lit les notes chaque minute (retenue)** | il prend les notes qui n'ont pas encore leur ITV | **l'enregistrement d'une note n'est pas touché** ; reprise naturelle après une panne ; « dès la validation » veut dire **dans la minute** |

C'est le parti déjà pris pour `EL - Alerte Recouvrement` : lire la base plutôt que se brancher
dans un workflow de production.

## Le comportement

### Quelles notes donnent une ITV

Une note de `relance_appels_equipe` donne une ITV quand **tout** ceci est vrai :

- elle porte un **résultat** (les 9 codes : `jointe_envoie`, `jointe_deja`, `rdv`, `promesse`,
  `messagerie`, `pas_de_reponse`, `refus`, `numero_invalide`, `ordonnance_recue`), avec ou sans
  appel (`sans_appel`) ;
- son auteur (`fait_par_login`) est un compte **actif** de rôle `recouvrement` ou `facturation`
  (la responsable) ;
- la création automatique est **activée pour ce compte** : il a un code intervenant
  (`users.orthop_intervenant`) et une date de départ (`users.orthop_itv_depuis`), et la note a été
  validée après cette date ;
- la note a été validée **pendant que la fonction était allumée** (après `itv_equipe_depuis`, voir
  « Réglages ») et il y a moins de 3 jours ;
- le dossier porte une fiche ORTHOP (`relances.orthop_benef` fait de chiffres seulement).

Pas d'ITV, donc, pour : un compte **admin** (c'est avec un compte admin qu'on fait les essais, sur
de vraies lignes), un compte pas encore activé, une ligne seulement « prise » ou « appelée » sans
résultat, un dossier sans fiche ORTHOP (import Excel ancien).

**La règle qui évite les doublons** : une note validée pendant que l'agent créait encore ses ITV à
la main (avant l'activation de son compte, ou pendant une coupure volontaire) **n'est jamais
rattrapée**. Seule une panne (ORTHOP ou n8n à terre alors que la fonction est allumée) est
rattrapée, jusqu'à 3 jours.

**Une ITV par appel, pas par dossier.** `noter` écrit une ligne par dossier de la maman, dans la
même requête : ces lignes ont le même `fait_par_login` et le même `fait_le`. C'est la clé d'un
appel (celle qu'utilise déjà `stats`). L'ITV est rattachée au **dossier appelé** : la ligne qui
porte `appele_le` ; à défaut (note sans appel), le dossier à l'échéance la plus récente.

### Une correction le même jour

`noter` réécrit la ligne du jour et lui donne un nouveau `fait_le` : c'est une nouvelle version de
la note, donc une nouvelle clé.

- Si le texte de l'ITV qui en résulte est **identique** à celui de la dernière ITV créée ou en
  cours pour ce dossier ce jour-là : rien n'est créé (la note est marquée `identique`).
- Sinon : une **seconde ITV**, dont le texte commence par `CORRECTION : `. La première reste dans
  ORTHOP.
- Si la correction arrive avant le passage de la minute, seule la dernière version part : il n'y a
  alors qu'une ITV.

Cocher « Notée à la main » (voir plus bas), lever une suspension ou clore un rappel ne changent
pas `fait_le` : aucune ITV.

### Le texte de l'ITV

La forme reprend celle que l'équipe écrit à la main
(« 10/12/2026 : Rel j+14 : Msg enregistré + émail envoyé - Omar- ») :

```
{JJ/MM/AAAA} : Rel J+{N} : {résultat} - {commentaire} - {Prénom}
```

- `{JJ/MM/AAAA}` : le jour de la note (jour parisien).
- `J+{N}` : `jour_parcours` de la ligne ; à défaut `jour − date_echeance + 1`. Au-delà de J+29 :
  `Rel dossier ancien (J+{N})`.
- Note sans appel : `Rel J+{N} (sans appel)`.
- `{Prénom}` : le premier mot de `fait_par`.
- `{résultat}` :

| Code | Dans l'ITV |
|---|---|
| `jointe_envoie` | `Jointe, va envoyer l'ordonnance` (+ ` avant le JJ/MM` si une date butoir est notée) |
| `jointe_deja` | `Jointe, dit avoir déjà envoyé l'ordonnance` |
| `rdv` | `Jointe, RDV médical le JJ/MM/AAAA` |
| `promesse` | `Jointe, promesse de paiement pour le JJ/MM/AAAA` |
| `messagerie` | `Messagerie` |
| `pas_de_reponse` | `Pas de réponse` |
| `refus` | `Refus - liste rouge` |
| `numero_invalide` | `Numéro invalide ou bloqué` |
| `ordonnance_recue` | `Ordonnance reçue` |

Exemples :

```
14/12/2026 : Rel J+7 : Messagerie - msg vocal laissé - Omar
14/12/2026 : Rel J+12 : Jointe, RDV médical le 18/12/2026 - RDV sage-femme, envoie le soir même - Wafa
14/12/2026 : Rel J+5 (sans appel) : Ordonnance reçue - reçue par mail ce matin - Yasmine
CORRECTION : 14/12/2026 : Rel J+7 : Pas de réponse - sonne dans le vide - Omar
```

Le texte est écrit en XML échappé (`&`, `<`, `>`), sans retour à la ligne.

### Ce que porte l'ITV

Relevé le 11/12 sur 50 ITV `REL DM` créées à la main (lecture seule), et calqué dessus :

| Champ | Valeur | D'où |
|---|---|---|
| `CodeType` | `REL DM` | procédure du client |
| `CodeEtat` | `T` (Terminé) | 50 ITV manuelles sur 50 ; état par défaut du type |
| `Achieved` / `EndedState` | `true` / `true` | 50 sur 50 |
| `DateRea` et `DHPrev` | le jour de la note à `T00:00:00` | 50 sur 50 |
| `CodeIntervenant` | le code de l'agent | 50 sur 50 |
| `Commentaire` | le texte ci-dessus | — |
| `EntitesLiees` | `client` = `orthop_benef`, et `dossier` = `orthop_dossier` du dossier appelé s'il est connu | client 50 sur 50, dossier 31 sur 50 |
| `Numero` | `-1` (création) | chatbot |
| `ChampsLibres`, destinataires | vides | le type n'a aucun champ libre ; aucune ITV manuelle n'a de destinataire |
| `SaveAvecWarning` / `SaveWithNoModif` | `1` / `1` | chatbot |

Le reste de l'enveloppe (dates à `0001-01-01T00:00:00`, champs `xsi:nil`) est repris de
`_save_intervention_to_must` du chatbot
(`chatbot-v0-signature/backend/src/services/must_soap.py`, lignes 1365 à 1456), qui crée des ITV
en production. ⚠️ Le chatbot crée en état `AF` avec `Achieved=0` : **la création directe en `T`
n'a jamais été éprouvée** (voir « L'essai d'écriture »).

Deux écarts connus avec une ITV manuelle :

- **« Créé par »** : une ITV manuelle porte le code utilisateur de l'agent (`OE`, `WZO`…). La nôtre
  portera celui du compte de l'API (`TLE`). L'agent reste lisible par l'intervenant et par le
  prénom en fin de commentaire.
- **Le dossier lié peut être le précédent de la même maman** : `relances.orthop_dossier` est le
  dossier connu à l'import, et un renouvellement en crée un nouveau. Le lien `client` garantit que
  l'ITV est sur sa fiche ; on ne relit pas ORTHOP avant chaque ITV pour vérifier le dossier.

### Les codes intervenants

Deux nouvelles colonnes dans `users` : `orthop_intervenant` (texte, chiffres seulement) et
`orthop_itv_depuis` (horodatage : le moment où la création automatique commence pour ce compte).
Elles se posent **ensemble**, au moment où l'agent cesse de créer ses ITV à la main : pour toute
l'équipe le matin de la mise en service, puis au cas par cas pour un agent qui arrive plus tard.
Les codes :

| Agent | Code |
|---|---|
| Samah CHANNA (responsable) | 120 |
| Manel ABOUDA | 119 |
| Omar ELTAIEF | 184 |
| Wafa ABDELMOULA | 288 |
| Wided ZOUITEN | 287 |
| Yasmine ALOUI | 212 |
| Imen | 318 |

Ils se posent **par identifiant de connexion**, relu dans `users` au moment de l'écrire (les noms
ci-dessus sont ceux d'ORTHOP). Un nouvel agent n'est pas activé tant que son code n'est pas posé
en base : il garde l'écran d'aujourd'hui et crée ses ITV à la main (voir ci-dessous).

### Ce que voit l'agent

Tout ce qui suit vaut pour un agent dont le compte est **activé** (et tant que la fonction est
allumée). Les autres gardent l'écran d'aujourd'hui.

Le commentaire devient **obligatoire** pour valider une note, avec ou sans appel. Pour ne pas
ralentir, chaque résultat propose des **phrases en un clic** qui remplissent le commentaire (il
reste modifiable) :

| Résultat | Phrases proposées |
|---|---|
| Messagerie | « Message vocal laissé » · « Messagerie pleine, pas de message » |
| Pas de réponse | « Sonne dans le vide » · « Appel coupé » |
| Jointe, va envoyer | « Envoie aujourd'hui par le chatbot » · « Envoie après son RDV » |
| Dit l'avoir envoyée | « Dit l'avoir envoyée par le chatbot » · « Dit l'avoir envoyée par mail » |
| RDV médical | « Attend son RDV pour l'ordonnance » |
| Promesse | « Promet de régulariser » |
| Refus | « Ne veut plus être appelée » |
| Invalide / bloqué | « Numéro non attribué » · « Bloque nos appels » |
| Ordonnance reçue | « Reçue par mail » · « Reçue par le chatbot » |

C'est **l'écran** qui exige le commentaire. L'enregistrement d'une note côté serveur (`noter`)
**n'est pas modifié** : c'est le chemin que la panne du 11/12 a cassé, on n'y touche pas pour
cette fonction. Une note arrivée sans commentaire (page restée ouverte depuis la veille) donne une
ITV sans la partie commentaire : `14/12/2026 : Rel J+7 : Messagerie - Omar`.

Sous la note validée, la case « Noté aussi dans ORTHOP » est remplacée par l'état de l'ITV :

```
✔ Messagerie — « Message vocal laissé »                      noté à 10h42
  Intervention ORTHOP : en cours de création…
```
```
  Intervention ORTHOP n° 1 234 567 créée à 10h43
```
```
  ⚠ Intervention ORTHOP non créée (ORTHOP ne répond pas) — nouvel essai automatique
```
```
  ⚠ Intervention ORTHOP non créée après 5 essais : créez-la à la main dans ORTHOP.
    [ ] Notée à la main dans ORTHOP
```

- La case « Notée à la main » n'apparaît **que** dans ce dernier cas ; elle écrit `orthop_le` /
  `orthop_par`, comme aujourd'hui (action `orthop`, inchangée).
- Le compteur de l'en-tête « N à reporter dans ORTHOP » ne compte plus que ces ITV abandonnées et
  pas encore cochées.
- **Un agent pas encore activé** (ou tout le monde, quand la fonction est coupée) garde l'écran
  d'aujourd'hui : commentaire facultatif, case « Noté aussi dans ORTHOP ». Quand la fonction est
  allumée mais pas pour lui, le texte sous la case ajoute : « La création automatique n'est pas
  activée pour votre compte : continuez à créer vos interventions à la main. »
- Un admin garde l'écran d'aujourd'hui, sans cette phrase (ses notes ne créent jamais d'ITV).

L'action `etat` (lecture) rend trois choses de plus : `itv_active` (vrai si la fonction est allumée
**et** activée pour le compte qui demande), `itv_allumee` (vrai si elle est allumée, pour qui que
ce soit) et `itvs` : pour chaque dossier noté aujourd'hui, la dernière ITV du jour (`etat`,
`numero_itv`, `erreur`, `tentatives`, `maj_le`, et `fait_le`, la version de la note qu'elle
couvre — l'écran n'affiche pas comme « créée » l'ITV d'une note corrigée depuis). Juste après une note, l'écran
affiche « en cours de création… » sans attendre le serveur, puis suit l'état à chaque
rafraîchissement.

**Le contrat de `etat`, figé le 14/12 après la relecture de l'écran** (le plan 2 doit le tenir) :

- `itv_depuis` : le départ de la création automatique **pour le compte qui demande**, en ISO —
  le plus tardif de `itv_equipe_depuis` (allumage) et de `users.orthop_itv_depuis` (activation).
  L'écran n'annonce « en cours de création » que pour une note postérieure ; une note d'avant
  (avant l'activation, ou validée pendant une coupure) garde la case et le compteur d'aujourd'hui.
- `itvs[].fait_le` passe par `iso()`, comme le `fait_le` des lignes. L'écran compare les versions
  **à la seconde** (un TIMESTAMP porte des microsecondes).
- Une note `identique` porte l'état et le **numéro** de l'ITV qu'elle duplique, dès qu'elle en a
  un ; sans numéro, l'écran l'affiche « en cours ».
- `non_concernee` : un état de plus, pour une note dont le serveur ne créera **jamais** l'ITV
  (dossier sans fiche ORTHOP…). L'écran la traite comme un abandon : « créez-la à la main »,
  case « Notée à la main », comptée dans « à reporter ».
- Une ITV `creee` reste affichée et **hors du compteur** même si la fonction est coupée depuis :
  la recréer à la main la doublerait. Même règle pour le compteur d'« Activité équipe ».

### Le journal `relance_itv`

```sql
CREATE TABLE IF NOT EXISTS relance_itv (
  id              SERIAL PRIMARY KEY,
  relance_id      INTEGER NOT NULL REFERENCES relances(id) ON DELETE CASCADE,  -- le dossier appelé
  jour            DATE NOT NULL,              -- jour parisien de la note
  fait_par_login  VARCHAR(255) NOT NULL,
  fait_le         TIMESTAMP NOT NULL,         -- la VERSION de la note
  intervenant     VARCHAR(10),
  orthop_benef    VARCHAR(50),
  orthop_dossier  VARCHAR(50),
  texte           TEXT NOT NULL,              -- le commentaire envoyé, tel quel
  etat            VARCHAR(20) NOT NULL,       -- a_creer | en_cours | creee | echec | incertain | a_verifier | abandon | identique | non_concernee | remplacee
  numero_itv      VARCHAR(20),
  tentatives      INTEGER NOT NULL DEFAULT 0,
  erreur          TEXT,
  essai_le        TIMESTAMP,
  cree_le         TIMESTAMP NOT NULL DEFAULT NOW(),
  maj_le          TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (fait_par_login, fait_le)
);
CREATE INDEX IF NOT EXISTS relance_itv_relance_jour_idx ON relance_itv (relance_id, jour);
CREATE INDEX IF NOT EXISTS relance_itv_etat_idx ON relance_itv (etat);
```

- L'index unique `(fait_par_login, fait_le)` est ce qui garantit **une ITV par appel**, même si
  deux passages se chevauchent.
- `ON DELETE CASCADE` : la purge RGPD de `relances` l'emporte ; `IMhnCxdx13gezkRi` n'est pas
  modifié.

### Le workflow `EL - ITV Equipe`

Un cron **chaque minute**, 7 j/7, `saveDataSuccessExecution: none`. À chaque passage :

1. **Interrupteur.** Lire `reglages.itv_equipe` : le passage ne découvre rien et n'appelle pas
   ORTHOP **sauf si la valeur est exactement `oui`**. C'est l'inverse des alertes : ici, l'état sûr
   en cas de doute est de ne pas écrire dans ORTHOP. Le passage tient aussi à jour `itv_equipe_depuis`, sa propre mémoire de
   « allumé depuis quand » : interrupteur à `non` ⇒ il la **vide** ; interrupteur à `oui` et
   mémoire vide ⇒ il y écrit l'heure du passage. Réenregistrer `oui` par-dessus `oui` ne change
   donc rien, et un vrai arrêt suivi d'un rallumage repart de l'heure du rallumage.
2. **Découvrir.** Insérer dans `relance_itv` (état `a_creer`, ou `identique`) une ligne par appel
   noté qui remplit les conditions de « Quelles notes donnent une ITV » et n'y est pas encore
   (`ON CONFLICT (fait_par_login, fait_le) DO NOTHING`). Le texte est calculé ici, une fois.
3. **Lever le doute.** Pour chaque ligne `incertain` (réponse perdue au passage d'avant) :
   `FindItvs` (lecture) sur le type `REL DM`, l'intervenant de l'agent, les dates de création
   possibles (de la veille au lendemain du jour de l'envoi : trop étroite, la fenêtre ferait conclure
   « absente » et renvoyer) **et la fiche de la maman** (`EntitesLiees`,
   `TableLiee = client` — filtre éprouvé en lecture le 14/12 : ORTHOP ne rend que les ITV de la
   fiche, une page suffit). Dans la réponse, on cherche l'ITV liée au même client dont le
   commentaire est **exactement** notre texte (relu le 11/12 : 50 sur 50 retrouvées) :
   - trouvée ⇒ `creee` avec son numéro ;
   - la réponse est incomplète (50 ITV, ou moins que `NbItv`), ou la fiche porte une **autre** ITV
     de l'agent qu'on ne connaît pas (faite à la main, ou la nôtre retouchée) ⇒ `a_verifier` :
     jamais renvoyée, l'écran demande à l'agent de regarder la fiche avant de la recréer ;
   - absente d'une réponse complète ⇒ `echec` (renvoyée), mais **seulement 15 minutes après
     l'envoi perdu** : ORTHOP peut enregistrer une ITV après avoir laissé tomber la réponse ; avant,
     la ligne reste `incertain` et sera relue ;
   - la lecture elle-même échoue ⇒ la ligne reste `incertain`.
   On ne filtre **pas** sur le créateur (`CodeUserCreation`) : sa valeur réelle n'est connue
   qu'après l'essai d'écriture.
4. **Prendre.** Réserver au plus **10** lignes `a_creer` ou `echec` (dernier essai il y a plus de
   5 minutes, moins de 5 tentatives) en les passant à `en_cours`, `tentatives + 1`, dans une seule
   requête (`UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED) RETURNING`). Deux passages qui
   se chevauchent ne prennent donc jamais la même ligne.
5. **Créer, une à la fois** (`batchSize: 1`) : `SaveItv`, délai 30 s, `Accept-Encoding: identity`.
   - la réponse porte un `CodeIntervention` **non nul** → `creee`, `numero_itv` (même accompagné d'un
     avertissement : l'ITV existe) ; un code 0 n'est pas un numéro (l'entier par défaut de WCF) ;
   - la réponse est une erreur explicite d'ORTHOP (`Fault`, `HasError`) → `echec`, avec le message ;
   - **pas de réponse** (délai dépassé, coupure) → `incertain` : on ne sait pas si l'ITV existe,
     l'étape 3 tranchera au passage suivant. **On ne renvoie jamais sans avoir vérifié.**
6. **Abandonner.** Une ligne à 5 tentatives sans succès passe à `abandon`. Une ligne restée
   `en_cours` plus de 10 minutes (exécution interrompue) passe à `incertain`.

**Un seul passage parle à ORTHOP à la fois.** Le passage prend un **bail** (réglage
`itv_equipe_bail` : l'exécution qui le tient, son dernier signe de vie), libre ou abandonné depuis
45 secondes, et le renouvelle à chaque réponse écrite (un appel ORTHOP dure 30 s au plus). Un
passage sans bail découvre les notes mais ne relit ni ne crée rien : deux passages qui se
chevauchent (ORTHOP lent) ne peuvent pas relire et renvoyer la même ITV.

**Mail de fin de journée** (18h30, même workflow) : envoyé à `alerte_destinataire` **seulement**
s'il existe des ITV `abandon` ou `a_verifier` non cochées « Notée à la main », ou des ITV en attente depuis plus de 30 minutes. Il liste l'agent,
la maman, le texte et l'erreur. Rien quand tout va bien.

**Réglages** (table `reglages`, réservés à l'admin, sans `module`) :

| Clé | Type | Défaut | Rôle |
|---|---|---|---|
| `itv_equipe` | `oui_non` | `non` | l'interrupteur, réglé par l'admin |
| `itv_equipe_depuis` | `memoire` | vide | écrit **par le workflow seulement** (étape 1), jamais à la main : l'heure du dernier allumage |
| `itv_equipe_bail` | `memoire` | libre | écrit **par le workflow seulement** : le passage qui parle à ORTHOP |

**Couper, c'est revenir à la main.** Interrupteur à `non` : l'écran redevient celui d'aujourd'hui
pour tout le monde, l'équipe recrée ses ITV à la main, et les notes validées pendant la coupure ne
seront **pas** rattrapées au rallumage (sinon doublons). Les lignes déjà en attente dans
`relance_itv` au moment de la coupure passent à `abandon` (rien n'est parti), ou à `a_verifier` pour
une incertaine (elle existe peut-être). On ne désactive le workflow qu'**après** ce ménage
(`deployer.cjs desactiver` le vérifie).

**Le compte ORTHOP.** Le même que l'extraction et que le chatbot (`Origine 3CE_TLE`, `Username
LMB_3CE`, `CodeUsr TLE`) : le chatbot crée déjà des ITV en production avec lui, il a donc le droit
d'écrire. Le mot de passe n'est écrit dans aucun fichier du dépôt : le script de déploiement le
recopie, au moment de déployer, depuis un nœud SOAP du workflow d'extraction déjà en place
(`HWskBUH5Gi1wtgd5`), et les sources portent un texte de remplacement.

**Règles de la maison à respecter** :

- **Aucun `$` ne doit atteindre un nœud Postgres** : toute valeur passe par `q()`
  (`Automation/n8n/appels-equipe/auth-action.js`), et les essais refusent un SQL qui en contient.
- Pas de nœud `If` : les branches se décident dans des nœuds Code (`return []`).
- Les identifiants ORTHOP ne sont jamais affichés ni écrits dans un fichier du dépôt.
- Charge sur ORTHOP : une requête à la fois, au plus 10 ITV par minute (le pic mesuré est de
  247 notes sur une journée).

## L'essai d'écriture (avant toute mise en service)

`SaveItv` écrit dans l'ORTHOP de production : il n'y a pas d'environnement de test. Donc :

- Tant que l'essai n'est pas fait, tout se prouve **hors ORTHOP** : le XML produit est comparé à
  une référence, les requêtes sont jouées en transaction annulée, le nœud `SaveItv` n'est jamais
  appelé par un test.
- **L'essai réel se fait sur une fiche fictive fournie par l'utilisateur, avec son accord explicite
  pour chaque envoi, une ITV à la fois.**

Ce que l'essai doit établir :

1. ORTHOP accepte la création directe en `T` avec `Achieved=true`, `EndedState=true` et `DateRea`.
   Sinon : créer en `AF` comme le chatbot ne suffit pas (l'ITV resterait « à faire ») — il faudra
   revenir vers l'utilisateur avant d'aller plus loin.
2. La réponse porte bien un `CodeIntervention`.
3. Relue par `FindItvs`, l'ITV a la même forme qu'une ITV manuelle, et la recherche de l'étape 3
   (type + jour + intervenant, puis lien client et texte) la retrouve.
4. Ce que l'écran ORTHOP affiche en « créé par », et si le lien `dossier` est accepté sur un
   dossier clos.
5. Les accents et l'apostrophe du commentaire ressortent intacts.

### Résultat de l'essai direct du 14/12/2026 (accord de l'utilisateur, fiche fictive 170826)

Un seul `SaveItv` (`n8n/itv-equipe/essai-ecriture.cjs`, intervenant 196, dossier 242392 « Facturé »),
puis une relecture `FindItvs` filtrée par fiche. Intervention créée : **n° 414895**.

1. **État `T` accepté** : relue `CodeEtat T`, `Achieved true`, `EndedState true`, libellé « Terminé »,
   type « RELANCE DOCUMENTS MANQUANTS », `DateRea` = `DHPrev` = le jour à 00:00.
2. ⚠️ **La réponse NE porte PAS de `CodeIntervention`** : elle rend l'intervention enregistrée,
   son numéro dans son propre `Numero` (chaque lien en porte un à 0). La première lecture l'a
   donc jugée « incertaine » — et la relecture l'a retrouvée aussitôt, ce qui a éprouvé ce filet en
   vrai. `lireReponseSaveItv` lit désormais ce `Numero` (sous-listes retirées) ; rejouée sur la
   vraie réponse : « créée n° 414895 ».
3. Relue par `FindItvs` (type, intervenant, fiche, veille → lendemain) et retrouvée par
   `trouverItv` : complète, aucune autre ITV, texte identique.
4. `CodeUserCreation` relu : `TLE` ; ce que l'écran ORTHOP affiche en « créé par » reste à regarder
   par l'utilisateur. **Le lien vers le dossier facturé est accepté.**
5. **Texte de 1 043 caractères identique à l'envoi** (commentaire de 1 000, le maximum de « Mes
   appels »), accents, `'`, `’`, `& < > « » "` compris : aucune troncature.
   Confirmé à l'écran ORTHOP par l'utilisateur (champ Commentaire) : tout s'affiche tel quel, jusqu'à
   « … texte de remplissage po - Haja » (la coupure « po » est la nôtre, à 1 000 caractères).
6. **`DateCreation` enregistrée à l'heure de Paris** (14:42:41 pour un envoi à 13:42:41 UTC) : la
   fenêtre de relecture (veille → lendemain) la couvre.

## La mise en service, dans l'ordre

1. L'essai d'écriture (accord de l'utilisateur).
2. La migration : `relance_itv`, les deux colonnes de `users` (**vides pour tout le monde**), les
   deux réglages (`itv_equipe = non`).
3. Le workflow `EL - ITV Equipe`, activé mais sans effet (interrupteur à « non »).
4. Le serveur de « Mes appels » (seule l'action de lecture `etat` change), puis le front. Tant que
   personne n'est activé, l'écran est celui d'aujourd'hui pour tout le monde.
5. Le mode opératoire (vraies captures) remis à l'équipe.
6. **Toute l'équipe le même matin, avant le premier appel** (décision de l'utilisateur, 14/12). La
   veille, l'équipe est prévenue : « à partir de demain matin, vous ne créez plus vos `REL DM` à la
   main ». Le matin, avant l'ouverture de la file : les sept codes et `orthop_itv_depuis = NOW()`
   sont posés, puis `itv_equipe = oui`.
7. **Cette première journée est la journée d'essai.** On relit dans ORTHOP la première ITV de
   chaque agent dès qu'elle est créée, puis par sondage dans la journée. Au moindre défaut :
   `itv_equipe = non`, et l'équipe reprend à la main.

Annulation à tout moment : `itv_equipe = non` (plus rien ne part ; les ITV déjà créées restent ;
l'équipe reprend à la main).

## Ce qui reste au constructeur

- Le nom des fichiers et l'outillage (`Automation/n8n/itv-equipe/` : sources des nœuds, essais hors
  n8n, script de déploiement « refus si la version a changé », sur le modèle de
  `Automation/n8n/appels-equipe/`).
- La forme exacte de l'enveloppe `SaveItv` (à partir du chatbot et du WSDL
  `SWOM_Interventions.svc?singleWsdl`) et celle de la recherche `FindItvs` par lien `client`.
- Où l'écran place les phrases en un clic, et leur style (primitives de `src/ui/`).
- La requête de découverte (elle reprend la clé d'appel `CLE_APPEL` et le jour parisien `JOUR`
  d'`auth-action.js`).
- La mise à jour du mode opératoire « Mes appels » et de `Automation/CLAUDE.md`.

## Mes choix, à vérifier (l'utilisateur ne les a pas tranchés)

1. « Dès la validation » = **dans la minute**, par un workflow à part (approche 3).
2. **Le commentaire devient obligatoire dans l'écran** (pas côté serveur : `noter` n'est pas
   touché), avec des phrases en un clic ; les phrases proposées sont les miennes.
3. **Pas d'ITV pour un compte admin**, ni pour un compte pas encore activé. Un agent qui arrive
   après la mise en service est activé à part, et ses notes d'avant ne sont pas rattrapées.
4. **Pas d'ITV pour « Liste rouge » hors appel ni pour un retrait de liste** dans cette version
   (aucun de ces gestes depuis le 09/12).
5. **Une seule ITV pour une maman à deux dossiers**, sur le dossier appelé.
6. Une correction donne une ITV « CORRECTION : » ; une note revalidée à l'identique n'en donne pas.
7. La forme du texte et les libellés des résultats.
8. 5 essais au plus, puis création à la main avec la case « Notée à la main ».
9. Un mail en fin de journée seulement s'il reste des ITV non créées.
10. Couper la fonction = revenir à la main, sans rattrapage au rallumage.
