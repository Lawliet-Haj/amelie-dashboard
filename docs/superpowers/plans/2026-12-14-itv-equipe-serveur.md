# ITV ORTHOP automatique — plan 2 : la base, le workflow, le serveur, l'essai, la mise en service

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chaque note de « Mes appels » d'une agente activée devient, dans la minute, une intervention `REL DM` dans ORTHOP, et l'écran (déjà construit au plan 1) en affiche l'état.

**Architecture:** une table `relance_itv` (une ligne par appel), un workflow à part `EL - ITV Equipe` qui la remplit et la vide chaque minute (découvrir → lever le doute → prendre → créer, une requête ORTHOP à la fois), et trois champs de plus dans la lecture `etat` de « Mes appels ». L'enregistrement d'une note (`noter`) n'est pas touché. Tout le code des nœuds vit dans des fichiers testés hors n8n, assemblés par un script de déploiement « à blanc par défaut ».

**Tech Stack:** n8n (Code v2, Postgres 2.4, HTTP Request 4.2, splitInBatches v3, Schedule Trigger 1.2, Brevo), PostgreSQL `amelie_db`, API SOAP ORTHOP `SWOM_Interventions.svc`, Node (essais), React (une ligne).

**Spec:** `docs/superpowers/specs/2026-12-14-itv-equipe-design.md` — et son « contrat de `etat` » figé le 14/12. Le plan 1 (`docs/superpowers/plans/2026-12-14-itv-equipe-ecran.md`) est fait, en local.

## Global Constraints

- Local d'abord : rien n'est déployé, commité ni poussé sans le feu vert explicite de l'utilisateur.
- **`SaveItv` n'est jamais appelé par un essai.** Le seul envoi réel avant la mise en service est la tâche 7, sur une fiche fictive fournie par l'utilisateur, avec son accord pour chaque envoi.
- Sondes ORTHOP en lecture seule, une requête à la fois.
- Le mot de passe ORTHOP n'est écrit dans aucun fichier et jamais affiché : les sources portent `__MOT_DE_PASSE_ORTHOP__`, remplacé au déploiement par la valeur lue dans un workflow déjà en place.
- **Aucun `$` ne doit atteindre un nœud Postgres** : toute valeur passe par `q()` ; `tester.cjs` refuse tout SQL qui en contient (règle de `appels-equipe/tester.cjs`, fonction `jouer`).
- Pas de nœud `If` : une branche se ferme par un nœud Code qui rend `[]`.
- Un refus ou une panne ne fait jamais échouer une note : `noter` n'est pas modifié.
- `saveDataSuccessExecution: none` sur le nouveau workflow ; fuseau `Europe/Paris`.
- Charge ORTHOP : au plus 10 ITV par passage, une requête à la fois.
- Valeurs fixes : type `REL DM`, état `T`, `Achieved` et `EndedState` = `true` (booléens du WSDL), `DateRea` = `DHPrev` = jour de la note à `T00:00:00`, `Numero` -1, `CodeUserCreation` `TLE`, `SaveAvecWarning` 1, `SaveWithNoModif` 1, 5 tentatives, 5 minutes entre deux essais, `en_cours` réputé interrompu après 10 minutes, 3 jours de rattrapage.
- Endpoint : `https://g5api3.mustinformatique.fr/APIWCF/6866/SWOM_Interventions.svc`, en-têtes `Content-Type: text/xml; charset=utf-8`, `SOAPAction: http://tempuri.org/ISWOM_Interventions/SaveItv` (ou `/FindItvs`), `Accept-Encoding: identity`.

## Review Focus

1. **Réponse d'ORTHOP perdue** (délai dépassé, coupure) : la ligne passe `incertain` et n'est **jamais** renvoyée avant que `FindItvs` ait dit qu'elle n'existe pas — sinon deux ITV identiques sur la fiche.
2. **Corriger une note** : avant l'envoi → seule la dernière version part (`remplacee`) ; après l'envoi → une seule ITV `CORRECTION : ` ; revalidée à l'identique → aucune (`identique`, qui renvoie l'état et le numéro de l'ITV dupliquée).
3. **Notes d'avant le départ** (avant l'activation du compte, ou validées pendant une coupure) : jamais découvertes, sinon doublon d'une ITV faite à la main.
4. **Commentaire piégé** (`$`, apostrophe, `&`, `<`, retour à la ligne, accents) : SQL sans `$`, XML échappé, texte relu identique dans ORTHOP.
5. **Deux passages qui se chevauchent** (une minute ne suffit pas à 10 × 30 s) : une ligne n'est jamais prise deux fois (`FOR UPDATE SKIP LOCKED`, `UNIQUE (fait_par_login, fait_le)`).

