// Réserver ses mamans (2026-12-10) — essais de la logique de l'écran, hors navigateur.
// Lancer : npx tsx tests/reservations.essai.mts   (aucune donnée patiente affichée)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// localStorage minimal (le relais d'une absente vit dans le navigateur)
const magasin = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => magasin.get(k) ?? null, setItem: (k: string, v: string) => { magasin.set(k, String(v)); },
  removeItem: (k: string) => { magasin.delete(k); },
};

const L = await import('../src/lib/appelsEquipe.ts');
const API = await import('../src/lib/appelsEquipeApi.ts');
type Relance = import('../src/types.ts').Relance;

let n = 0;
const ok = (nom: string, f: () => void) => { f(); n++; console.log('OK   ' + nom); };

const AUJ = '2026-12-10';
const rel = (id: number, benef: string | null, echeance: string, extra: Partial<Relance> = {}): Relance =>
  ({ id, nom: 'N' + id, prenom: 'P', telephone: '06000000' + String(id).padStart(2, '0'), date_echeance: echeance,
     orthop_benef: benef, resolu_le: null, sorti_le: null, fin_application: null, ordonnance_deja_envoyee: false, ...extra } as unknown as Relance);
const resa = (login: string) => ({ par: login.toUpperCase(), login, le: '2026-12-10T08:00:00Z', origine: 'choix' as const, echeance_ref: '2026-12-01' });
const t = (r: Relance) => ({ r } as unknown as import('../src/lib/appelsEquipe.ts').TacheEquipe);

ok('cleFiche : seulement des chiffres', () => {
  assert.equal(L.cleFiche(rel(1, '173660', AUJ)), '173660');
  for (const b of [null, '', '12a', ' 12 3']) assert.equal(L.cleFiche(rel(1, b as string | null, AUJ)), null);
});

const R = { '111': resa('a'), '222': resa('b'), '333': resa('c') };
const libre = t(rel(1, '999', '2026-12-01')), aMoi = t(rel(2, '111', '2026-12-01')), aB = t(rel(3, '222', '2026-12-01')), aC = t(rel(4, '333', '2026-12-01'));

ok('reservationDe : la fiche du dossier', () => {
  assert.equal(L.reservationDe(aB, R)?.login, 'b');
  assert.equal(L.reservationDe(libre, R), null);
  assert.equal(L.reservationDe(aB, undefined), null);
});

ok('responsable : admin et facturation (Samah), pas une agente du recouvrement', () => {
  assert.equal(L.estResponsable('admin'), true);
  assert.equal(L.estResponsable('facturation'), true);
  assert.equal(L.estResponsable('recouvrement'), false);
  assert.equal(L.estResponsable(undefined), false);
});

ok('le relais n’existe plus (2026-12-10) : ni peutPiocher, ni lireRelais, ni ecrireRelais', () => {
  for (const nom of ['peutPiocher', 'lireRelais', 'ecrireRelais']) assert.equal(typeof (L as Record<string, unknown>)[nom], 'undefined', nom);
});

ok('confirmation d’appel : seulement pour la maman d’une autre', () => {
  assert.equal(L.confirmationAppel('Léa D.', { par: 'Nadia', aMoi: false }), 'Léa D. est réservée par Nadia. L’appeler quand même ?');
  assert.equal(L.confirmationAppel('Léa D.', { par: 'Camille', aMoi: true }), null);
  assert.equal(L.confirmationAppel('Léa D.', null), null);
  assert.equal(L.confirmationAppel('Léa D.', undefined), null);
});

ok('dansLeFiltre : miennes et libres, une collègue, libres, toutes', () => {
  assert.deepEqual([libre, aMoi, aB].map(x => L.dansLeFiltre(x, 'miennes_et_libres', 'a', R)), [true, true, false]);
  assert.deepEqual([libre, aMoi, aB].map(x => L.dansLeFiltre(x, { collegue: 'b' }, 'a', R)), [false, false, true]);
  assert.deepEqual([libre, aMoi, aB].map(x => L.dansLeFiltre(x, 'libres', 'a', R)), [true, false, false]);
  assert.deepEqual([libre, aMoi, aB].map(x => L.dansLeFiltre(x, 'miennes', 'a', R)), [false, true, false]);
  assert.deepEqual([libre, aMoi, aB].map(x => L.dansLeFiltre(x, 'toutes', 'a', R)), [true, true, true]);
});

