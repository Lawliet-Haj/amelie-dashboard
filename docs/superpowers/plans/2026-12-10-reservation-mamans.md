# Réserver ses mamans — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** chaque agente réserve ses mamans (J+4 → J+29) avant de commencer ; « Patiente suivante » ne lui propose jamais celles d'une autre ; l'équipe voit et se partage les non réservées.

**Architecture :** une table `relance_reservations` (une ligne par fiche ORTHOP `orthop_benef`) ; trois actions de plus (`reserver`, `rendre`, `reattribuer`) et deux champs de plus dans `etat` sur le workflow existant `EL - Dashboard Appels Equipe` (`jOIscn1sZFE4RQJD`) ; `noter` réserve d'office une fiche libre. Côté écran, la logique pure vit dans `src/lib/appelsEquipe.ts`, le client dans `src/lib/appelsEquipeApi.ts`, l'affichage dans `src/views/AppelsEquipe.tsx` et une nouvelle fenêtre `src/views/ReserverMamans.tsx`. Le relais d'une absente vit dans le navigateur, pour la journée.

**Tech Stack :** React 19 + TypeScript (Vite), n8n (nœuds Code + Postgres), PostgreSQL `amelie_db`, `npx tsx` pour les essais hors navigateur.

**Spec :** `docs/superpowers/specs/2026-12-10-reservation-mamans-design.md` (à lire avec ce plan).

## Global Constraints

