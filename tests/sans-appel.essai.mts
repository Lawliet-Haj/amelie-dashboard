// Mettre à jour un dossier SANS APPELER (2026-12-10) — essais de la logique de l'écran, hors navigateur.
// Demande de l'équipe : pouvoir choisir un résultat (tous les résultats) sans avoir appelé, pour les
// dossiers qui n'ont pas besoin d'un appel. Une telle mise à jour est marquée « sans appel » et ne
// compte PAS comme un appel dans « Activité équipe ».
// Lancer : npx tsx tests/sans-appel.essai.mts   (aucune donnée patiente affichée)
import assert from 'node:assert/strict';

const magasin = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => magasin.get(k) ?? null, setItem: (k: string, v: string) => { magasin.set(k, String(v)); },
  removeItem: (k: string) => { magasin.delete(k); },
};

const L = await import('../src/lib/appelsEquipe.ts');
const API = await import('../src/lib/appelsEquipeApi.ts');
const P = await import('../src/lib/pilotageEquipe.ts');
const C = await import('../src/lib/parcours.ts');

let n = 0;
const ok = (nom: string, f: () => void) => { f(); n++; console.log('OK   ' + nom); };

ok('verrou : sans appel ni résultat, les résultats restent grisés', () => {
  assert.equal(L.resultatsVerrouilles({ dejaFait: false, sansAppel: false, resteSecondes: null }), true);
});
ok('verrou : « Mettre à jour sans appeler » débloque tous les résultats tout de suite', () => {
  assert.equal(L.resultatsVerrouilles({ dejaFait: false, sansAppel: true, resteSecondes: null }), false);
});
ok('verrou : après « Appeler », 15 secondes d’attente, puis débloqué', () => {
  assert.equal(L.resultatsVerrouilles({ dejaFait: false, sansAppel: false, resteSecondes: 7 }), true);
  assert.equal(L.resultatsVerrouilles({ dejaFait: false, sansAppel: false, resteSecondes: 0 }), false);
});
ok('verrou : une correction d’un résultat déjà noté n’attend pas', () => {
  assert.equal(L.resultatsVerrouilles({ dejaFait: true, sansAppel: false, resteSecondes: null }), false);
});

const ligne = (extra: Record<string, unknown> = {}) => ({
  id: 1, relance_id: 5, jour: '2026-12-10', jour_parcours: 12, pris_par: 'Camille', pris_par_login: 'camille',
  pris_le: '2026-12-10T09:00:00Z', appele_le: null, resultat: 'jointe_deja', date_resultat: null, commentaire: null,
  fait_par: 'Camille', fait_par_login: 'camille', fait_le: '2026-12-10T09:01:00Z', leve_le: null, leve_par: null,
  leve_motif: null, ...extra,
}) as unknown as import('../src/lib/appelsEquipeApi.ts').LigneEquipe;

ok('ligne du serveur : « sans appel » passe à l’écran', () => {
  assert.equal(API.ligneVersTache(ligne({ sans_appel: true })).sansAppel, true);
  assert.equal(API.ligneVersTache(ligne({ sans_appel: false })).sansAppel, undefined);
  assert.equal(API.ligneVersTache(ligne()).sansAppel, undefined);   // serveur d'avant : rien
});

ok('activité : une mise à jour sans appel n’est pas un appel', () => {
  const t = P.totaux([
    { resultat: 'jointe_deja', n: 2, sans_appel: true },
    { resultat: 'messagerie', n: 1 },
    { resultat: 'refus', n: 1, sans_appel: true },
  ], []);
  assert.equal(t.notes, 1);
  assert.equal(t.jointes, 0);
  assert.equal(t.declarees, 0);
  assert.equal(t.sorties, 0);
  assert.equal(t.sansReponse, 1);
  assert.equal(t.sansAppel, 3);
});

