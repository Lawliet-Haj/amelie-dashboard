# ITV automatique — plan 1 : l'écran de « Mes appels » et son mode opératoire

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'écran « Mes appels » exige un commentaire, propose des phrases en un clic et affiche l'état de l'intervention ORTHOP de chaque note — prouvé sur la démo fictive, capturé, et montré dans le mode opératoire.

**Architecture:** Une logique pure dans `src/lib/itvEquipe.ts` (phrases, commentaire requis, état affiché), lue par `AppelsEquipe.tsx`. L'écran ne change que si le serveur rend `itv_active: true` dans `etat` ; sans ce champ (serveur d'aujourd'hui), il reste identique. La démo fictive (`video-mode-op/mock-page.js`) joue le serveur futur pour les essais et les captures.

**Tech Stack:** React 19, TypeScript, Vite ; essais `npx -y tsx tests/*.essai.mts` ; captures par Chrome invisible (`video-mode-op/cdp.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-14-itv-equipe-design.md`

Ce plan ne couvre **que l'écran**. Le serveur (table `relance_itv`, workflow `EL - ITV Equipe`, action `etat`, essai d'écriture, mise en service) fait l'objet du plan 2.

## Global Constraints

- **Rien n'est écrit dans ORTHOP, rien n'est déployé, rien n'est poussé.** Pas de commit sans demande de l'utilisateur : chaque tâche se termine par ses essais et `npm run build`, pas par un commit.
- Le serveur de « Mes appels » n'est pas modifié par ce plan. `noter` reste tel quel côté serveur.
- Sans `itv_active` dans la réponse de `etat`, l'écran est **exactement** celui d'aujourd'hui (commentaire facultatif, case « Noté aussi dans ORTHOP »).
- Le mode démo intégré à l'écran (bandeau « démo », données du navigateur) ne change pas : pas d'ITV simulée.
- Textes en français, apostrophes typographiques (’), comme le reste de la vue.
- 5 essais au plus avant « à créer à la main » (`ESSAIS_MAX_ITV = 5`).
- Aucune donnée patiente dans les captures ni dans le mode opératoire : démo fictive seulement.

## Review Focus

1. **Serveur d'aujourd'hui (pas de `itv_active`)** : aucun changement visible, commentaire facultatif. → Tâche 1, essai « ancien serveur ».
2. **Commentaire fait d'espaces** : compte comme vide. → Tâche 1, essai « espaces ».
3. **Correction d'une note** : la ligne ITV du serveur porte encore l'ancienne version (`fait_le` différent) ; l'écran affiche « en cours de création », pas l'ancien numéro. → Tâche 1, essai « version ».
4. **Maman à deux dossiers** : l'ITV est sur un seul de ses dossiers ; elle s'affiche quand même. → Tâche 1, essai « deux dossiers ».
5. **Note d'une collègue sans ligne ITV** : rien n'est affiché (pas de faux « en cours »). → Tâche 1, essai « collègue ».

---

### Task 1: La logique — `src/lib/itvEquipe.ts`

**Files:**
- Create: `src/lib/itvEquipe.ts`
- Modify: `src/lib/appelsEquipeApi.ts` (interface `EtatServeur`)
- Test: `tests/itv-equipe.essai.mts`

**Interfaces:**
- Consumes: `CodeResultat` (`src/lib/appelsEquipe.ts`).
- Produces:

```ts
export type EtatItv = 'a_creer' | 'en_cours' | 'creee' | 'echec' | 'incertain' | 'abandon' | 'identique';
/** La dernière ITV d'un dossier pour la journée, telle que `etat` la rend. `fait_le` : la version de la note qu'elle couvre. */
export interface ItvEquipe { etat: EtatItv; numero_itv?: string | null; erreur?: string | null; tentatives?: number | null; maj_le?: string | null; fait_le?: string | null }
export const ESSAIS_MAX_ITV = 5;
export const ATTENTE_LONGUE_ITV_MS = 5 * 60_000;
export const PHRASES_ITV: Record<CodeResultat, string[]>;            // la table de la spec, mot pour mot
export function commentaireManque(itvActive: boolean, commentaire: string): boolean;
export function numeroItvLisible(n: string | null | undefined): string;   // '1234567' → '1 234 567' (espaces insécables fines non : espace simple)
export function itvDeLaTache(ids: number[], itvs: Record<string, ItvEquipe> | undefined): ItvEquipe | undefined;
export interface AffichageItv { ton: 'attente' | 'ok' | 'alerte'; texte: string; court: string; aLaMain: boolean }
export function affichageItv(p: { itvActive: boolean; itv: ItvEquipe | undefined; faitLe: string | undefined; aMoi: boolean; maintenant: number }): AffichageItv | null;
```