## Choix faits dans ce plan (la conception ne les tranche pas)

1. **État `remplacee`** : une note corrigée alors que l'ITV de la version précédente n'est pas encore partie (`a_creer`, `echec`) remplace celle-ci ; seule la dernière version part, sans « CORRECTION : ». Jamais rendu par `etat`.
2. **`itv_equipe_depuis` est de type `memoire`**, masqué dans Paramètres : la conception dit « jamais à la main », et un réglage `texte` y serait modifiable.
3. **Couper la fonction : ce qui n'est pas parti passe en `abandon`, une `incertain` passe en `a_verifier`** (« vérifier la fiche avant de la recréer », à l'écran et dans le mail) : éteinte, la fonction ne lit plus ORTHOP et ne pourrait jamais lever le doute ; dire « créez-la à la main » ferait un doublon si elle existe. (Revu après la relecture finale.)
4. **Le mail de 18h30 liste aussi les `non_concernee`** (fiche ORTHOP absente) non cochées « Notée à la main » : comme les abandons, elles sont à créer à la main.
5. **Le passage part à la seconde 10** de chaque minute, pour ne pas croiser les tournées d'appels (secondes 0, 20, 40).
6. **Lever le doute lit UNE réponse FindItvs filtrée par fiche** (`EntitesLiees` client, éprouvé le 14/12 : seules les ITV de la fiche reviennent, `PageNum` 1 = la première page). Réponse incomplète ou autre ITV inconnue de l'agente sur la fiche → `a_verifier` ; absente → `echec` seulement 15 min après l'envoi perdu. Un **bail** (`itv_equipe_bail`) fait qu'un seul passage parle à ORTHOP. (Remplace « 4 pages de 50 », après la relecture finale.)
7. **Le mot de passe est relu dans l'extraction et dans la sonde**, et le déploiement refuse s'ils diffèrent.
8. **L'essai d'écriture se fait au nom de l'intervenant 196** (Haja), sauf avis contraire, sur la fiche fictive.

---

### Task 1: Le texte de l'ITV et les messages SOAP (fonctions pures)

**Files:**
- Create: `Automation/n8n/itv-equipe/noeuds/_itv.js`
- Create: `Automation/n8n/itv-equipe/tester.cjs`

**Interfaces:**
- Produces (dans `_itv.js`, sans `require` ni `module` : le fichier est concaténé en tête des nœuds Code, et `tester.cjs` le charge par `new Function(code + '\nreturn { … };')`) :
  - `texteItv(n: { jour: string /*AAAA-MM-JJ*/, jour_parcours: number|null, date_echeance: string, resultat: string, date_resultat: string|null, commentaire: string|null, fait_par: string, sans_appel: boolean }): string` — le texte SANS préfixe `CORRECTION : `.
  - `xmlEchappe(s: string): string`
  - `enveloppeSaveItv(p: { motDePasse: string, intervenant: string, jour: string, texte: string, benef: string, dossier: string|null }): string`
  - `lireReponseSaveItv(r: { corps: string|null, erreur: string|null }): IssueSaveItv` où `IssueSaveItv = { etat: 'creee'|'echec'|'incertain', numero: string|null, erreur: string|null }`
  - `enveloppeFindItvs(p: { motDePasse: string, intervenant: string, benef: string, jourDebut: string, jourFin: string }): string` (revu après la relecture finale : filtrée par fiche, une page)
  - `trouverItv(corps: string|null, p: { benef: string, texte: string, connus?: string[]|string }): { lu: boolean, numero: string|null, complet: boolean, autres: number }` (revu après la relecture finale)

