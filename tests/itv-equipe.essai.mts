// L'INTERVENTION ORTHOP AUTOMATIQUE (2026-12-14) — essais de la logique de l'écran, hors navigateur.
// Après chaque note de « Mes appels », une intervention REL DM est créée dans ORTHOP par un workflow
// à part. L'écran exige un commentaire, propose des phrases en un clic et affiche où en est l'ITV.
// Tant que le serveur ne rend pas `itv_active`, rien ne change.
// Lancer : npx -y tsx tests/itv-equipe.essai.mts   (aucune donnée patiente affichée)
import assert from 'node:assert/strict';

const magasin = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => magasin.get(k) ?? null, setItem: (k: string, v: string) => { magasin.set(k, String(v)); },
  removeItem: (k: string) => { magasin.delete(k); },
};

const L = await import('../src/lib/appelsEquipe.ts');
const I = await import('../src/lib/itvEquipe.ts');

let n = 0;
const ok = (nom: string, f: () => void) => { f(); n++; console.log('OK   ' + nom); };

const T0 = '2026-12-14T09:42:00Z', T1 = '2026-12-14T09:50:00Z', M0 = Date.parse(T0);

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
  assert.equal(a.court, 'ITV en cours…'); assert.equal(a.aLaMain, false);
});
ok('en attente : plus de 5 minutes sans ITV', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'a_creer', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 + 6 * 60_000 })!;
  assert.equal(a.ton, 'alerte'); assert.equal(a.court, 'ITV en attente');
  assert.equal(a.texte, 'Intervention ORTHOP pas encore créée — nouvel essai automatique');
});
ok('créée : numéro lisible et heure de Paris', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'creee', numero_itv: '1234567', maj_le: '2026-12-14T09:43:10Z', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.texte, 'Intervention ORTHOP n° 1 234 567 créée à 10:43'); assert.equal(a.court, 'ITV n° 1 234 567'); assert.equal(a.ton, 'ok');
});
ok('identique : une note revalidée à l’identique montre l’ITV déjà créée', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'identique', numero_itv: '1234567', maj_le: '2026-12-14T09:43:10Z', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.court, 'ITV n° 1 234 567');
});
ok('version : l’ITV d’une note corrigée depuis ne s’affiche pas comme créée', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'creee', numero_itv: '1234567', maj_le: T0, fait_le: T0 }, faitLe: T1, aMoi: true, maintenant: Date.parse(T1) + 5000 })!;
  assert.equal(a.court, 'ITV en cours…');
});
ok('échec : raison lisible, nouvel essai annoncé', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'echec', erreur: '', tentatives: 2, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.texte, 'Intervention ORTHOP non créée (ORTHOP ne répond pas) — nouvel essai automatique'); assert.equal(a.aLaMain, false);
  assert.equal(a.ton, 'alerte'); assert.equal(a.court, 'ITV non créée');
  const b = I.affichageItv({ itvActive: true, itv: { etat: 'incertain', erreur: 'Le dossier 123 est clos', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(b.texte, 'Intervention ORTHOP non créée (Le dossier 123 est clos) — nouvel essai automatique');
});
ok('abandon : à créer à la main', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'abandon', tentatives: 5, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.aLaMain, true); assert.equal(a.court, 'ITV à créer à la main');
  assert.equal(a.texte, 'Intervention ORTHOP non créée après 5 essais : créez-la à la main dans ORTHOP.');
});
ok('abandon à la coupure (moins de 5 essais) : la raison est la coupure, pas les essais', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'abandon', tentatives: 0, erreur: 'Fonction coupée', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.aLaMain, true);
  assert.equal(a.texte, 'Intervention ORTHOP non créée (fonction coupée) : créez-la à la main dans ORTHOP.');
});
ok('à vérifier : peut-être déjà créée, vérifier la fiche AVANT de la recréer', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'a_verifier', tentatives: 1, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.aLaMain, true); assert.equal(a.ton, 'alerte'); assert.equal(a.court, 'ITV à vérifier');
  assert.equal(a.texte, 'Intervention ORTHOP peut-être déjà créée (réponse d’ORTHOP perdue) : vérifiez la fiche avant de la recréer.');
  assert.equal(I.aReporterALaMain({ orthop: false, itv: a }), true);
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
  assert.equal(I.itvDeLaTache([5, 9], { '5': { etat: 'creee', numero_itv: '1', maj_le: T0 }, '9': { etat: 'echec', maj_le: T1 } })!.etat, 'echec');
});
ok('numéro : vide ou non numérique, sans plantage', () => {
  assert.equal(I.numeroItvLisible(null), ''); assert.equal(I.numeroItvLisible('AB12'), 'AB12'); assert.equal(I.numeroItvLisible('1234567'), '1 234 567');
});