- Local d'abord : **aucun commit, push, déploiement n8n ni écriture en base de production** sans le feu vert explicite de l'utilisateur ; jamais entre 12h30 et 15h05 (tournée d'appels).
- Essais en base : uniquement en `BEGIN; … ROLLBACK;` ou sur des identifiants inexistants. Aucune donnée patiente (nom, numéro) dans une sortie d'essai, une capture ou un document.
- Serveur : l'auteur vient **du jeton** (`par`, `login`), jamais du corps ; toute valeur entre dans le SQL validée (`/^[0-9]{1,12}$/` pour un `orthop_benef`, `^[A-Za-z0-9._@-]{1,64}$` pour un login) ou échappée par `q()` ; pas de nœud `If` ; un refus métier sort par `Respond` avec `{ ok: false, raison, erreur }`, jamais par un `throw`.
- Au plus **200** fiches par appel `reserver` / `rendre` / `reattribuer` (l'écran découpe au-delà).
- La fenêtre de l'équipe : écart `jour − date_echeance` **entre 3 et 28** (J+4 → J+29), dossier encore dans le parcours = `resolu_le IS NULL AND sorti_le IS NULL AND (fin_application IS NULL OR fin_application <= jour) AND NOT COALESCE(ordonnance_deja_envoyee,false) AND COALESCE(telephone,'') <> ''`. Une seule écriture de ce prédicat côté serveur (constante `FENETRE_EQUIPE(r, j)` dans `auth-action.js`).
- Membre de l'équipe = compte `users` actif de rôle `recouvrement` ou `facturation`. Un admin ne réserve pas pour lui-même.
- Libellés : « Réserver des mamans », « Mes mamans », « Non réservées », « à vous » / « à Camille » / « non réservée », « Prendre le relais de Camille aujourd'hui », « Rendre ». Le reste de l'écran garde « patiente ».
- `src/ui/` n'écrit aucune couleur en dur ; réutiliser `Chip`, `Portal`.
- Un serveur d'avant (sans `reservations`) ne doit pas casser l'écran : pas d'étiquette, pas de filtre de réservation, comportement d'aujourd'hui.

## Review Focus

1. **Deux agentes réservent la même maman au même moment** → une seule l'obtient, l'autre lit « déjà réservée » (Task 2 : essai séquentiel des deux `reserver` dans une transaction ; Task 3 : `ON CONFLICT … WHERE` vérifié en base).
2. **Compte désactivé** → ses mamans redeviennent non réservées partout, et une autre peut les réserver (Task 2 : `etat` ignore la ligne ; Task 3 : `reserver` écrase la ligne d'un compte inactif).
3. **Renouvellement des mois plus tard** (nouvelle `date_echeance` > `echeance_ref`) → non réservée, et réservable par n'importe qui (Task 2 et Task 3).
4. **« Patiente suivante »** ne sert jamais la maman d'une autre sans relais, la sert avec relais (plusieurs agentes peuvent relayer la même), et la somme « mes mamans + celles des autres + non réservées » = la file entière pour chaque agente (Task 4 : essais `peutPiocher` et invariant sur données réelles).
5. **Une maman à plusieurs dossiers** (même fiche) → une seule réservation ; une fiche sans `orthop_benef` → simplement non réservable, sans erreur (Task 4).

---

### Task 1 : La table et la reprise des attitrées

**Files :**
- Create : `Automation/n8n/appels-equipe/table-reservations.sql`
- Create : `Automation/n8n/appels-equipe/reprise-reservations.sql`
- Create : `Automation/n8n/appels-equipe/essai-reservations-base.sql`

**Interfaces :**
- Produces : table `relance_reservations(orthop_benef VARCHAR(50) PRIMARY KEY, par VARCHAR(255) NOT NULL, par_login VARCHAR(255) NOT NULL, le TIMESTAMP NOT NULL DEFAULT NOW(), origine VARCHAR(10) NOT NULL CHECK (origine IN ('choix','appel','reprise','admin')), echeance_ref DATE NOT NULL, fin_le TIMESTAMP)` + index sur `par_login`. Timestamps en UTC sans fuseau, comme toute la base.

- [ ] **Step 1 : écrire `table-reservations.sql`** — `CREATE TABLE IF NOT EXISTS` (idempotent), index `relance_reservations_login_idx`, `COMMENT ON TABLE` qui dit « une réservation par fiche ORTHOP ; purge RGPD par IMhnCxdx13gezkRi ».
- [ ] **Step 2 : écrire `reprise-reservations.sql`** — insère pour chaque fiche aujourd'hui dans la fenêtre de l'équipe la première agente ACTIVE qui a noté un appel sur un de ses dossiers (`DISTINCT ON (r.orthop_benef) … ORDER BY a.fait_le ASC, a.id ASC`, même jointure `users` que `premiers` dans `auth-action.js`), `origine = 'reprise'`, `echeance_ref = MAX(date_echeance)` des dossiers de la fiche dans la fenêtre, `ON CONFLICT (orthop_benef) DO NOTHING`, puis `SELECT` du nombre inséré et de la répartition par agente.
- [ ] **Step 3 : écrire `essai-reservations-base.sql`** — `BEGIN;` + les deux fichiers + contrôles + `ROLLBACK;`. Contrôles attendus : la table existe ; la reprise insère au moins une ligne (85 attitrées au 09/12) ; aucune fiche en double ; toutes les `par_login` sont des comptes actifs de l'équipe ; rejouer la reprise insère 0.
- [ ] **Step 4 : lancer l'essai** — `Get-Content -Raw essai-reservations-base.sql | ssh hostinger "docker exec -i postgres-amelie psql -U amelie -d amelie_db"`. Attendu : les compteurs ci-dessus, puis `ROLLBACK`, et `\dt relance_reservations` ensuite → « Did not find any relation ».
- [ ] **Step 5 : rien à commiter** (`Automation/` n'est pas un dépôt git) ; noter les compteurs dans le compte rendu de tâche.

### Task 2 : Le serveur — `etat`, `reserver`, `rendre`, `reattribuer`, `noter`

**Files :**
- Modify : `Automation/n8n/appels-equipe/auth-action.js` (ACTIONS, nouvelles branches, `etat`, `noter`)
- Modify : `Automation/n8n/appels-equipe/format.js` (réponses des trois actions)
- Modify : `Automation/n8n/appels-equipe/tester.cjs` (contrôles)

**Interfaces :**
- Consumes : la table de la Task 1.
- Produces (réponses `Respond`) :
  - `etat` gagne `reservations: Record<benef, { par, login, le, origine, echeance_ref }>` (seulement les **actives** : `fin_le IS NULL`, compte actif de l'équipe, et `jour <= echeance_ref + 28` OU un RDV / promesse / envoi promis non levé sur un dossier de la fiche) et `equipe_comptes: { login, par }[]`. `equipe` et `premiers` restent (compatibilité).
  - `reserver { benefs: string[] }` → `{ ok: true, reservees: string[], deja: { benef, par }[], hors_file: string[] }` ; `{ ok: false, raison: 'hors_equipe' }` pour un admin.
  - `rendre { benefs: string[] }` → `{ ok: true, rendues: string[] }` (pose `fin_le = NOW()` ; les siennes seulement, un admin toutes).
  - `reattribuer { benefs?: string[], de?: login, a: login | null }` (admin seulement, sinon `raison: 'admin'`) → `{ ok: true, modifiees: number }` ; `a` doit être un compte actif de l'équipe (`raison: 'a_inconnu'` sinon) ; `a: null` clôt ; une fiche libre de la fenêtre est insérée avec `origine = 'admin'`.
  - `noter` : si l'auteur est de l'équipe et que le dossier noté est dans la fenêtre, réserve sa fiche si elle est libre (`origine = 'appel'`). Aucune autre réponse ne change.

- [ ] **Step 1 : écrire les contrôles dans `tester.cjs`** (en échec tant que le code n'existe pas) :
  - `reserver` : benefs piégés (`"1'; DROP"`, `-3`, `12a`) écartés ; 201 benefs → `400` ; liste vide → `400` ; SQL contient `ON CONFLICT (orthop_benef) DO UPDATE` et `WHERE x.fin_le IS NOT NULL OR x.echeance_ref < EXCLUDED.echeance_ref OR x.par_login = EXCLUDED.par_login OR NOT EXISTS` ; le login vient du jeton (`samah`), même si le corps porte `login: 'autre'`.
  - jeton `admin` + `reserver` → le nœud passe `admin: true` et `format.js` rend `{ ok: false, raison: 'hors_equipe' }`.
  - `rendre` d'une recouvrement : SQL filtre `par_login = 'samah'` ; d'un admin : pas de filtre de login.
  - `reattribuer` par une recouvrement → `raison: 'admin'` ; `a: "x' OR 1=1"` → `400`.
  - `noter` : le SQL contient la CTE `resa` avec `origine` `'appel'` pour un jeton recouvrement, et ne la contient pas pour un jeton admin.
  - `etat` : lecture seule (aucun `UPDATE|INSERT|DELETE`), contient `reservations` et `equipe_comptes`.
  - `format.js` : `reserver` rend `reservees` / `deja` / `hors_file` à partir d'une ligne `{ reservees: ['111'], deja: [{benef:'222', par:'Nadia'}], demandees: ['111','222','333'] }` → `hors_file: ['333']`.
- [ ] **Step 2 : lancer** `node tester.cjs` → les nouveaux contrôles en ÉCHEC, les anciens OK.
- [ ] **Step 3 : implémenter dans `auth-action.js`** — `ACTIONS` + `'reserver','rendre','reattribuer'` ; `listeBenefs(v)` (même forme que `listeIds`, plafond 200) ; `loginValide(v)` ; constante `FENETRE_EQUIPE(r, j)` ; `EQUIPE_ACTIVE(login)` (sous-requête `users`) ; `ACTIVE_RESA(x, j)` pour `etat`. L'upsert de `reserver` :
  ```sql
  ON CONFLICT (orthop_benef) DO UPDATE
     SET par = EXCLUDED.par, par_login = EXCLUDED.par_login, le = NOW(), origine = EXCLUDED.origine,
         echeance_ref = EXCLUDED.echeance_ref, fin_le = NULL
   WHERE x.fin_le IS NOT NULL OR x.echeance_ref < EXCLUDED.echeance_ref
      OR x.par_login = EXCLUDED.par_login OR NOT EXISTS (<compte actif de l'équipe = x.par_login>)
  ```
  (alias de table `x` : `INSERT INTO relance_reservations AS x`). `deja` se lit dans le MÊME instantané (avant écriture) ; une fiche demandée ni réservée ni déjà prise par une autre est `hors_file`. Dans `noter`, la CTE `resa` dépend de `go` (n'écrit rien si l'appel est refusé).
- [ ] **Step 4 : implémenter dans `format.js`** les trois réponses et le passage de `reservations` / `equipe_comptes` dans `etat`.
- [ ] **Step 5 : lancer** `node tester.cjs` → tous OK (54 anciens + nouveaux).
- [ ] **Step 6 : rien à commiter** ; garder la sortie de `tester.cjs` pour le compte rendu.

### Task 3 : Essai du serveur sur la vraie base, en transaction annulée

**Files :**
- Create : `Automation/n8n/appels-equipe/essai-reservations.cjs`

**Interfaces :**
- Consumes : `auth-action.js` (Task 2), tables des Tasks 1-2. Même schéma que `essai-maquettes.cjs` : rejoue le nœud avec un secret de test pour produire le SQL, l'enveloppe dans `BEGIN; … ROLLBACK;`, l'envoie par `ssh hostinger "docker exec -i postgres-amelie psql …"`.

- [ ] **Step 1 : écrire le scénario** (dans UNE transaction, table créée dedans) : prendre deux fiches réelles de la fenêtre, **n'afficher que leurs numéros de fiche** ; agente A `reserver [f1,f2]` → 2 réservées ; agente B `reserver [f1]` → `deja` = A ; A `rendre [f1]` → B `reserver [f1]` réussit ; compte de A rendu inactif (`UPDATE users SET actif=false` dans la transaction) → `etat` ne rend plus f2 et B peut la réserver ; `echeance_ref` de f2 reculée de 60 jours (renouvellement simulé) → `etat` ne la rend plus active et C peut la réserver ; admin `reattribuer {benefs:[f1], a: login C}` → f1 à C ; `noter` par B sur un dossier d'une fiche libre → fiche réservée à B (`origine = 'appel'`). Chaque étape affiche OK/ÉCHEC.
- [ ] **Step 2 : lancer** `node essai-reservations.cjs` → tout OK, dernière ligne `ROLLBACK`. Vérifier après coup : `SELECT to_regclass('relance_reservations')` → vide, et l'utilisateur A toujours actif.
- [ ] **Step 3 : `EXPLAIN`** des requêtes `etat`, `reserver`, `noter` produites par le nœud (dans la même transaction) → toutes planifiées.

### Task 4 : La logique de l'écran (`src/lib/appelsEquipe.ts`)

**Files :**
- Modify : `dashboard/src/lib/appelsEquipe.ts`
- Create : `dashboard/tests/reservations.essai.mts`

**Interfaces :**
- Produces :
  ```ts
  export interface Reservation { par: string; login: string; le: string; origine: 'choix' | 'appel' | 'reprise' | 'admin'; echeance_ref: string }
  // Demo gagne : reservations?: Record<string, Reservation>   (clé = orthop_benef)
  export const cleFiche = (r: Relance): string | null           // orthop_benef s'il est numérique, sinon null
  export function reservationDe(t: { r: Relance }, reservations: Record<string, Reservation> | undefined): Reservation | null
  export type FiltreResa = 'miennes_et_libres' | 'miennes' | 'libres' | 'toutes' | { collegue: string } // login
  export function dansLeFiltre(t: TacheEquipe, f: FiltreResa, moi: string, reservations: Record<string, Reservation> | undefined): boolean
  export function peutPiocher(t: TacheEquipe, moi: string, reservations: Record<string, Reservation> | undefined, relais: string[]): boolean
  export interface FicheReservable { benef: string; r: Relance; ids: number[]; jourParcours: number; reservation: Reservation | null }
  export function fichesReservables(relances: Relance[], auj: string, demo: Demo): FicheReservable[]   // triées J+29 → J+4
  export function repartitionReservations(taches: TacheEquipe[], reservations: Record<string, Reservation> | undefined): { parLogin: { login: string; par: string; total: number; faites: number }[]; libres: number }
  export function lireRelais(auj: string): string[]
  export function ecrireRelais(auj: string, logins: string[]): void
  ```
  `fichesReservables` applique le prédicat de la fenêtre (Global Constraints) avec les helpers existants (`estSortie`, `sortieManuelle`, `couverteAujourdhui`) ; `peutPiocher` = libre, ou à moi, ou à une agente de `relais`. `lireRelais` lit `localStorage['appels_equipe_relais']` = `{ jour, logins }` et rend `[]` si `jour !== auj`. `attitreeDe` reste exportée (Activité équipe d'un serveur d'avant) mais l'écran ne l'appelle plus quand `reservations` existe.

- [ ] **Step 1 : écrire `tests/reservations.essai.mts`** (assertions `node:assert`, aucune donnée patiente affichée) :
  - `cleFiche` : `'173660'` → `'173660'` ; `null`, `''`, `'12a'` → `null`.
  - `peutPiocher` : libre → vrai ; à moi → vrai ; à B sans relais → faux ; à B avec `relais = ['b']` → vrai ; avec `relais = ['b','c']` pour deux agentes différentes → vrai pour les deux.
  - `dansLeFiltre` : `'miennes_et_libres'` exclut celles de B ; `{ collegue: 'b' }` ne garde que celles de B.
  - `fichesReservables` : deux dossiers d'une même fiche → une seule entrée avec deux `ids` ; un dossier hors fenêtre (écart 2, écart 29), reçu, sorti, couvert, « dit avoir envoyé » ou sans numéro → absent ; fiche sans `orthop_benef` → absente.
  - `lireRelais` d'hier → `[]`.
  - Invariant sur données réelles : si `scratchpad/verif-file/donnees.json` existe (relances + état réels du 09/12), avec des réservations simulées sur un tiers des fiches pour 3 agentes, pour chaque agente « miennes + autres + libres » = `fileDuJour(…).taches.length`.
- [ ] **Step 2 : lancer** `npx tsx tests/reservations.essai.mts` → échec (fonctions absentes).
- [ ] **Step 3 : implémenter** les interfaces ci-dessus dans `src/lib/appelsEquipe.ts`.
- [ ] **Step 4 : lancer** `npx tsx tests/reservations.essai.mts` → OK ; `npx tsc -b` → aucune erreur.

### Task 5 : Le client et l'état serveur (`src/lib/appelsEquipeApi.ts`)

**Files :**
- Modify : `dashboard/src/lib/appelsEquipeApi.ts`
- Modify : `dashboard/tests/reservations.essai.mts`

**Interfaces :**
- Consumes : réponses de la Task 2, types de la Task 4.
- Produces :
  ```ts
  // EtatServeur gagne : reservations?: Record<string, Reservation>; equipe_comptes?: { login: string; par: string }[]
  export function reserverFiches(token: string, benefs: string[]): Promise<Reponse<{ reservees: string[]; deja: { benef: string; par: string }[]; hors_file: string[] }>>
  export function rendreFiches(token: string, benefs: string[]): Promise<Reponse<{ rendues: string[] }>>
  export function reattribuerFiches(token: string, d: { benefs?: string[]; de?: string; a: string | null }): Promise<Reponse<{ modifiees: number }>>
  ```
  (`Reponse<T>` = le type de retour existant de `poster`.) Les trois découpent par lots de 200 et agrègent. `etatVersDemo` recopie `e.reservations` dans `Demo.reservations`.

- [ ] **Step 1 : ajouter à l'essai** : `etatVersDemo` d'un état portant `reservations` → `demo.reservations` identique ; sans le champ → `undefined`.
- [ ] **Step 2 : lancer** → échec. **Step 3 : implémenter.** **Step 4 : lancer** → OK ; `npx tsc -b` → OK.

### Task 6 : L'écran « Mes appels » et la fenêtre de réservation

**Files :**
- Create : `dashboard/src/views/ReserverMamans.tsx`
- Modify : `dashboard/src/views/AppelsEquipe.tsx`

**Interfaces :**
- Consumes : Tasks 4 et 5. `moi` = `serveur.moi.login` en réel, l'identité choisie en démo.
- Produces : `ReserverMamans({ fiches, moi, admin, equipe, onReserver, onRendre, onReattribuer, onFermer })` — fenêtre (via `Portal`) : groupes par J+N, case par maman, « tout cocher » par groupe, compteur ; pour un admin, choisir une agente et « Attribuer à… » au lieu de « Réserver » ; montre le résultat du serveur (« 3 déjà réservées par Nadia, non ajoutées »).

- [ ] **Step 1** : remplacer la case « Mes patientes et celles à prendre » par un sélecteur `FiltreResa` (défaut `'miennes_et_libres'`), qui filtre la file comme `filtreMoi` aujourd'hui ; quand une collègue est choisie, bouton « Prendre le relais de {nom} aujourd'hui » (une confirmation) → `ecrireRelais` ; les relais actifs s'affichent avec un « arrêter ».
- [ ] **Step 2** : « Patiente suivante » (`prendreLaSuivante`) passe à `prochaine(…)` le filtre `t => dansLeFiltre(t, filtre, moi, resa) && peutPiocher(t, moi, resa, relais)`.
- [ ] **Step 3** : chaque ligne affiche « à vous » / « à {par} » / « non réservée » (remplace « réf. … » / « à prendre ») ; `ouvrir(t)` sur la maman d'une autre non relayée ouvre une confirmation « Réservée par {par} — l'appeler quand même ? ».
- [ ] **Step 4** : bouton « Réserver des mamans (N non réservées) » (N = `fichesReservables` non réservées) qui ouvre `ReserverMamans` ; après réservation, recharger l'état (`lireEtatEquipe`). Sur la fiche d'appel d'une maman à moi : « Rendre ».
- [ ] **Step 5** : la ligne « Patientes attitrées : … à prendre N » devient « Réservées : vous N · {par} N · … · non réservées N » (`repartitionReservations`) ; sans `reservations` (serveur d'avant), l'ancienne ligne.
- [ ] **Step 6** : `npm run build` → OK ; `npx eslint src/views/AppelsEquipe.tsx src/views/ReserverMamans.tsx src/lib/appelsEquipe.ts src/lib/appelsEquipeApi.ts` → aucune erreur.
- [ ] **Step 7** : vérifier en local, mode démo (`preview_start`, onglet Mes appels) : réserver 3 mamans, les voir « à vous », filtre « Non réservées », relais d'une collègue démo, confirmation sur la maman d'une autre ; console sans erreur ; une capture.

### Task 7 : « Activité équipe » sur les réservations

**Files :**
- Modify : `dashboard/src/lib/pilotageEquipe.ts` (`avanceeFile`)
- Modify : `dashboard/src/views/PilotageEquipe.tsx` (ligne 576 : passer les réservations de démo)

- [ ] **Step 1** : ajouter à l'essai : `avanceeFile` avec `demo.reservations` répartit la file par `par` et compte `aPrendre` = non réservées ; sans `reservations` mais avec `premiers` → comportement d'avant.
- [ ] **Step 2 : lancer** → échec. **Step 3 : implémenter.** **Step 4 : lancer** → OK, `npm run build` → OK.

### Task 8 : La démo (navigateur) et la démo en direct

**Files :**
- Modify : `dashboard/src/views/AppelsEquipe.tsx` (écritures de démo)
- Modify : `Automation/video-mode-op/mock-page.js`

- [ ] **Step 1** : en mode démo, `reserver` / `rendre` / `reattribuer` écrivent dans `Demo.reservations` (localStorage, `majDemo`) avec les mêmes règles que le serveur (une fiche prise par une autre n'est pas écrasée) ; noter un appel sur une fiche libre la réserve.
- [ ] **Step 2** : `mock-page.js` simule `reserver`, `rendre`, `reattribuer` et rend `reservations` / `equipe_comptes` dans `etat` (quelques mamans déjà réservées à « Camille » et « Nadia »).
- [ ] **Step 3** : vérifier sur la démo en direct (`node demo.cjs`, localhost:5174) le même parcours qu'à la Task 6 Step 7.

### Task 9 : Mise en service (avec le feu vert de l'utilisateur)

**Files :** aucun nouveau ; `Automation/CLAUDE.md` ; mémoire `appels-equipe-maquette.md`.

- [ ] **Step 1** : demander le feu vert en disant ce qui change ; hors 12h30–15h05.
- [ ] **Step 2** : créer la table (`table-reservations.sql`), puis `node creer-workflow.cjs extraire jOIscn1sZFE4RQJD <dossier-avant>` et `node creer-workflow.cjs deployer jOIscn1sZFE4RQJD <avant>/auth-action.deploye.js <avant>/format.deploye.js`, puis `verifier` → « identique : true » pour les deux nœuds.
- [ ] **Step 3** : sonde `etat` depuis le conteneur n8n (jeton admin signé sur place) → `reservations` = `{}` et `equipe_comptes` rendus ; une recouvrement et un jeton faux refusés.
- [ ] **Step 4** : lancer `reprise-reservations.sql` → nombre inséré annoncé ; sonde `etat` → les mêmes réservations.
- [ ] **Step 5** : purge RGPD `IMhnCxdx13gezkRi` : ajouter à la requête la CTE `del_res AS (DELETE FROM relance_reservations x WHERE NOT EXISTS (SELECT 1 FROM relances r WHERE r.orthop_benef = x.orthop_benef AND r.id NOT IN (SELECT id FROM del_r)) RETURNING 1)` et la colonne `purged_reservations` (les CTE lisent le même instantané : sans le `NOT IN`, les dossiers qu'on purge compteraient encore) ; jouer la requête complète en `BEGIN … ROLLBACK` d'abord.
- [ ] **Step 6** : commit des fichiers `dashboard/` (Tasks 4-8, la conception et ce plan), push, attendre l'image (`gh run watch`), déployer (`docker pull … docker run …` comme `update-dashboard`), vérifier que le bundle servi = le build local et contient `reserver`.
- [ ] **Step 7** : documenter dans `Automation/CLAUDE.md` (ligne `jOIscn1sZFE4RQJD` du tableau + paragraphe « Les appels de l'équipe ») et mettre à jour la mémoire ; prévenir que la vidéo « Mes appels » est à refaire (synchronisation + réservation).