- [ ] **Step 1: Écrire les essais** dans `tester.cjs` (même forme que `appels-equipe/tester.cjs` : `attendre(nom, fn, verif)`, `echecs`, code de sortie). Assertions exactes :
  - `texteItv({jour:'2026-12-14', jour_parcours:7, resultat:'messagerie', commentaire:'msg vocal laissé', fait_par:'Omar ELTAIEF', …})` === `14/12/2026 : Rel J+7 : Messagerie - msg vocal laissé - Omar`
  - rdv J+12, date `2026-12-18`, « RDV sage-femme, envoie le soir même », Wafa === `14/12/2026 : Rel J+12 : Jointe, RDV médical le 18/12/2026 - RDV sage-femme, envoie le soir même - Wafa`
  - `ordonnance_recue`, `sans_appel: true`, J+5, Yasmine === `14/12/2026 : Rel J+5 (sans appel) : Ordonnance reçue - reçue par mail ce matin - Yasmine`
  - commentaire vide ou `null` === `14/12/2026 : Rel J+7 : Messagerie - Omar`
  - `jointe_envoie` avec date `2026-12-18` → contient `Jointe, va envoyer l'ordonnance avant le 18/12 - `
  - `promesse` → `Jointe, promesse de paiement pour le 18/12/2026` ; `refus` → `Refus - liste rouge` ; `numero_invalide` → `Numéro invalide ou bloqué` ; `jointe_deja` → `Jointe, dit avoir déjà envoyé l'ordonnance` ; `pas_de_reponse` → `Pas de réponse`
  - `jour_parcours: null`, `date_echeance: '2026-12-08'` → `Rel J+7` ; `jour_parcours: 31` → `Rel dossier ancien (J+31)`
  - commentaire `"ligne 1\nligne 2  "` → `… - ligne 1 ligne 2 - …` (blancs et retours à la ligne ramenés à une espace)
  - `xmlEchappe("a & b <c> l'x")` === `a &amp; b &lt;c&gt; l'x`
  - `enveloppeSaveItv({motDePasse:'MDP-ESSAI', intervenant:'184', jour:'2026-12-14', texte:'A & B', benef:'151943', dossier:'249183'})` contient : `<mob3:CodeType>REL DM</mob3:CodeType>`, `<mob3:CodeEtat>T</mob3:CodeEtat>`, `<mob3:Achieved>true</mob3:Achieved>`, `<mob3:EndedState>true</mob3:EndedState>`, `<mob3:DateRea>2026-12-14T00:00:00</mob3:DateRea>`, `<mob3:DHPrev>2026-12-14T00:00:00</mob3:DHPrev>`, `<mob3:CodeIntervenant>184</mob3:CodeIntervenant>`, `<mob3:CodeUserCreation>TLE</mob3:CodeUserCreation>`, `<mob3:Numero>-1</mob3:Numero>`, `<mob3:Commentaire>A &amp; B</mob3:Commentaire>`, un `Lien` `client`/`151943` et un `Lien` `dossier`/`249183` ; `MDP-ESSAI` exactement une fois.
  - `dossier: null` ou non numérique → aucun `Lien` `dossier` ; `benef` ou `intervenant` non numérique → l'appel lève une erreur (jamais d'ITV sur une fiche douteuse).
  - `lireReponseSaveItv({corps:'…<a:CodeIntervention>1234567</a:CodeIntervention>…'})` → `{etat:'creee', numero:'1234567'}` ; `<faultstring>Boom</faultstring>` → `echec`, erreur `Boom` ; `<a:HasError>true</a:HasError>…<a:Message>Dossier clos</a:Message>` → `echec`, erreur `Dossier clos` ; `{erreur:'timeout of 30000ms exceeded'}`, `{erreur:'ECONNRESET'}`, `{corps:''}`, `{corps:'<ok/>'}` (200 sans code ni erreur) → `incertain`.
  - `trouverItv` sur un XML synthétique de deux `<a:Intervention>` (chacune avec son `EntitesLiees`, dont chaque `Lien` a aussi un `<a:Numero>`) : client `151943` + commentaire exact → le `Numero` **de l'intervention**, pas celui du lien ; autre client ou texte différent d'un caractère → `numero: null, lu: true` ; commentaire reçu échappé (`A &amp; B`) comparé au texte `A & B` → trouvé ; `<faultstring>` ou corps vide → `lu: false` ; 50 interventions → `plein: true`.
  - `enveloppeFindItvs({…, intervenant:'184', jour:'2026-12-14', page:2})` contient `<dto:CodesTypes><arr:string>REL DM</arr:string></dto:CodesTypes>`, `<dto:CodesIntervenants><arr:int>184</arr:int></dto:CodesIntervenants>`, `<dto:DateCreationDebut>2026-12-14T00:00:00</dto:DateCreationDebut>`, `<dto:DateCreationFin>2026-12-14T23:59:59</dto:DateCreationFin>`, `<dto:PageNum>2</dto:PageNum><dto:PageSize>50</dto:PageSize>`.

- [ ] **Step 2: Lancer, constater l'échec**
  Run: `node Automation/n8n/itv-equipe/tester.cjs`
  Expected: erreur de lecture de `noeuds/_itv.js` (fichier absent).