ok('activité : par personne, les mises à jour sans appel comptées à part', () => {
  const s = { du: '2026-12-10', au: '2026-12-10', aujourdhui: '2026-12-10', admin: true, moi: { par: 'A', login: 'a' }, recues: [],
    appels: [{ jour: '2026-12-10', par: 'A', moi: true, resultat: 'jointe_deja', n: 2, sans_appel: true },
             { jour: '2026-12-10', par: 'A', moi: true, resultat: 'messagerie', n: 3 }] } as unknown as import('../src/lib/appelsEquipeApi.ts').StatsEquipe;
  const [[qui, t]] = P.parPersonne(s);
  assert.equal(qui, 'A');
  assert.equal(t.notes, 3);
  assert.equal(t.sansAppel, 2);
});

ok('activité : jour par jour et répartition ignorent les mises à jour sans appel', () => {
  const appels = [{ jour: '2026-12-10', par: 'A', moi: true, resultat: 'jointe_deja', n: 2, sans_appel: true },
                  { jour: '2026-12-10', par: 'A', moi: true, resultat: 'jointe_deja', n: 1 }] as unknown as import('../src/lib/appelsEquipeApi.ts').LigneStat[];
  const [j] = P.parJour(appels, '2026-12-10', '2026-12-10');
  assert.deepEqual([j.jointes, j.autres, j.lances], [1, 0, 0]);
  assert.deepEqual(P.repartition(appels).filter(x => x.n > 0).map(x => [x.code, x.n]), [['jointe_deja', 1]]);
});

ok('démo : une tâche notée sans appel donne une ligne « sans appel »', () => {
  const s = P.statsDemo({ '5|2026-12-10': { resultat: 'jointe_deja', faitPar: 'Camille', faitLe: '2026-12-10T09:01:00Z', sansAppel: true } },
    [], '2026-12-10', '2026-12-10', 'Camille');
  assert.equal(s.appels.length, 1);
  assert.equal(s.appels[0].sans_appel, true);
  assert.equal(P.totaux(s.appels, []).sansAppel, 1);
});

ok('dernier appel de l’équipe : la mise à jour sans appel est signalée', () => {
  const d = L.derniersDesTaches({ '5|2026-12-10': { resultat: 'refus', faitPar: 'Camille', faitLe: '2026-12-10T09:01:00Z', sansAppel: true } });
  assert.equal(d['5'].sans_appel, true);
});

ok('parcours : la ligne dit « Mise à jour sans appel », pas « Appel de l’équipe »', () => {
  const h = { lignes: [{ id: 5, nom: 'N', prenom: 'P', date_echeance: '2026-12-01', importe_le: '2026-12-01T08:00:00Z', call_history: [] }],
    evenements: [], traitements: [] } as unknown as Parameters<typeof C.chronologie>[0];
  const evts = C.chronologie(h, '2026-12-10', [ligne({ sans_appel: true })]).flatMap(d => d.evenements).filter(e => e.type === 'equipe');
  assert.equal(evts.length, 1);
  assert.match(evts[0].titre, /^Mise à jour sans appel \(Camille\) — Dit l’avoir envoyée/);
  const avecAppel = C.chronologie(h, '2026-12-10', [ligne()]).flatMap(d => d.evenements).filter(e => e.type === 'equipe');
  assert.match(avecAppel[0].titre, /^Appel de l’équipe \(Camille\)/);
});

ok('« Ordonnance reçue » : proposée seulement sans appel', () => {
  assert.equal(L.resultatsProposes(false).some(r => r.code === 'ordonnance_recue'), false);
  assert.equal(L.resultatsProposes(true).some(r => r.code === 'ordonnance_recue'), true);
  assert.equal(L.resultatsProposes(true).length, L.RESULTATS.length);
});

ok('« Ordonnance reçue » : jamais dans la répartition des appels', () => {
  assert.equal(P.repartition([{ resultat: 'messagerie', n: 1 }]).some(x => x.code === 'ordonnance_recue'), false);
  const t = P.totaux([{ resultat: 'ordonnance_recue', n: 1, sans_appel: true }], []);
  assert.deepEqual([t.notes, t.sorties, t.sansAppel], [0, 0, 1]);
});

console.log(`\n${n} essais passés`);