- Dans `EtatServeur` : `itv_active?: boolean` (allumée **et** activée pour moi), `itv_allumee?: boolean` (allumée, pour quelqu'un), `itvs?: Record<string, ItvEquipe>` (clé : `relance_id`).

Règles de `affichageItv` (textes exacts) :

| Situation | `ton` | `texte` | `court` | `aLaMain` |
|---|---|---|---|---|
| pas d'ITV pour cette version, note à moi, `itvActive`, validée il y a moins de 5 min | `attente` | `Intervention ORTHOP : en cours de création…` | `ITV en cours…` | non |
| idem, plus de 5 min | `alerte` | `Intervention ORTHOP pas encore créée — nouvel essai automatique` | `ITV en attente` | non |
| `a_creer`, `en_cours` (même version) | comme les deux lignes ci-dessus, selon l'âge de la note | | | |
| `creee` (ou `identique` avec un numéro) | `ok` | `Intervention ORTHOP n° 1 234 567 créée à 10:43` | `ITV n° 1 234 567` | non |
| `echec`, `incertain` | `alerte` | `Intervention ORTHOP non créée ({raison}) — nouvel essai automatique` | `ITV non créée` | non |
| `abandon` | `alerte` | `Intervention ORTHOP non créée après 5 essais : créez-la à la main dans ORTHOP.` | `ITV à créer à la main` | oui |
| pas d'ITV et (note d'une collègue, ou `itvActive` faux) | — rend `null` | | | |

« Même version » : `Date.parse(itv.fait_le) === Date.parse(faitLe)`. Une ITV d'une autre version est ignorée (cas « pas d'ITV »). `{raison}` : `ORTHOP ne répond pas` si `erreur` est vide ou contient `délai`, `timeout` ou `ECONN` ; sinon les 80 premiers caractères de `erreur`. L'heure est celle de `maj_le`, à Paris, format `HH:MM`.

- [ ] **Step 1: Écrire les essais** dans `tests/itv-equipe.essai.mts` (même gabarit que `tests/sans-appel.essai.mts` : `assert`, faux `localStorage`, compteur) :

```ts
ok('ancien serveur : rien ne change', () => {
  assert.equal(I.commentaireManque(false, ''), false);
  assert.equal(I.affichageItv({ itvActive: false, itv: undefined, faitLe: T0, aMoi: true, maintenant: M0 }), null);
});
ok('espaces : un commentaire fait d’espaces manque', () => {
  assert.equal(I.commentaireManque(true, '   \n '), true);
  assert.equal(I.commentaireManque(true, ' msg vocal '), false);
});
ok('phrases : chaque résultat en propose au moins une, la messagerie deux', () => {
  for (const r of L.RESULTATS) assert.ok(I.PHRASES_ITV[r.code].length >= 1, r.code);
  assert.deepEqual(I.PHRASES_ITV.messagerie, ['Message vocal laissé', 'Messagerie pleine, pas de message']);
});
ok('en cours : ma note validée à l’instant, pas encore d’ITV', () => {
  const a = I.affichageItv({ itvActive: true, itv: undefined, faitLe: T0, aMoi: true, maintenant: M0 + 20_000 })!;
  assert.equal(a.texte, 'Intervention ORTHOP : en cours de création…'); assert.equal(a.ton, 'attente');
});
ok('en attente : plus de 5 minutes sans ITV', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'a_creer', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 + 6 * 60_000 })!;
  assert.equal(a.ton, 'alerte'); assert.equal(a.court, 'ITV en attente');
});
ok('créée : numéro lisible et heure de Paris', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'creee', numero_itv: '1234567', maj_le: '2026-12-14T09:43:10Z', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.texte, 'Intervention ORTHOP n° 1 234 567 créée à 10:43'); assert.equal(a.court, 'ITV n° 1 234 567'); assert.equal(a.ton, 'ok');
});
ok('version : l’ITV d’une note corrigée depuis ne s’affiche pas comme créée', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'creee', numero_itv: '1234567', maj_le: T0, fait_le: T0 }, faitLe: T1, aMoi: true, maintenant: Date.parse(T1) + 5000 })!;
  assert.equal(a.court, 'ITV en cours…');
});
ok('échec : raison lisible, nouvel essai annoncé', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'echec', erreur: '', tentatives: 2, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.texte, 'Intervention ORTHOP non créée (ORTHOP ne répond pas) — nouvel essai automatique'); assert.equal(a.aLaMain, false);
});
ok('abandon : à créer à la main', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'abandon', tentatives: 5, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.aLaMain, true); assert.equal(a.court, 'ITV à créer à la main');
});
ok('collègue : sa note sans ligne ITV n’affiche rien', () => {
  assert.equal(I.affichageItv({ itvActive: true, itv: undefined, faitLe: T0, aMoi: false, maintenant: M0 }), null);
});
ok('collègue : son ITV créée s’affiche', () => {
  assert.equal(I.affichageItv({ itvActive: false, itv: { etat: 'creee', numero_itv: '88', maj_le: T0, fait_le: T0 }, faitLe: T0, aMoi: false, maintenant: M0 })!.court, 'ITV n° 88');
});
ok('deux dossiers : l’ITV est sur le second', () => {
  assert.equal(I.itvDeLaTache([5, 9], { '9': { etat: 'creee', numero_itv: '7' } })!.numero_itv, '7');
  assert.equal(I.itvDeLaTache([5, 9], undefined), undefined);
});
ok('numéro : vide ou non numérique, sans plantage', () => {
  assert.equal(I.numeroItvLisible(null), ''); assert.equal(I.numeroItvLisible('AB12'), 'AB12'); assert.equal(I.numeroItvLisible('1234567'), '1 234 567');
});
```

  avec `T0 = '2026-12-14T09:42:00Z'`, `T1 = '2026-12-14T09:50:00Z'`, `M0 = Date.parse(T0)`.