- [ ] **Step 3: Écrire `_itv.js`.** Enveloppe `SaveItv` : celle du chatbot (`chatbot-v0-signature/backend/src/services/must_soap.py`, lignes 1365-1456 : espaces de noms `mob`/`mob1`/`mob2`/`mob3`, paramètre `parametre1101`, dates à `0001-01-01T00:00:00`, champs `xsi:nil`), avec les valeurs fixes des Global Constraints, `ChampsLibres` vide, `Cout` 0, sans destinataires, `Objet` nil. Enveloppe `FindItvs` : celle de la sonde `scratchpad/wsdl-itv/sonde-itv.cjs` (paramètre `parametre1102`, `SearchMode FULL`). Lecture des réponses par expressions régulières sur des blocs découpés (même méthode que `Filtre ToRenew` de l'extraction), sans dépendance.

- [ ] **Step 4: Relancer**
  Run: `node Automation/n8n/itv-equipe/tester.cjs`
  Expected: tous les essais `OK`, code de sortie 0.

### Task 2: La migration

**Files:**
- Create: `Automation/n8n/itv-equipe/table.sql`
- Create: `Automation/n8n/itv-equipe/essai-base.cjs` (joue un SQL dans `BEGIN … ROLLBACK` par `ssh hostinger "docker exec -i postgres-amelie psql -v ON_ERROR_STOP=1 -U amelie -d amelie_db"`, comme `appels-equipe/lancer-essai-base.ps1`, puis vérifie hors transaction que `relance_itv` est absente)

**Interfaces:**
- Produces : table `relance_itv` (celle de la conception, plus `duplique_id INTEGER REFERENCES relance_itv(id) ON DELETE SET NULL` et l'état `remplacee` — jamais rendu par `etat`) ; `users.orthop_intervenant VARCHAR(10)`, `users.orthop_itv_depuis TIMESTAMP` (sans fuseau, UTC comme `fait_le`) ; réglages `itv_equipe` (`oui_non`, valeur `non`, `module` NULL, rang 40, libellé « Interventions ORTHOP automatiques (REL DM) ») et `itv_equipe_depuis` (type **`memoire`**, valeur NULL, rang 41).

- [ ] **Step 1: Écrire l'essai de base** : `table.sql` joué **deux fois** dans la même transaction (idempotence : `IF NOT EXISTS`, `ON CONFLICT (cle) DO NOTHING`), puis contrôles : la table et ses deux index existent ; `UNIQUE (fait_par_login, fait_le)` refuse un doublon (dans un `SAVEPOINT`) ; supprimer une ligne `relances` emporte sa ligne `relance_itv` ; `itv_equipe = 'non'` ; les 13 réglages existants inchangés ; aucune valeur dans les nouvelles colonnes de `users`.
- [ ] **Step 2: Lancer sans `table.sql`** → échec attendu (`relance_itv` inconnue).
- [ ] **Step 3: Écrire `table.sql`.**
- [ ] **Step 4: Relancer** — Expected : tous les contrôles vrais, `ROLLBACK`, table absente après coup.

### Task 3: Les requêtes d'un passage (fonctions pures + essai en base)

**Files:**
- Create: `Automation/n8n/itv-equipe/noeuds/_commun.js` — `q`, `iso`, `JOUR`, **recopiés à l'identique** d'`appels-equipe/auth-action.js` (lignes 87-99) ; `tester.cjs` vérifie l'identité au caractère près.
- Create: `Automation/n8n/itv-equipe/noeuds/_requetes.js`
- Modify: `Automation/n8n/itv-equipe/tester.cjs`, `essai-base.cjs`

**Interfaces:**
- Consumes : `texteItv` (tâche 1), `q`, `iso`, `JOUR`.
- Produces (chaque fonction rend une chaîne SQL sans `$`, sauf `decider`) :
  - `sqlPassage(): string` — une seule requête, une seule ligne : `allume` (vrai seulement si `valeur = 'oui'` exactement), `depuis` (ISO) ; tient `itv_equipe_depuis` (vidée si éteint, posée à `NOW()` au format de `iso()` si allumé et vide ; relue par `(valeur)::timestamptz AT TIME ZONE 'UTC'` pour la comparer à `fait_le`) ; et le ménage, toujours : `en_cours` depuis plus de 10 min → `incertain` ; `tentatives >= 5` hors `creee`/`identique`/`non_concernee`/`remplacee`/`abandon` → `abandon` ; si éteint, `a_creer`/`echec`/`incertain` → `abandon` (erreur « Fonction coupée » ; pour `incertain` : « réponse d'ORTHOP perdue : vérifier la fiche avant de la recréer »).
  - `sqlCandidats(): string` — une ligne par **appel** (`DISTINCT ON (a.fait_par_login, a.fait_le)`, dossier appelé = `appele_le` non nul d'abord, puis `date_echeance` la plus récente) remplissant « Quelles notes donnent une ITV » : résultat noté, auteur actif `recouvrement`/`facturation` avec `orthop_intervenant SIMILAR TO '[0-9]{1,9}'` et `orthop_itv_depuis` non nul, `fait_le >= orthop_itv_depuis`, `fait_le >= itv_equipe_depuis`, `fait_le >= NOW() - INTERVAL '3 days'`, absent de `relance_itv` ; avec, en JSON, les lignes `relance_itv` du même `relance_id` et du même `jour` (`precedents: [{id, etat, texte}]`).
  - `decider(c): { etat: 'a_creer'|'identique'|'non_concernee', texte: string, duplique_id: number|null, remplacer: number[] }` — règles : fiche (`orthop_benef`) pas faite de 1 à 12 chiffres → `non_concernee` ; les précédents `a_creer`/`echec` sont **remplacés** ; si un précédent `creee`/`en_cours`/`incertain` (le plus récent) a le même texte sans préfixe → `identique` (`duplique_id`) ; s'il en existe un au texte différent → `a_creer` avec `CORRECTION : ` en tête ; sinon `a_creer`.
  - `sqlDecouverte(candidats): string` — `UPDATE … SET etat = 'remplacee'` des ids à remplacer (seulement s'ils sont encore `a_creer`/`echec`) et `INSERT … ON CONFLICT (fait_par_login, fait_le) DO NOTHING`, dans une requête ; `SELECT 0 AS rien` si rien.
  - `sqlPrendre(): string` — la requête de l'étape 4 de la conception (`LIMIT 10`, `FOR UPDATE SKIP LOCKED`, `RETURNING` id, intervenant, jour, texte, orthop_benef, orthop_dossier).
  - `sqlResultat(id: number, issue: IssueSaveItv)` ; `sqlIncertains()` (au plus 10, les plus anciennes ; rend aussi `jour_essai`, le jour parisien de `essai_le` : c'est la date de **création** cherchée dans ORTHOP, pas celle de la note) ; `sqlLeverDoute(id: number, r: { lu: boolean, numero: string|null })` (`lu` faux → reste `incertain` ; numéro → `creee` ; sinon → `echec`, renvoyée au passage suivant) ; `sqlBilan()` — les `abandon` et `non_concernee` du jour dont l'appel n'est pas coché « Notée à la main » (`relance_appels_equipe.orthop_le`), les lignes en attente depuis plus de 30 min, et `alerte_destinataire`.

- [ ] **Step 1: Essais hors n8n** (`tester.cjs`) : `_commun.js` identique à `auth-action.js` ; aucun `$` dans aucune requête produite, y compris avec un commentaire `a$'b $& $\` $$ c` ; `sqlPassage` compare `= 'oui'` (et non `LOWER`, ni `<> 'non'`) ; les six cas de `decider` (sans fiche, premier envoi, identique à une `creee`, différent d'une `creee` → `CORRECTION : `, précédent `echec` remplacé sans préfixe, précédent `remplacee` ignoré).
- [ ] **Step 2: Essai en base** (`essai-base.cjs`, transaction annulée, données créées dans la transaction : deux dossiers fictifs `relances` d'une même fiche, comptes `users` fictifs) : note d'avant `orthop_itv_depuis` et note d'avant `itv_equipe_depuis` → non candidates ; compte admin, compte sans code, compte inactif → non candidats ; maman à deux dossiers → une seule ligne, sur le dossier appelé ; note de plus de 3 jours → non candidate ; découverte rejouée → aucun doublon ; `sqlPrendre` deux fois de suite → 10 puis les suivantes, jamais deux fois la même ; `echec` essayé il y a 2 min → pas repris ; 5 tentatives → `abandon` ; `en_cours` vieux de 11 min → `incertain` ; interrupteur à `non` → `itv_equipe_depuis` vidé, attentes → `abandon`, et `allume` faux ; interrupteur à `oui` deux passages de suite → `itv_equipe_depuis` posé une fois.
- [ ] **Step 3: Lancer les deux, constater l'échec** (fonctions absentes).
- [ ] **Step 4: Écrire `_commun.js` et `_requetes.js`.**
- [ ] **Step 5: Relancer** — Expected : tout `OK` ; en base, `ROLLBACK` et aucune ligne restante.

### Task 4: Le workflow `EL - ITV Equipe`

**Files:**
- Create: `Automation/n8n/itv-equipe/noeuds/passage.js`, `decouvrir.js`, `incertains.js`, `preparer-recherche.js`, `lever-doute.js`, `preparer-saveitv.js`, `lire-reponse.js`, `bilan.js`
- Create: `Automation/n8n/itv-equipe/deployer.cjs` — `json | creer | activer <id> | desactiver <id> | verifier <id>`, à blanc sans `--go` ; clé d'API lue comme dans `sortie-orthop/deployer.cjs` ; `json` écrit `apres/workflow.json` **avec** `__MOT_DE_PASSE_ORTHOP__` ; `creer` y substitue le mot de passe lu (expression `<par:Password>([^<]+)<`) dans le workflow d'extraction `HWskBUH5Gi1wtgd5` et dans la sonde `P7o3WbN0vg5AIG3W`, refuse s'il ne trouve aucune valeur ou plusieurs valeurs différentes, crée le workflow **désactivé**, relit et compare chaque nœud Code à sa source (mot de passe remis en `__MOT_DE_PASSE_ORTHOP__` avant comparaison) ; ne l'affiche jamais.
- Create: `Automation/n8n/itv-equipe/.gitignore` (`apres/`)
- Modify: `Automation/n8n/itv-equipe/tester.cjs`

**Interfaces:**
- Consumes : tâches 1 et 3. Chaque nœud Code = `_commun.js` + `_itv.js` + `_requetes.js` + son fichier.
- Produces : workflow « EL - ITV Equipe », deux déclencheurs :
  - `Chaque minute` (`10 * * * * *`, à la seconde 10 : les tournées d'appels partent aux secondes 0, 20 et 40) → `Passage` (SQL) → `PG Passage` → `Decouvrir` (rend `[]` si `allume` est faux ; sinon une requête de candidats) → `PG Candidats` → `Decider` (une requête, ou `SELECT 0`) → `PG Decouverte` → deux branches, dans cet ordre :
    - `Incertains` (SQL) → `PG Incertains` → `Preparer Recherche` (`[]` si aucune ; sinon un élément par ligne et par page, 4 pages au plus) → `Boucle Recherche` (splitInBatches v3, taille 1) → `FindItvs` (HTTP, 30 s) → `Lever Doute` (attend toutes les pages d'une ligne ; une page `plein` sans trouver → page suivante ; page non lue → ligne laissée `incertain`) → `PG Lever Doute` → retour à la boucle ;
    - `Prendre` (SQL) → `PG Prendre` (aucune ligne → la branche s'arrête) → `Preparer SaveItv` → `Boucle Creer` (taille 1) → `SaveItv` (HTTP, 30 s) → `Lire Reponse` (`lireReponseSaveItv`, puis `sqlResultat`) → `PG Resultat` → retour à la boucle.
  - `Bilan 18h30` (`0 30 18 * * *`) → `PG Bilan` → `Bilan` (`[]` s'il n'y a rien) → `Mail` (Brevo, `sendInBlueApi` `JoHD3sabKXtuqjX9`, expéditeur `notifications@tire-lait-express.fr`, destinataire `={{ $json.destinataire }}`).
  - Nœuds HTTP : `onError: continueRegularOutput`, `alwaysOutputData: true`, `neverError: true`, **sans** forcer `responseFormat` ; nœuds Postgres : `query: '={{ $json.sql }}'`, credential `FryGvfdX7QdAiH0o`. Une note (sticky) reprend le rôle et les pièges.

- [ ] **Step 1: Essais** (`tester.cjs`) sur `deployer.cjs json` : aucun nœud `n8n-nodes-base.if` ; tout nœud Postgres lit `$json.sql` ; aucun nœud Code ne contient le vrai mot de passe ni `SaveItv` hors de `_itv.js` ; `settings` = `saveDataSuccessExecution: none`, `timezone: Europe/Paris` ; les deux crons valent exactement les expressions ci-dessus. Puis la chaîne jouée hors n8n avec de fausses réponses HTTP : SaveItv `creee` / délai dépassé / `Fault` → `sqlResultat` attendu ; FindItvs trouvé page 2 / non lu / pas trouvé → `sqlLeverDoute` attendu ; `Decouvrir` rend `[]` quand `allume` est faux.
- [ ] **Step 2: Lancer, constater l'échec.**
- [ ] **Step 3: Écrire les nœuds et `deployer.cjs`.**
- [ ] **Step 4: Relancer** — Expected : tout `OK` ; `node deployer.cjs creer` (sans `--go`) annonce le nombre de nœuds et « à blanc ».

### Task 5: La lecture `etat` de « Mes appels »

**Files:**
- Modify: `Automation/n8n/appels-equipe/auth-action.js` (action `etat`, lignes 313-363)
- Modify: `Automation/n8n/appels-equipe/format.js` (action `etat`, lignes 11-16)
- Modify: `Automation/n8n/appels-equipe/tester.cjs`
- Create: `Automation/n8n/appels-equipe/sonde-etat.js` (même forme que `sonde-noter.js`, lancée dans le conteneur n8n, lecture seule)

⚠️ À déployer **après** la migration (tâche 8, étape 1) : la requête lit `relance_itv` et les nouvelles colonnes de `users` ; déployée avant, `etat` tomberait et « Mes appels » avec.

**Interfaces:**
- Produces (contrat de la conception, consommé par `src/lib/appelsEquipeApi.ts` et `src/lib/itvEquipe.ts`) : `itv_allumee: boolean` (`itv_equipe = 'oui'`) ; `itv_active: boolean` (allumée, et compte de l'appelant actif, rôle `recouvrement`/`facturation`, code intervenant et `orthop_itv_depuis` posés) ; `itv_depuis: string|null` (ISO par `iso()`, le plus tardif de `itv_equipe_depuis` et `orthop_itv_depuis`, seulement si `itv_active`) ; `itvs: { [relance_id]: { etat, numero_itv, erreur, tentatives, maj_le, fait_le } }` — la dernière ligne du jour par dossier (`remplacee` exclue), dates par `iso()` ; pour une `identique` dont la ligne dupliquée existe : l'`etat`, le `numero_itv`, l'`erreur`, les `tentatives` et le `maj_le` **de la dupliquée**, avec le `fait_le` de l'`identique`.

- [ ] **Step 1: Essais** (`tester.cjs`) : la requête `etat` contient les quatre champs et pas de `$` ; `format.js` les rend (`itvs` par défaut `{}`, booléens par défaut `false`, `itv_depuis` par défaut `null`). Essai en base (transaction annulée, avec `table.sql` en tête) : `identique` rendue avec l'état et le numéro de sa dupliquée ; `remplacee` jamais rendue ; deux lignes du jour pour un dossier → la plus récente ; `fait_le` au format `AAAA-MM-JJTHH:MM:SSZ` ; `itv_active` faux pour un admin, vrai pour une agente activée quand `itv_equipe = 'oui'`.
- [ ] **Step 2: Lancer, constater l'échec.**
- [ ] **Step 3: Modifier `auth-action.js` et `format.js`.**
- [ ] **Step 4: Relancer** — Expected : `tester.cjs` tout `OK` (les essais existants compris), essai en base vrai.

### Task 6: L'écran Paramètres ne montre pas la mémoire du workflow

**Files:**
- Modify: `dashboard/src/views/ParametresView.tsx:66`

- [ ] **Step 1:** `valeurs` exclut aussi `type === 'memoire'` (l'heure d'allumage est écrite par le workflow seul ; l'interrupteur `itv_equipe`, lui, s'affiche comme les autres `oui_non`, réservé à l'admin puisque sans `module`).
- [ ] **Step 2:** `npx tsc -b`, `npx eslint src/views/ParametresView.tsx`, `npm run build` — Expected : 0 erreur.

### Task 7: L'essai d'écriture, PAR LE WORKFLOW (⚠️ écrit dans l'ORTHOP de production)

Revu après la relecture finale : l'essai passe par le workflow lui-même (nœud HTTP, mot de passe posé, `$()` dans les boucles), pas par un script à côté — sinon la vraie chaîne ne serait exercée qu'une fois devant l'équipe. **Prérequis :** tâche 8, étapes 1 et 2 faites (migration, workflow créé et actif, interrupteur à `non`).

**Files:**
- Create: `Automation/n8n/itv-equipe/essai-ecriture.cjs` — `<fiche> [--dossier N] [--go] [--relecture --go] [--nettoyer --go]`. Pose en base un compte d'essai `essai-itv-haja` (rôle `recouvrement`, intervenant 196, `orthop_itv_depuis = NOW()`), un dossier d'essai sur la fiche fictive et UNE note (commentaire de 1000 caractères avec `& < ’`, accents, apostrophe : `ESSAI TECHNIQUE - ne pas tenir compte …`), met `itv_equipe` à `oui` le temps d'UN passage, puis à `non`, et relit `relance_itv`. Personne d'autre n'a de code intervenant : seule la note d'essai peut partir. `--relecture` : répétition de la relecture DANS n8n, sans aucune écriture dans ORTHOP — deux lignes `incertain` (le texte de l'ITV créée → attendu `creee` avec le même numéro ; un texte absent, `tentatives = 5`, envoi il y a 20 min → attendu `echec` puis `abandon`, jamais renvoyé). `--nettoyer` : retire les lignes d'essai de la base (l'ITV reste dans ORTHOP, à supprimer à la main).

**Prérequis bloquants :** une **fiche fictive** (et, si possible, un dossier fictif clos) fournie par l'utilisateur, et son accord explicite pour **chaque** `--go`.

- [ ] **Step 1:** à blanc, relire le plan d'essai avec l'utilisateur.
- [ ] **Step 2:** un envoi, après accord. Relever : état `T` accepté et ITV « terminée » ; `CodeIntervention` dans la réponse ; la `DateCreation` stockée par ORTHOP (UTC ou Paris) ; « créé par » affiché dans l'écran ORTHOP (à demander à l'utilisateur) et lien `dossier` sur un dossier clos ; texte de 1000 caractères, `& < ’`, accents et apostrophe intacts.
- [ ] **Step 3:** `--relecture --go`, après accord : les deux verdicts attendus, relus dans les exécutions (nœuds HTTP exécutés : FindItvs seulement).
- [ ] **Step 4:** `--nettoyer --go` ; consigner le résultat dans la conception. **Si l'état `T` est refusé : s'arrêter et revenir vers l'utilisateur** (créer en `AF` laisserait l'ITV « à faire »).

### Task 8: La mise en service (chaque étape après accord de l'utilisateur)

**Files:**
- Create: `Automation/n8n/itv-equipe/activer-equipe.cjs` — liste les comptes actifs `recouvrement`/`facturation` (identifiant, nom), propose le code de chacun d'après la table de la conception (Samah 120, Manel 119, Omar 184, Wafa 288, Wided 287, Yasmine 212, Imen 318), et avec `--go` pose `orthop_intervenant` et `orthop_itv_depuis = NOW()` **en une requête**, par identifiant ; `--annuler --go` les vide.
- Create: `Automation/n8n/itv-equipe/suivi.cjs` — l'état de `relance_itv` du jour (par agente et par état), sans nom de patiente.
- Modify: `Automation/CLAUDE.md` (tableau des workflows + section), `dashboard/public/docs/` (mode op déplacé), mémoire.

- [ ] **Step 0 (ajouté le 14/12) :** le front AVANT la migration (commit des plans 1 et 2, push sur `main`, `update-dashboard`) : l'écran en production montrerait sinon `itv_equipe_depuis` et `itv_equipe_bail` (type `memoire`, qu'il ne connaît pas) comme des champs texte modifiables dans Paramètres. Sans `itv_active` du serveur, le nouvel écran est celui d'aujourd'hui (l'étape 4 n'a alors plus de front à pousser).
- [ ] **Step 1:** migration (`table.sql`, avec `-v ON_ERROR_STOP=1`), puis relecture des colonnes et des réglages.
- [ ] **Step 2:** `deployer.cjs creer --go`, `verifier`, puis `activer --go` : l'interrupteur est à `non`, le workflow tourne sans rien faire. Relire une exécution (aucune ne doit échouer, aucun nœud HTTP exécuté).
- [ ] **Step 3:** `etat` : `creer-workflow.cjs extraire jOIscn1sZFE4RQJD <dossier-avant>`, puis `deployer`, `verifier`, `sonde-etat.js` (attendu : `itv_allumee: false`, `itv_active: false`, `itvs: {}`).
- [ ] **Step 4:** front : commit des plans 1 et 2 (écran, Paramètres), push sur `main`, `update-dashboard`. Sans `itv_active`, l'écran reste celui d'aujourd'hui.
- [ ] **Step 5:** la veille : mode op dans `public/docs/`, équipe prévenue (« à partir de demain matin, vous ne créez plus vos REL DM à la main »).
- [ ] **Step 6:** le matin, avant le premier appel : `activer-equipe.cjs --go`, puis `itv_equipe = oui` dans Paramètres. Relire dans ORTHOP la première ITV de chaque agente (`suivi.cjs` + `FindItvs`), puis par sondage. Au moindre défaut : `itv_equipe = non`, l'équipe reprend à la main.

Annulation à tout moment : `itv_equipe = non`. Retour arrière complet : `deployer.cjs desactiver` (refusé tant que l'interrupteur n'est pas à `non` et la file vide : attendre le passage qui suit la coupure), `creer-workflow.cjs deployer` avec les fichiers d'avant, `activer-equipe.cjs --annuler --go` ; la table peut rester.
