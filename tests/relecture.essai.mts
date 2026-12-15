// LES RELECTURES NE S'EMPILENT PAS (2026-12-15) — essais hors navigateur.
// Le 15/12 à 12h35, sous la pointe de 12h30, n8n mettait 40 à 70 s à répondre : chaque écran
// relançait sa lecture toutes les 5 s sans attendre la précédente, et les lectures s'empilaient
// sur le serveur (9 « etat » et 11 « statut » à la fois), ce qui l'enfonçait davantage.
// Lancer : npx -y tsx tests/relecture.essai.mts
import assert from 'node:assert/strict';

const R = await import('../src/lib/relecture.ts');
const A = await import('../src/lib/appelsEquipeApi.ts');

let n = 0;
const ok = async (nom: string, f: () => Promise<void> | void) => { await f(); n++; console.log('OK   ' + nom); };

await ok('une lecture en cours : les appels suivants ne partent pas', async () => {
  let lancees = 0;
  let finir: () => void = () => {};
  // La première lecture reste en attente jusqu'à `finir()` ; les suivantes répondent tout de suite.
  const lire = R.uneSeuleALaFois(() => { lancees++; return lancees === 1 ? new Promise<void>(r => { finir = r; }) : Promise.resolve(); });
  const p1 = lire(); const p2 = lire(); const p3 = lire();
  assert.equal(lancees, 1);
  finir(); await p1; await p2; await p3;
  await lire();
  assert.equal(lancees, 2, 'une fois la première finie, la suivante repart');
});
await ok('une lecture qui échoue libère la place', async () => {
  let lancees = 0;
  const lire = R.uneSeuleALaFois(async () => { lancees++; throw new Error('panne'); });
  await assert.rejects(lire());
  await assert.rejects(lire());
  assert.equal(lancees, 2);
});
await ok('cadences : 10 s quand une intervention est attendue, 20 s sinon', () => {
  assert.equal(R.CADENCE_ITV_ATTENDUE_MS, 10_000);
  assert.equal(R.CADENCE_ETAT_MS, 20_000);
});
await ok('la lecture de « Mes appels » attend 45 s avant « délai dépassé »', () => {
  assert.equal(A.DELAI_LECTURE_ETAT_MS, 45_000);
});

console.log(`\n${n} essais réussis.`);