ok('fichesReservables : une entrée par fiche, fenêtre J+4 → J+29, exclusions', () => {
  const rs = [
    rel(10, '500', '2026-12-07'), rel(11, '500', '2026-12-01'),          // même fiche, deux dossiers
    rel(12, '501', '2026-12-08'),                                       // écart 2 : hors fenêtre
    rel(13, '502', '2026-11-11'),                                       // écart 29 : hors fenêtre
    rel(14, '503', '2026-11-12'),                                       // écart 28 : J+29, dedans
    rel(15, '504', '2026-12-05', { resolu_le: '2026-12-09' } as Partial<Relance>),
    rel(16, '505', '2026-12-05', { sorti_le: '2026-12-09' } as Partial<Relance>),
    rel(17, '506', '2026-12-05', { fin_application: '2027-01-01' } as Partial<Relance>),
    rel(18, '507', '2026-12-05', { ordonnance_deja_envoyee: true } as Partial<Relance>),
    rel(19, '508', '2026-12-05', { telephone: '' } as Partial<Relance>),
    rel(20, null, '2026-12-05'),
  ];
  const f = L.fichesReservables(rs, AUJ, { ...L.DEMO_VIDE, reservations: { '503': resa('b') } });
  assert.deepEqual(f.map(x => x.benef).sort(), ['500', '503']);
  const f500 = f.find(x => x.benef === '500')!;
  assert.deepEqual([...f500.ids].sort(), [10, 11]);
  assert.equal(f500.reservation, null);
  assert.equal(f.find(x => x.benef === '503')!.reservation?.login, 'b');
  assert.equal(f[0].benef, '503', 'triées du plus avancé (J+29) au moins avancé');
});

ok('dansLeFiltre : « Patiente suivante » sert ce que montre le filtre, « Mamans de b » compris', () => {
  assert.equal(L.dansLeFiltre(aB, 'miennes_et_libres', 'a', R), false);
  assert.equal(L.dansLeFiltre(aB, { collegue: 'b' }, 'a', R), true);
  assert.equal(L.dansLeFiltre(aB, 'toutes', 'a', R), true);
  assert.equal(L.dansLeFiltre(aC, { collegue: 'b' }, 'a', R), false);
});

ok('reservationsUtilisables : seulement si les relances portent la fiche ORTHOP', () => {
  assert.equal(L.reservationsUtilisables([rel(1, '500', '2026-12-01')], undefined), false);
  assert.equal(L.reservationsUtilisables([rel(1, '500', '2026-12-01')], {}), true);
  assert.equal(L.reservationsUtilisables([rel(1, null, '2026-12-01'), rel(2, null, '2026-12-01')], R), false);
  assert.equal(L.reservationsUtilisables([], R), true);
});

ok('repartitionReservations : par agente, et les libres', () => {
  const rp = L.repartitionReservations([libre, aMoi, aB, aC, t(rel(5, '111', '2026-12-01'))], R);
  assert.equal(rp.libres, 1);
  assert.equal(rp.parLogin.find(x => x.login === 'a')?.total, 2);
  assert.equal(rp.parLogin.find(x => x.login === 'b')?.par, 'B');
});

ok('etatVersDemo : recopie les réservations ; absentes d’un serveur d’avant', () => {
  const e = { jour: AUJ, moi: { par: 'A', login: 'a' }, lignes: [], comptes: {} };
  assert.deepEqual(API.etatVersDemo({ ...e, reservations: R } as never, [], {}).reservations, R);
  assert.equal(API.etatVersDemo(e as never, [], {}).reservations, undefined);
});