- [ ] **Step 2: Lancer, constater l'échec** — `npx -y tsx tests/itv-equipe.essai.mts` → erreur « Cannot find module … itvEquipe ».
- [ ] **Step 3: Écrire `src/lib/itvEquipe.ts`** et ajouter les trois champs à `EtatServeur`. `itvDeLaTache` : parmi les `ids`, l'ITV au `maj_le` le plus récent (une seule le plus souvent).
- [ ] **Step 4: Relancer** → 13 `OK`, puis `npx -y tsx tests/sans-appel.essai.mts` et `tests/reservations.essai.mts` toujours verts.

### Task 2: L'écran — `src/views/AppelsEquipe.tsx`

**Files:**
- Modify: `src/views/AppelsEquipe.tsx` (`CarteAppel`, `etatLigne`, ligne « Enregistré », compteur d'en-tête, relecture)

**Interfaces:**
- Consumes: tout le bloc « Produces » de la tâche 1 ; `serveur.itv_active`, `serveur.itv_allumee`, `serveur.itvs`.
- Produces: `CarteAppel` reçoit `itvActive: boolean`, `itvAllumee: boolean`, `itv: AffichageItv | null`.

Dans la vue : `const itvActive = reel && serveur?.itv_active === true;` (jamais en démo intégrée) ; `itvDe(t)` = `affichageItv({ itvActive, itv: itvDeLaTache(t.ids, serveur?.itvs), faitLe: etats[t.cle]?.faitLe, aMoi: etats[t.cle]?.faitPar === identite, maintenant: Date.now() })`.

- [ ] **Step 1: Le commentaire obligatoire et les phrases** (seulement si `itvActive`).
  - La zone de texte : `placeholder` et `aria-label` « Commentaire (obligatoire) : ce qu’elle a dit, ce qui est convenu ».
  - Clic sur un résultat **sans date** : commentaire rempli → enregistré tout de suite, comme aujourd'hui ; commentaire vide → le résultat est seulement **choisi** (état local `enAttente`), et un panneau s'ouvre sous les boutons, de la même facture que le panneau de date : « Commentaire obligatoire pour « {libellé} » : », les phrases de `PHRASES_ITV[code]` en boutons (un clic **remplace** le commentaire par la phrase et met le curseur dans la zone de texte), puis `Valider` (grisé tant que `commentaireManque`) et `Annuler`.
  - Résultat **avec date** : le panneau de date existant montre les mêmes phrases, et « Enregistrer » refuse un commentaire vide avec l'erreur « Ajoutez un commentaire. ».
  - Une correction (`dejaFait`) suit la même règle.
- [ ] **Step 2: L'état de l'ITV à la place de la case.**
  - Carte, bloc des cases : si `itvActive`, la case « Noté aussi dans ORTHOP » n'est plus rendue ; si la note existe et `itv` non nul, une ligne `role="status"` aux couleurs du ton (`ok` → `--st-ok-*`, `attente` → `--muted` sur fond `#f8fafc`, `alerte` → `--st-attente-*`) avec `itv.texte` ; si `itv.aLaMain`, la case revient sous la ligne avec le libellé « Notée à la main dans ORTHOP » (même `onOrthop`).
  - Si `!itvActive && itvAllumee` et que l'utilisateur n'est pas admin : la phrase « La création automatique n’est pas activée pour votre compte : continuez à créer vos interventions à la main. » s'ajoute sous la case existante.
  - Ligne « Enregistré : … » au-dessus de la zone d'appel : ajoute ` · {itv.texte}` pour la tâche concernée ; le « · noté dans ORTHOP » d'aujourd'hui ne s'ajoute pas quand `itvActive`.
  - `etatLigne` (liste) : si l'affichage ITV de la ligne n'est pas nul, il remplace « ORTHOP ✓ / ORTHOP à reporter » par `itv.court` (couleur du ton, `title` = `itv.texte`) ; une ITV `aLaMain` déjà cochée affiche « ORTHOP ✓ (à la main) ».
  - Compteur d'en-tête : quand `itvActive`, `aReporterOrthop` ne compte que mes tâches dont l'ITV est `aLaMain` et pas cochée.
- [ ] **Step 3: Relire plus vite tant qu'une ITV est attendue** : si `itvActive` et qu'une de mes notes du jour a un affichage de ton `attente`, `charger()` toutes les 5 s (en plus des 20 s) ; l'intervalle s'arrête dès qu'il n'y en a plus.
- [ ] **Step 4: Vérifier** — `npx tsc -b` sans erreur, `npm run lint` sans nouvelle alerte, `npm run build` ; puis à l'écran sur la démo fictive (tâche 3) : noter « Messagerie » sans commentaire ouvre le panneau ; une phrase puis « Valider » enregistre ; la ligne passe de « en cours de création… » au numéro ; `?itv=non` rend l'écran d'aujourd'hui.

### Task 3: La démo fictive et les captures

**Files:**
- Modify: `../video-mode-op/mock-page.js` (actions `etat` et `noter` du faux serveur)
- Create: `../video-mode-op/captures-itv.cjs`

**Interfaces:**
- Consumes: les champs `itv_active`, `itv_allumee`, `itvs` de la tâche 1.
- Produces: paramètre d'adresse `?itv=` de la démo, gardé dans `sessionStorage` comme `profil` : absent ou `oui` → ITV créée ~4 s après la note ; `echec` → reste en `echec` (2 tentatives, erreur vide) ; `abandon` → `abandon` (5 tentatives) ; `non` → `itv_active: false`, `itv_allumee: false`.

- [ ] **Step 1: Le faux serveur.** `etat` rend `itv_active` (vrai sauf profil `admin` ou `?itv=non`), `itv_allumee`, `itvs`. `noter` pose `itvs[rid] = { etat: 'en_cours', fait_le: l.fait_le, tentatives: 1 }`, puis après 4 s (`setTimeout`) : `creee` avec un numéro qui part de 1234567, ou l'état demandé par `?itv=`.
- [ ] **Step 2: `captures-itv.cjs`**, sur le modèle de `captures-reservation.cjs` (mêmes aides `ouvrir`, `attendreQue`, `capturer`), démo servie sur le port 5175. Captures : `i1-commentaire` (résultat « Messagerie » choisi, panneau des phrases, commentaire rempli par un clic), `i2-en-cours` et `i3-creee` (la ligne « Enregistré » avec l'état de l'ITV), `i4-liste` (deux lignes de la file avec « ITV n° … »), `i5-echec` (`?itv=echec`, carte rouverte par « Modifier »), `i6-abandon` (`?itv=abandon`, avec la case « Notée à la main »).
- [ ] **Step 3: Lancer** — `node ../video-mode-op/demo.cjs --port 5175 --sortie <dossier>` puis `node ../video-mode-op/captures-itv.cjs <dossier>` ; attendu : 6 fichiers PNG et « appels non simulés : 0 ».

### Task 4: Le mode opératoire avec les captures

**Files:**
- Modify: `docs/mode-op-itv-automatique.html`

- [ ] **Step 1: Convertir** les 6 PNG en WebP sans perte (Pillow, `lossless=True`), et relever leurs dimensions.
- [ ] **Step 2: Remplacer** chaque illustration dessinée par sa capture (`<figure><img … width height src="data:image/webp;base64,…">`), reprendre la loupe du mode op « Mes appels : ce qui change » (clic = taille réelle), retirer du bandeau « Les images sont des illustrations » et aligner le texte de l'étape 1 sur l'écran réel (le commentaire se tape au-dessus des résultats ; « Valider » n'apparaît que si le commentaire est vide au moment du clic). Le bandeau « Pas encore en service » reste. Le fichier reste dans `docs/` (pas servi) jusqu'à la mise en service.
- [ ] **Step 3: Vérifier** le rendu (image de la page entière par Chrome invisible, relue), le poids du fichier (moins de 700 Ko), et qu'aucun nom réel n'apparaît (démo fictive seulement).