// ── Retours de la relecture finale (2026-12-14) ──────────────────────────────
ok('version à la seconde : microsecondes et +00:00 reconnues', () => {
  for (const v of ['2026-12-14T09:42:00.123456Z', '2026-12-14T09:42:00.123456+00:00']) {
    const a = I.affichageItv({ itvActive: true, itv: { etat: 'creee', numero_itv: '42', maj_le: T0, fait_le: v }, faitLe: T0, aMoi: true, maintenant: M0 })!;
    assert.equal(a.court, 'ITV n° 42', v);
  }
});
ok('identique sans numéro : en cours, pas rien', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'identique', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.court, 'ITV en cours…');
});
ok('deux dossiers, deux versions : celle de la note affichée gagne', () => {
  const itvs = { '5': { etat: 'creee' as const, numero_itv: '7', maj_le: T0, fait_le: T1 }, '9': { etat: 'echec' as const, maj_le: T1, fait_le: T0 } };
  assert.equal(I.itvDeLaTache([5, 9], itvs, T1)!.numero_itv, '7');
  assert.equal(I.itvDeLaTache([5, 9], itvs, T0)!.etat, 'echec');
});
ok('départ : une note d’avant l’activation n’est pas suivie', () => {
  assert.equal(I.affichageItv({ itvActive: true, itv: undefined, faitLe: T0, depuis: T1, aMoi: true, maintenant: M0 }), null);
  assert.equal(I.affichageItv({ itvActive: true, itv: undefined, faitLe: T1, depuis: T0, aMoi: true, maintenant: Date.parse(T1) })!.court, 'ITV en cours…');
});
ok('non concernée : à créer à la main', () => {
  const a = I.affichageItv({ itvActive: true, itv: { etat: 'non_concernee', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 })!;
  assert.equal(a.aLaMain, true); assert.equal(a.court, 'ITV à créer à la main');
  assert.equal(a.texte, 'Pas d’intervention automatique pour cette note : créez-la à la main dans ORTHOP.');
});
ok('compteur : une ITV créée ne se reporte pas, même fonction coupée', () => {
  const creee = I.affichageItv({ itvActive: false, itv: { etat: 'creee', numero_itv: '42', maj_le: T0, fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 });
  const abandon = I.affichageItv({ itvActive: true, itv: { etat: 'abandon', fait_le: T0 }, faitLe: T0, aMoi: true, maintenant: M0 });
  assert.equal(I.aReporterALaMain({ orthop: false, itv: creee }), false);
  assert.equal(I.aReporterALaMain({ orthop: false, itv: null }), true);
  assert.equal(I.aReporterALaMain({ orthop: false, itv: abandon }), true);
  assert.equal(I.aReporterALaMain({ orthop: true, itv: abandon }), false);
});

// Paramètres (plan 2, tâche 6) : l'heure d'allumage est la MÉMOIRE du workflow, jamais un réglage à saisir.
const P = await import('../src/lib/reglages.ts');
ok('Paramètres : l’interrupteur se règle, la mémoire du workflow ne s’affiche pas', () => {
  const r = (cle: string, type: string) => ({ cle, type, en_pause: false, valeur: '', libelle: cle, aide: '', mini: null, maxi: null, unite: '',
    module: '', rang: 1, motif: '', modifie_par: '', modifie_le: '' }) as any;
  const liste = [r('itv_equipe', 'oui_non'), r('itv_equipe_depuis', 'memoire'), r('recouvrement', 'bool'), r('appels_par_passage', 'nombre')];
  assert.deepEqual(P.reglagesModifiables(liste).map((x: any) => x.cle), ['itv_equipe', 'appels_par_passage']);
});

console.log(`\n${n} essais passés.`);