{
  // Lots de 200 : un faux serveur qui répond « réservées » pour les fiches reçues, refuse le 3e lot.
  const appels: string[][] = [];
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = (async (_u: string, o: { body: string }) => {
    const c = JSON.parse(o.body); appels.push(c.benefs ?? []);
    const corps = c.action === 'reserver' ? { ok: true, reservees: c.benefs.slice(1), deja: [{ benef: c.benefs[0], par: 'B' }], hors_file: [] }
      : c.action === 'rendre' ? { ok: true, rendues: c.benefs } : { ok: true, modifiees: (c.benefs ?? []).length };
    return new Response(JSON.stringify(corps), { status: 200 });
  }) as never;
  const fiches = Array.from({ length: 450 }, (_, i) => String(10000 + i));
  const rr = await API.reserverFiches('jeton', fiches);
  ok('reserverFiches : 450 fiches → 3 lots (200, 200, 50), réponses agrégées', () => {
    assert.deepEqual(appels.map(x => x.length), [200, 200, 50]);
    assert.ok(rr.ok && rr.data.reservees.length === 447 && rr.data.deja.length === 3 && rr.data.hors_file.length === 0);
  });
  appels.length = 0;
  ok('rendre n’existe plus (2026-12-10) : seule la responsable réattribue', () => {
    assert.equal(typeof (API as Record<string, unknown>).rendreFiches, 'undefined');
  });
  const ra = await API.reattribuerFiches('jeton', { benefs: fiches.slice(0, 250), a: 'b' });
  ok('reattribuerFiches : 250 → 2 lots, modifiées additionnées', () => { assert.ok(ra.ok && ra.data.modifiees === 250); assert.deepEqual(appels.map(x => x.length), [200, 50]); });
  appels.length = 0;
  const rde = await API.reattribuerFiches('jeton', { de: 'b', a: null });
  ok('reattribuerFiches par agente : un seul appel, sans fiches', () => { assert.ok(rde.ok); assert.equal(appels.length, 1); });
  // Un lot refusé : la réponse le dit, avec ce qui est déjà passé.
  let n = 0;
  globalThis.fetch = (async (_u: string, o: { body: string }) => {
    const c = JSON.parse(o.body); n++;
    return new Response(JSON.stringify(n === 2 ? { ok: false, erreur: 'refusé' } : { ok: true, reservees: c.benefs, deja: [], hors_file: [] }), { status: 200 });
  }) as never;
  const rk = await API.reserverFiches('jeton', fiches);
  ok('reserverFiches : un lot refusé → ok:false, et on s’arrête là', () => { assert.ok(!rk.ok && /refusé/.test(rk.erreur) && n === 2); });
  globalThis.fetch = vraiFetch;
}
{
  const P = await import('../src/lib/pilotageEquipe.ts');
  // Trois mamans à J+12 (écart 11, étape de l'équipe) : une à A, une à B, une libre.
  const rs = [rel(31, '700', '2026-11-29'), rel(32, '701', '2026-11-29'), rel(33, '702', '2026-11-29')];
  const resas = { '700': resa('a'), '701': resa('b') };
  const avec = P.avanceeFile(rs, AUJ, { ...L.DEMO_VIDE, reservations: resas, taches: { ['31|' + AUJ]: { resultat: 'messagerie' } } }, ['A', 'B', 'C']);
  ok('avanceeFile : avec réservations, la file par agente (par) et les non réservées', () => {
    assert.equal(avec.total, 3);
    assert.deepEqual(avec.parAgent?.map(x => [x.nom, x.total, x.faites]), [['A', 1, 1], ['B', 1, 0], ['C', 0, 0]]);
    assert.equal(avec.aPrendre, 1);
  });
  const avant = P.avanceeFile(rs, AUJ, { ...L.DEMO_VIDE, premiers: { '31': { par: 'A', le: '2026-12-01T09:00:00Z' } } }, ['A', 'B']);
  ok('avanceeFile : sans réservations, l’ancienne attitrée', () => {
    assert.deepEqual(avant.parAgent?.map(x => [x.nom, x.total]), [['A', 1], ['B', 0]]);
    assert.equal(avant.aPrendre, 2);
  });
}
// L'invariant sur les VRAIES données du 09/12 (relances + état serveur), si elles sont là.
const DONNEES = 'C:/Users/Haja/AppData/Local/Temp/claude/760ac655e257269b/8cc4cc18-82f1-475c-9b72-d00d7a017a0c/scratchpad/verif-file/donnees.json';
if (existsSync(DONNEES)) {
  ok('invariant sur données réelles : chaque ligne dans exactement un groupe, pour chaque agente', () => {
    const d = JSON.parse(readFileSync(DONNEES, 'utf8'));
    // La fiche ORTHOP de chaque dossier (relevée en base : numéros seulement), comme la renverra l'API.
    const FICHES = DONNEES.replace('donnees.json', 'fiches.json');
    assert.ok(existsSync(FICHES), 'fiches.json manquant');
    const fichesParId: Record<string, string> = JSON.parse(readFileSync(FICHES, 'utf8').replace(/^\uFEFF/, ''));
    for (const r of d.relances.relances) r.orthop_benef = fichesParId[String(r.id)] ?? null;
    const base = API.etatVersDemo(d.etat, d.relances.relances, {});
    const fiches = [...new Set(d.relances.relances.map((r: Relance) => L.cleFiche(r)).filter(Boolean))] as string[];
    const reservations: Record<string, ReturnType<typeof resa>> = {};
    fiches.forEach((b, i) => { if (i % 4 !== 3) reservations[b] = resa(['a', 'b', 'c'][i % 4]); });
    const demo = { ...base, reservations };
    const file = L.fileDuJour(d.relances.relances, d.etat.jour, demo).taches.filter(x => x.groupe !== 'anciens');
    assert.ok(file.length > 100);
    // L'essai ne vaut que si une bonne part de la file est réellement réservée.
    const reservees = file.filter(x => L.reservationDe(x, reservations)).length;
    assert.ok(reservees > file.length / 2, 'réservées : ' + reservees + ' sur ' + file.length);
    for (const moi of ['a', 'b', 'c']) {
      const groupes = ['miennes', 'libres', ...['a', 'b', 'c'].filter(x => x !== moi).map(x => ({ collegue: x }))] as const;
      for (const x of file) assert.equal(groupes.filter(g => L.dansLeFiltre(x, g as never, moi, reservations)).length, 1);
      const piochables = file.filter(x => L.dansLeFiltre(x, 'miennes_et_libres', moi, reservations));
      assert.ok(piochables.every(x => { const r = L.reservationDe(x, reservations); return !r || r.login === moi; }));
    }
  });
}
console.log(n + ' essais passés');
