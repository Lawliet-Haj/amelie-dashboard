import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { RefreshCw, Info, Award, Users, User, FlaskConical, CalendarRange, ListChecks } from 'lucide-react';
import type { AuthUser, Relance } from '../types';
import { estResponsable, resultatParCode, lireDemo, lireModeEquipe, derniersDesTaches, premiersDesTaches, COLLEGUES_DEMO, type EtatTache } from '../lib/appelsEquipe';
import { ParcoursPatiente } from './ParcoursPatiente';
import { statsEquipe, lireEtatEquipe, etatVersDemo, type StatsEquipe, type RecueStat, type EtatServeur } from '../lib/appelsEquipeApi';
import { fetchRelances } from '../lib/relancesApi';
import {
  PERIODES, bornes, totaux, taux, parPersonne, parJour, statsDemo, joursEntre, FENETRE_RECUE_JOURS,
  periodeAvant, AVANT, ecart, periodeVide, personnes, dePersonne, deMoi, rendement, delaiMoyen,
  parEtape, parHeure, PEU_D_APPELS, verifierPeriode, JOURS_MAX_PERIODE, repartition, entonnoir, avanceeFile,
  type Periode, type Totaux, type PartResultat, type Etage, type LigneHeure, type AvanceeFile,
} from '../lib/pilotageEquipe';
import { aujourdhuiIso, formatDate, formatDateLongue, formatJourCourt } from '../lib/format';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/**
 * LES TABLEAUX DE BORD DE L'ÉQUIPE (lot 4, réunion du 2026-12-02) — entrée de menu « Activité
 * équipe » depuis le 2026-12-03 (c'était un onglet de « Mes appels »).
 *
 *   « Mon activité » : chaque conseillère. Le chiffre qui compte : les mamans qui ont envoyé leur
 *                      ordonnance APRÈS son appel. ⚠️ (2026-12-08) Rien de l'équipe, ni total ni file
 *                      du jour : une conseillère ne voit que sa propre activité (demande de l'utilisateur).
 *   « Équipe »       : l'admin. Les mêmes chiffres par conseillère et jour par jour, et un FILTRE
 *                      pour ne regarder qu'une conseillère (2026-12-03).
 *
 * Ajouts du 2026-12-03, tous calculés sur ce que `stats` renvoie déjà (aucun changement serveur) :
 * l'écart avec la période d'avant, le rendement (ordonnances pour 100 jointes), le délai moyen.
 * Ajouts du 2026-12-04 (serveur `stats` enrichi) : les appels par étape du parcours et par heure
 * de l'appel ; et UN appel par patiente-jour même quand elle a plusieurs dossiers.
 *
 * ⚠️ Le masquage des noms des collègues est fait par le SERVEUR (`stats`), pas ici.
 * ⚠️ « Reçue après un appel » ≠ « grâce à l'appel » : l'IA, les SMS et les mails ont pu jouer aussi.
 */

// Deux séries, slots 1 et 2 de la palette de référence (validées : CVD ΔE 26,6, vision normale 35,2).
// L'orange est sous 3:1 sur blanc : légende + tableau des chiffres jour par jour à côté.
const SERIE_JOINTES = '#257de0';
const SERIE_AUTRES = '#f47230';
// L'entonnoir : ordinal, UNE teinte en quatre clartés (rampe bleue 600 → 250, validée « --ordinal » :
// clarté monotone, écarts visibles, l'étage le plus clair à 2,06:1). Chaque chiffre est écrit en texte.
const ENTONNOIR = ['#1757ac', '#257de0', '#519ced', '#84b9f3'];
const GRIS_PRUDENCE = '#a9bccd';

const carte: React.CSSProperties = { background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', overflow: 'hidden' };
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 12px', fontSize: 11, fontWeight: 700, letterSpacing: '.3px', textTransform: 'uppercase', color: 'var(--muted)', background: '#f8fafc', borderBottom: '1px solid var(--border)' };
const td: React.CSSProperties = { padding: '8px 12px', fontSize: 13, color: 'var(--text-2)', borderBottom: '1px solid var(--blue-faint)', verticalAlign: 'top' };
const titre: React.CSSProperties = { fontFamily: 'Lexend,sans-serif', fontSize: 14, fontWeight: 800, margin: '18px 0 8px', color: 'var(--text)' };
const nomDe = (r: { nom: string | null; prenom: string | null }) => [r.nom, r.prenom].filter(Boolean).join(' ') || '—';
const libelle = (code: string | null) => (code ? resultatParCode(code)?.libelle ?? code : 'lancé, rien noté');
const virgule = (n: number) => String(n).replace('.', ',');

function Tuile({ n, l, sous, evol, fort }: { n: string | number; l: string; sous?: string; evol?: string; fort?: boolean }) {
  return (
    <div style={{ background: fort ? 'var(--st-ok-bg)' : 'white', border: `1px solid ${fort ? 'var(--st-ok-bd)' : 'var(--border)'}`, borderRadius: 'var(--r-lg)', padding: '12px 14px' }}>
      <div style={{ fontFamily: 'Lexend,sans-serif', fontSize: 22, fontWeight: 800, color: fort ? 'var(--st-ok-fg)' : 'var(--text)' }}>{n}</div>
      <div style={{ fontSize: 12, color: fort ? 'var(--st-ok-fg)' : 'var(--muted)', marginTop: 2 }}>{l}</div>
      {sous && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{sous}</div>}
      {evol && <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 4, fontWeight: 600 }}>{evol}</div>}
    </div>
  );
}
const grille: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 };

/** Les appels jour par jour : jointes / autres résultats, empilés. Un seul axe, des entiers. */
function BarresParJour({ jours }: { jours: { jour: string; jointes: number; autres: number; lances: number }[] }) {
  const court = jours.length <= 7;
  // Un graphique vide ressemble à une panne : on le dit en une phrase.
  if (jours.every(j => !j.jointes && !j.autres && !j.lances)) {
    return <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Aucun appel sur la période.</p>;
  }
  const data = {
    labels: jours.map(j => (court ? formatJourCourt(j.jour) : formatDate(j.jour).slice(0, 5))),
    datasets: [
      { label: 'Jointes', data: jours.map(j => j.jointes), backgroundColor: SERIE_JOINTES },
      { label: 'Autres résultats', data: jours.map(j => j.autres), backgroundColor: SERIE_AUTRES },
    ].map(d => ({ ...d, stack: 'appels', borderRadius: 4, borderSkipped: 'start' as const, borderColor: '#ffffff', borderWidth: { top: 2 }, maxBarThickness: 28 })),
  };
  return (
    <>
      <div style={{ height: 220 }}>
        <Bar data={data} options={{
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, color: '#334155', font: { size: 12 } } },
            tooltip: { callbacks: { footer: items => 'Total : ' + items.reduce((s, i) => s + Number(i.raw || 0), 0) + ' appels notés' } },
          },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { color: '#55738c', font: { size: 11 }, maxRotation: 0, autoSkip: true } },
            y: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: '#55738c', font: { size: 11 } }, grid: { color: '#eef2f7' }, border: { display: false } },
          },
        }} aria-label="Appels notés par jour : jointes et autres résultats" role="img" />
      </div>
      {/* Le tableau à côté du graphique : les chiffres exacts, et l'identité des séries sans la couleur. */}
      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--blue)', fontWeight: 600 }}>Voir les chiffres jour par jour</summary>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}>
          <thead><tr><th style={th}>Jour</th><th style={th}>Jointes</th><th style={th}>Autres résultats</th><th style={th}>Lancés sans résultat</th></tr></thead>
          <tbody>
            {jours.map(j => (
              <tr key={j.jour}><td style={td}>{formatJourCourt(j.jour)}</td><td style={td}>{j.jointes}</td><td style={td}>{j.autres}</td><td style={td}>{j.lances}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

/**
 * Un taux de contact : le chiffre, et une barre fine (une seule série, la couleur des « jointes » du
 * graphique). Le chiffre est toujours écrit : la barre n'est qu'un repère. Sous PEU_D_APPELS appels
 * notés, barre et chiffre passent en gris — la légende sous le tableau le dit.
 */
function Taux({ t }: { t: Totaux }) {
  if (!t.notes) return <span style={{ color: 'var(--muted)' }}>—</span>;
  const p = taux(t);
  const peu = t.notes < PEU_D_APPELS;
  return (
    <span title={peu ? `Moins de ${PEU_D_APPELS} appels notés : à lire avec prudence` : undefined}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 130 }}>
      <span aria-hidden style={{ flex: '1 1 80px', height: 8, borderRadius: 4, background: '#eef2f7', overflow: 'hidden' }}>
        <span style={{ display: 'block', width: p + '%', height: '100%', borderRadius: 4, background: peu ? '#a9bccd' : SERIE_JOINTES }} />
      </span>
      <span style={{ fontVariantNumeric: 'tabular-nums', color: peu ? 'var(--muted)' : 'var(--text)', fontWeight: 700, minWidth: 40, textAlign: 'right' }}>{p} %</span>
    </span>
  );
}

const sousTitre: React.CSSProperties = { fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 };
const legendeTaux = <p style={{ margin: 0, padding: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>Taux de contact : patientes jointes sur appels notés. En gris : moins de {PEU_D_APPELS} appels notés, à lire avec prudence.</p>;
const pctDe = (n: number, sur: number) => (sur ? Math.round(n / sur * 100) : 0);
const pluriel = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un);

/** Un sélecteur à segments (qui, période, onglets d'un graphique). */
const segment = (actif: boolean): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 30, borderRadius: 8, cursor: 'pointer', border: 'none',
  fontFamily: 'Lexend,sans-serif', fontSize: 12.5, fontWeight: actif ? 800 : 600,
  background: actif ? 'white' : 'transparent', color: actif ? 'var(--blue-dark)' : 'var(--text-2)', boxShadow: actif ? '0 1px 3px rgba(0,0,0,.1)' : 'none',
});
const barreSegments: React.CSSProperties = { display: 'inline-flex', gap: 2, background: '#f1f5f9', borderRadius: 10, padding: 3 };

/**
 * V1 (2026-12-08) — LA RÉPARTITION DES RÉSULTATS. Le retour demandait un camembert : huit résultats
 * s'y distinguent mal, d'où des barres sur une même ligne de base, du plus fréquent au plus rare,
 * une seule couleur. Chaque barre a la longueur de sa part ; le nombre et la part sont écrits.
 */
/** Les mises à jour SANS APPEL (2026-12-10) : comptées à part, jamais parmi les appels. */
const texteSansAppel = (n: number) => `${n} ${pluriel(n, 'mise à jour sans appel', 'mises à jour sans appel')}, pas comptée${n > 1 ? 's' : ''} comme appel${n > 1 ? 's' : ''}`;
function Repartition({ parts, lances, sansAppel = 0 }: { parts: PartResultat[]; lances: number; sansAppel?: number }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) return <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Aucun résultat d’appel noté sur la période{sansAppel > 0 ? ` (${texteSansAppel(sansAppel)})` : ''}.</p>;
  return (
    <>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 7 }}>
        {parts.map(p => {
          const pct = pctDe(p.n, total);
          return (
            <li key={p.code} title={`${p.libelle} : ${p.n} ${pluriel(p.n, 'appel', 'appels')}, ${pct} % des appels notés`}
              style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 160px) minmax(60px, 1fr) 78px', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <span style={{ color: 'var(--text)', fontWeight: 600 }}>{p.libelle}</span>
              <span aria-hidden style={{ height: 10, borderRadius: 4, background: '#eef2f7', overflow: 'hidden' }}>
                {p.n > 0 && <span style={{ display: 'block', width: Math.max(2, pct) + '%', height: '100%', borderRadius: 4, background: SERIE_JOINTES }} />}
              </span>
              <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: p.n ? 'var(--text-2)' : 'var(--muted)' }}>
                <strong style={{ color: p.n ? 'var(--text)' : 'var(--muted)' }}>{p.n}</strong> · {pct} %
              </span>
            </li>
          );
        })}
      </ul>
      <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--muted)' }}>
        Sur {total} {pluriel(total, 'appel noté', 'appels notés')}
        {lances > 0 && <>, sans compter {lances} {pluriel(lances, 'appel lancé', 'appels lancés')} sans résultat noté</>}.
        {sansAppel > 0 && <> En plus : {texteSansAppel(sansAppel)}.</>}
      </p>
    </>
  );
}

/**
 * V1 (2026-12-08) — L'ENTONNOIR, de l'appel à l'ordonnance. Chaque étage est rapporté aux appels
 * notés. ⚠️ Le dernier n'est pas un sous-ensemble du précédent (une ordonnance reçue sur la période
 * peut suivre un appel plus ancien) : sur une seule journée il est grisé et l'écran le dit.
 */
function Entonnoir({ etages, plusieursJours }: { etages: Etage[]; plusieursJours: boolean }) {
  const base = etages[0]?.n ?? 0;
  if (!base) return <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Aucun appel noté sur la période.</p>;
  return (
    <>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
        {etages.map((e, i) => {
          const pct = pctDe(e.n, base);
          const prudence = e.cle === 'recues' && !plusieursJours;
          return (
            <li key={e.cle} title={i ? `${e.libelle} : ${e.n}, soit ${pct} % des appels notés` : `${e.libelle} : ${e.n}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 13 }}>
                <span style={{ fontWeight: 700, color: 'var(--text)' }}>{e.libelle}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                  <strong style={{ color: 'var(--text)', fontSize: 14 }}>{e.n}</strong>{i > 0 && <> · {pct} %</>}
                </span>
              </div>
              <div aria-hidden style={{ height: 14, marginTop: 4, borderRadius: 4, background: '#eef2f7', overflow: 'hidden' }}>
                {e.n > 0 && <div style={{ width: Math.max(1, Math.min(100, pct)) + '%', height: '100%', borderRadius: 4, background: prudence ? GRIS_PRUDENCE : ENTONNOIR[i] }} />}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
                {prudence ? 'se lit sur 7 jours ou plus' : e.detail}
              </div>
            </li>
          );
        })}
      </ol>
      <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--muted)' }}>
        Les pourcentages sont rapportés aux appels notés. Le dernier étage compte les ordonnances reçues
        sur la période après un appel noté, qui peut dater d’avant la période.
      </p>
    </>
  );
}

/**
 * V1 (2026-12-08) — L'ÉVOLUTION PAR HEURE : un graphique, deux onglets (appels notés / patientes
 * jointes), une série à la fois donc une seule couleur et pas de légende. Les chiffres exacts restent
 * dans le tableau dessous (identité sans la couleur, et lecture d'écran).
 */
function ParHeure({ s, qui }: { s: StatsEquipe; qui: string }) {
  const heures = parHeure(s);
  const [onglet, setOnglet] = useState<'appels' | 'contacts'>('appels');
  const lignes = heures.filter((h): h is LigneHeure & { heure: number } => h.heure !== null);
  const valeurs = lignes.map(h => (onglet === 'appels' ? h.t.notes : h.t.jointes));
  const serie = onglet === 'appels' ? 'Appels notés' : 'Patientes jointes';
  return (
    <>
      <h3 style={titre}>{qui} par heure de l’appel <span style={sousTitre}>· quand on joint le plus de mamans (heure de Paris)</span></h3>
      <div style={carte}>
        {lignes.length > 0 && (
          <div style={{ padding: '12px 14px 4px' }}>
            <div role="tablist" aria-label="Ce que montre le graphique" style={barreSegments}>
              <button role="tab" aria-selected={onglet === 'appels'} onClick={() => setOnglet('appels')} style={segment(onglet === 'appels')}>Appels</button>
              <button role="tab" aria-selected={onglet === 'contacts'} onClick={() => setOnglet('contacts')} style={segment(onglet === 'contacts')}>Contacts</button>
            </div>
            <div style={{ height: 210, marginTop: 8 }}>
              <Bar data={{
                labels: lignes.map(h => `${h.heure}h`),
                datasets: [{ label: serie, data: valeurs, backgroundColor: SERIE_JOINTES, borderRadius: 4, borderSkipped: 'start' as const, maxBarThickness: 36 }],
              }} options={{
                responsive: true, maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: { callbacks: {
                    title: items => { const h = lignes[items[0]?.dataIndex ?? 0]; return h ? `${h.heure}h – ${h.heure + 1}h` : ''; },
                    label: item => {
                      const t = lignes[item.dataIndex]?.t;
                      if (!t) return '';
                      return onglet === 'appels'
                        ? `${t.notes} ${pluriel(t.notes, 'appel noté', 'appels notés')}${t.lances ? ` (+ ${t.lances} lancé${t.lances > 1 ? 's' : ''})` : ''}`
                        : `${t.jointes} ${pluriel(t.jointes, 'patiente jointe', 'patientes jointes')} sur ${t.notes} · ${taux(t)} %`;
                    },
                  } },
                },
                scales: {
                  x: { grid: { display: false }, ticks: { color: '#55738c', font: { size: 11 } } },
                  y: { beginAtZero: true, ticks: { precision: 0, color: '#55738c', font: { size: 11 } }, grid: { color: '#eef2f7' }, border: { display: false } },
                },
              }} aria-label={`${serie} par heure de l’appel`} role="img" />
            </div>
          </div>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
            <thead><tr><th style={th}>Heure</th><th style={th}>Appels notés</th><th style={th}>Jointes</th><th style={{ ...th, width: 260 }}>Taux de contact</th></tr></thead>
            <tbody>
              {heures.length === 0 && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={4}>Aucun appel sur la période.</td></tr>}
              {heures.map(h => (
                <tr key={String(h.heure)}>
                  <td style={{ ...td, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>{h.libelle}</td>
                  <td style={td}>{h.t.notes}{h.t.lances ? <span style={{ color: 'var(--muted)' }}> + {h.t.lances} lancé{h.t.lances > 1 ? 's' : ''}</span> : null}</td>
                  <td style={td}>{h.t.jointes}</td>
                  <td style={td}><Taux t={h.t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {heures.length > 0 && legendeTaux}
      </div>
    </>
  );
}

/**
 * V1 (2026-12-08) — OÙ EN EST LA FILE DU JOUR, comptée exactement comme l'en-tête de « Mes appels »
 * (`avanceeFile`), avec la répartition par conseillère attitrée quand l'équipe est connue.
 */
function CarteFileDuJour({ a, jour, erreur }: { a: AvanceeFile | null; jour: string; erreur: string }) {
  const pct = a && a.total ? Math.round(a.faites / a.total * 100) : 0;
  const chiffre = (n: number | string, l: string, couleur = 'var(--text)') => (
    <div style={{ minWidth: 110 }}>
      <div style={{ fontFamily: 'Lexend,sans-serif', fontSize: 20, fontWeight: 800, color: couleur, fontVariantNumeric: 'tabular-nums' }}>{n}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{l}</div>
    </div>
  );
  return (
    <div style={{ ...carte, padding: '12px 14px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'Lexend,sans-serif', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>
        <ListChecks size={15} style={{ color: 'var(--blue)' }} /> File du jour
        <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}>· {formatDateLongue(jour)} · toute l’équipe</span>
      </div>
      {erreur ? (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--st-echec-fg)' }}>File du jour illisible : {erreur}.</p>
      ) : !a ? (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--muted)' }}>Lecture de la file du jour… (la liste des relances est longue à charger)</p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', marginTop: 8 }}>
            {chiffre(a.total, 'patientes dans la file')}
            {chiffre(a.faites, 'appels notés', 'var(--st-ok-fg)')}
            {chiffre(a.restantes, a.enAppel ? `restantes, dont ${a.enAppel} en appel` : 'restantes')}
            {chiffre(a.total ? pct + ' %' : '—', 'de la file faite')}
          </div>
          <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Part de la file du jour déjà notée"
            style={{ height: 7, marginTop: 10, background: 'var(--blue-faint)', border: '1px solid var(--border)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: pct + '%', height: '100%', background: 'var(--st-ok-fg)' }} />
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
            Les mêmes chiffres que l’en-tête de « Mes appels » : rappels, J+4, J+7, J+11 à J+29. Les dossiers anciens n’y sont pas.
          </p>
          {/* (2026-12-08) La file par conseillère attitrée, ORTHOP, et en démo les mails simulés. */}
          {a.parAgent && a.parAgent.length > 0 && (
            <div style={{ marginTop: 10, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 420 }}>
                <thead><tr><th style={th}>{a.parReservation ? 'Agente' : 'Conseillère attitrée'}</th><th style={th}>{a.parReservation ? 'Ses mamans réservées' : 'Ses patientes'}</th><th style={th}>Faites</th><th style={th}>Restantes</th><th style={{ ...th, width: 200 }}>Avancée</th></tr></thead>
                <tbody>
                  {a.parAgent.map(x => {
                    const p = pctDe(x.faites, x.total);
                    return (
                      <tr key={x.nom}>
                        <td style={{ ...td, fontWeight: 700, color: 'var(--text)' }}>{x.nom}</td>
                        <td style={td}>{x.total}</td><td style={td}>{x.faites}</td><td style={td}>{x.total - x.faites}</td>
                        <td style={td}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: '100%' }}>
                            <span aria-hidden style={{ flex: 1, height: 8, borderRadius: 4, background: '#eef2f7', overflow: 'hidden' }}>
                              <span style={{ display: 'block', width: p + '%', height: '100%', borderRadius: 4, background: 'var(--st-ok-fg)' }} />
                            </span>
                            <span style={{ minWidth: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p} %</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {(a.aPrendre ?? 0) > 0 && (
                    <tr>
                      <td style={{ ...td, fontStyle: 'italic', color: 'var(--text-2)' }}>{a.parReservation ? 'Non réservées' : 'À prendre'}</td>
                      <td style={td}>{a.aPrendre}</td><td style={td}>—</td><td style={td}>{a.aPrendre}</td>
                      <td style={{ ...td, color: 'var(--muted)', fontSize: 12 }}>{a.parReservation ? 'personne ne les a encore réservées' : 'pas encore appelées par l’équipe'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
                {a.parReservation
                  ? 'Chaque agente réserve les mamans qu’elle suit de J+4 à J+29 (« Faites » : appel noté aujourd’hui). En cas d’absence, les collègues peuvent appeler ses mamans : tout reste tracé à leur nom.'
                  : 'Une patiente devient attitrée à la conseillère qui note le premier appel avec elle (le plus souvent à J+4), et le reste jusqu’à la fin du parcours. En cas d’absence, les collègues prennent le relais : tout reste tracé à leur nom.'}
              </p>
            </div>
          )}
          {a.aReporterOrthop !== undefined && (
            <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--text-2)' }}>
              <strong style={{ color: a.aReporterOrthop ? 'var(--st-attente-fg)' : 'var(--st-ok-fg)' }}>
                {a.aReporterOrthop ? `${a.aReporterOrthop} ${pluriel(a.aReporterOrthop, 'appel noté', 'appels notés')} pas encore reporté${a.aReporterOrthop > 1 ? 's' : ''} dans ORTHOP` : 'Tous les appels notés sont reportés dans ORTHOP'}
              </strong>
              {a.mails !== undefined
                ? <>{' · '}{a.mails} {pluriel(a.mails, 'mail parti', 'mails partis')} avec les notes (démonstration : rien n’est parti).</>
                : <>{' · '}Envoi des mails : pas encore activé (textes à valider).</>}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * POINTS 5 ET 6 (2026-12-04) : les mêmes appels par étape du parcours (et, depuis la V1, par heure
 * dans `ParHeure`). `s` est déjà réduit à la personne regardée (moi, une conseillère, ou l'équipe).
 */
function ParEtapeEtHeure({ s, qui }: { s: StatsEquipe; qui: string }) {
  const etapes = parEtape(s);
  const legende = legendeTaux;
  return (
    <>
      <h3 style={titre}>{qui} par étape du parcours <span style={sousTitre}>· à quel moment les appels rapportent le plus</span></h3>
      <div style={{ ...carte, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
          <thead><tr>
            <th style={th}>Étape</th><th style={th}>Appels notés</th><th style={th}>Jointes</th><th style={{ ...th, width: 200 }}>Taux de contact</th>
            <th style={th}>RDV / promesses</th><th style={th}>Dit l’avoir envoyée</th>
            <th style={th} title="Attribuées à l’étape du dernier appel noté avant l’ordonnance">Ordonnances reçues après</th>
          </tr></thead>
          <tbody>
            {etapes.length === 0 && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={7}>Aucun appel sur la période.</td></tr>}
            {etapes.map(e => (
              <tr key={e.cle}>
                <td style={{ ...td, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>{e.libelle}</td>
                <td style={td}>{e.t.notes}{e.t.lances ? <span style={{ color: 'var(--muted)' }}> + {e.t.lances} lancé{e.t.lances > 1 ? 's' : ''}</span> : null}</td>
                <td style={td}>{e.t.jointes}</td>
                <td style={td}><Taux t={e.t} /></td>
                <td style={td}>{e.t.engagements}</td>
                <td style={td}>{e.t.declarees}</td>
                <td style={{ ...td, fontWeight: 700, color: e.t.recues ? 'var(--st-ok-fg)' : 'var(--text-2)' }}>{e.t.recues}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {etapes.length > 0 && legende}
      </div>
    </>
  );
}

/** V1 : la répartition des résultats et l'entonnoir, côte à côte sur un écran large. */
function ResultatsEtEntonnoir({ s, t, plusieursJours }: { s: StatsEquipe; t: Totaux; plusieursJours: boolean }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12, marginTop: 18 }}>
      <section style={{ ...carte, padding: '12px 14px' }}>
        <h3 style={{ ...titre, margin: '0 0 10px' }}>Répartition des résultats</h3>
        <Repartition parts={repartition(s.appels)} lances={t.lances} sansAppel={t.sansAppel} />
      </section>
      <section style={{ ...carte, padding: '12px 14px' }}>
        <h3 style={{ ...titre, margin: '0 0 10px' }}>De l’appel à l’ordonnance</h3>
        <Entonnoir etages={entonnoir(t)} plusieursJours={plusieursJours} />
      </section>
    </div>
  );
}

/** La liste des ordonnances reçues après un appel (les miennes, ou toutes pour l'admin). */
function ListeRecues({ recues, avecQui, onParcours, vide }: {
  recues: RecueStat[]; avecQui: boolean; onParcours: (ids: number[], nom: string) => void; vide: string;
}) {
  if (recues.length === 0) return <p style={{ margin: 0, padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>{vide}</p>;
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr><th style={th}>Patiente</th>{avecQui && <th style={th}>Appelée par</th>}<th style={th}>Appel</th><th style={th}>Ordonnance reçue</th></tr></thead>
      <tbody>
        {recues.map((r, i) => (
          <tr key={(r.relance_id ?? 'x') + '|' + i}>
            <td style={td}>
              {r.relance_id
                ? <button onClick={() => onParcours([r.relance_id as number], nomDe(r))} title="Voir tout son parcours"
                    style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, color: 'var(--text)', textAlign: 'left' }}>{nomDe(r)}</button>
                : <span style={{ color: 'var(--muted)' }}>—</span>}
            </td>
            {avecQui && <td style={td}>{r.par ?? '—'}</td>}
            <td style={td}>{formatDate(r.appel_jour).slice(0, 5)} · {libelle(r.resultat)}</td>
            <td style={{ ...td, color: 'var(--st-ok-fg)', fontWeight: 600 }}>
              {formatDate(r.recue_le).slice(0, 5)}
              <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {joursEntre(r.appel_jour, r.recue_le) <= 0 ? 'le jour même' : `${joursEntre(r.appel_jour, r.recue_le)} j après`}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * LA PAGE DU MENU « Activité équipe » (2026-12-03 : sortie de « Mes appels », où elle était le
 * 7e onglet d'une rangée de files de travail, à trois clics).
 *
 * ⚠️ Elle ne charge PAS les relances (près de 7 Mo, l'écran Recouvrement) : en réel tout vient de
 *    l'action `stats`, une petite requête. D'où l'absence de la ligne « En ce moment » (file du
 *    jour, suspendues, liste rouge…) : ces chiffres sont les pastilles des onglets de « Mes appels ».
 * ⚠️ Elle SUIT le mode réel / démo choisi dans « Mes appels », sans le proposer. En démo, sans les
 *    relances, les ordonnances reçues ne sont pas calculées : le bandeau le dit.
 */
export function ActiviteEquipe({ user }: { user: AuthUser }) {
  const reel = useMemo(() => lireModeEquipe() === 'reel', []);
  const taches = useMemo(() => (reel ? {} : lireDemo().taches), [reel]);
  const [parcours, setParcours] = useState<{ ids: number[]; nom: string } | null>(null);
  const fermer = useCallback(() => setParcours(null), []);
  return (
    <div>
      {!reel && (
        <p role="note" style={{ margin: '0 0 14px', padding: '8px 12px', fontSize: 13, color: 'var(--st-attente-fg)', background: 'var(--st-attente-bg)', border: '1px solid var(--st-attente-bd)', borderRadius: 'var(--r-md)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <FlaskConical size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>Mode démo</strong> (choisi dans « Mes appels ») : ces chiffres sont ceux des essais faits dans ce navigateur, rien n’est enregistré.
            Les ordonnances reçues après un appel ne sont pas calculées ici, et les essais faits avant le 4 décembre
            n’ont pas gardé leur étape : ils sont comptés en « Étape inconnue ».
          </span>
        </p>
      )}
      <PilotageEquipe user={user} reel={reel} auj={aujourdhuiIso()} identite={user.nom || user.username} taches={taches} relances={[]}
        onParcours={(ids, nom) => setParcours({ ids, nom })} />
      {parcours && <ParcoursPatiente token={user.token} ids={parcours.ids} nom={parcours.nom} onClose={fermer} lectureSeule />}
    </div>
  );
}

function PilotageEquipe({ user, reel, auj, identite: identiteLocale, taches, relances, onParcours }: {
  user: AuthUser;
  reel: boolean;
  /** Le jour de travail (Paris). */
  auj: string;
  /** Mon nom : celui du jeton. En réel, celui que renvoie le serveur l'emporte (voir plus bas). */
  identite: string;
  /** Les appels notés en démo (ce navigateur). Ignorés en réel. */
  taches: Record<string, EtatTache>;
  /** En démo seulement, pour attribuer les ordonnances reçues. */
  relances: Relance[];
  onParcours: (ids: number[], nom: string) => void;
}) {
  // ⚠️ La vue « Équipe » (nominative) est réservée à l'admin. En démo, on joue tous les rôles.
  // Et la responsable facturation et recouvrement (2026-12-10) : le serveur lui rend aussi les noms.
  const voitEquipe = reel ? estResponsable(user.role) : true;
  const [vue, setVue] = useState<'moi' | 'equipe'>('moi');
  const [periode, setPeriode] = useState<Periode>('semaine');
  /** La période libre (V1, 2026-12-08) : appliquée seulement une fois vérifiée (`verifierPeriode`). */
  const [perso, setPerso] = useState<{ du: string; au: string } | null>(null);
  /** Le formulaire de la période libre : ouvert quand il porte un brouillon. */
  const [brouillon, setBrouillon] = useState<{ du: string; au: string } | null>(null);
  const [erreurPerso, setErreurPerso] = useState('');
  /** Le filtre de la vue « Équipe » : le nom d'une conseillère, ou `null` pour toute l'équipe. */
  const [qui, setQui] = useState<string | null>(null);
  const b = bornes(periode, auj, perso);
  const av = periodeAvant(b.du, b.au);
  const [serveur, setServeur] = useState<StatsEquipe | null>(null);
  const [serveurAvant, setServeurAvant] = useState<StatsEquipe | null>(null);
  const [erreur, setErreur] = useState('');
  const [relire, setRelire] = useState(0);

  useEffect(() => {
    if (!reel) return;
    let annule = false;
    const id = window.setTimeout(async () => {
      // La période d'avant ne sert qu'aux écarts : son échec n'empêche pas d'afficher le reste.
      const [r, ra] = await Promise.all([statsEquipe(user.token, b.du, b.au), statsEquipe(user.token, av.du, av.au)]);
      if (annule) return;
      if (r.ok) { setServeur(r.data); setErreur(''); } else setErreur(r.erreur);
      setServeurAvant(ra.ok ? ra.data : null);
    }, 0);
    return () => { annule = true; window.clearTimeout(id); };
  }, [reel, user.token, b.du, b.au, av.du, av.au, relire]);

  // ── V1 : la file du jour. Les relances (~7 Mo, lecture seule) sont lues une fois, puis à chaque
  // « Actualiser » ; en réel, l'état de l'équipe (petit) toutes les minutes. En démo, l'état est
  // celui de ce navigateur, avec la répartition par conseillère attitrée (maquette du 2026-12-08).
  const [relancesFile, setRelancesFile] = useState<Relance[] | null>(null);
  const [etatFile, setEtatFile] = useState<EtatServeur | null>(null);
  const [erreurFile, setErreurFile] = useState('');
  useEffect(() => {
    let annule = false;
    const id = window.setTimeout(async () => {
      const r = await fetchRelances(user.token);
      if (annule) return;
      if (r && Array.isArray(r.relances)) { setRelancesFile(r.relances); setErreurFile(''); }
      else setErreurFile('liste des relances injoignable');
    }, 0);
    return () => { annule = true; window.clearTimeout(id); };
  }, [user.token, relire]);
  useEffect(() => {
    if (!reel) return;
    let annule = false;
    const lire = async () => {
      const r = await lireEtatEquipe(user.token);
      if (annule) return;
      if (r.ok) setEtatFile(r.data); else setErreurFile(r.erreur);
    };
    const premier = window.setTimeout(() => { void lire(); }, 0);
    const id = window.setInterval(() => { void lire(); }, 60_000);
    return () => { annule = true; window.clearTimeout(premier); window.clearInterval(id); };
  }, [reel, user.token, relire]);
  const avancee = useMemo(() => {
    if (!relancesFile) return null;
    if (!reel) {
      const d = lireDemo();
      return avanceeFile(relancesFile, auj, { ...d, reservations: d.reservations ?? {}, derniers: derniersDesTaches(d.taches), premiers: premiersDesTaches(d.taches) }, [identiteLocale, ...COLLEGUES_DEMO], true);
    }
    if (!etatFile) return null;
    // Les bascules J+30 sont encore une maquette locale : celles de ce navigateur, comme « Mes appels ».
    // L'équipe vient du serveur (absente d'un serveur d'avant le 2026-12-08 : pas de répartition).
    return avanceeFile(relancesFile, etatFile.jour, etatVersDemo(etatFile, relancesFile, lireDemo().basculees), etatFile.equipe, false, etatFile.itvs);
  }, [reel, relancesFile, etatFile, auj, identiteLocale]);

  const demo = useMemo(() => (reel ? null : statsDemo(taches, relances, b.du, b.au, identiteLocale)), [reel, taches, relances, b.du, b.au, identiteLocale]);
  const demoAvant = useMemo(() => (reel ? null : statsDemo(taches, relances, av.du, av.au, identiteLocale)), [reel, taches, relances, av.du, av.au, identiteLocale]);
  // ⚠️ Des chiffres d'une AUTRE période ne s'affichent pas pendant le chargement de la nouvelle.
  const s = reel ? (serveur && serveur.du === b.du && serveur.au === b.au ? serveur : null) : demo;
  const sAvant = reel ? (serveurAvant && serveurAvant.du === av.du && serveurAvant.au === av.au ? serveurAvant : null) : demoAvant;
  // En réel, « (vous) » se lit sur le nom que le SERVEUR a enregistré sur les appels (celui du jeton).
  const identite = reel ? (serveur?.moi.par ?? identiteLocale) : identiteLocale;

  const sMoi = useMemo(() => (s ? deMoi(s) : null), [s]);
  const mesAppels = sMoi?.appels ?? [];
  const mesRecues = sMoi?.recues ?? [];
  const moi: Totaux | null = s ? totaux(mesAppels, mesRecues) : null;
  const moiAvant: Totaux | null = sAvant ? totaux(sAvant.appels.filter(l => l.moi), sAvant.recues.filter(r => r.moi)) : null;
  const equipe: Totaux | null = s ? totaux(s.appels, s.recues) : null;

  // La vue « Équipe », pour toute l'équipe ou pour la conseillère choisie.
  const noms = useMemo(() => personnes(s, sAvant), [s, sAvant]);
  const sVu = s && qui ? dePersonne(s, qui) : s;
  const sVuAvant = sAvant && qui ? dePersonne(sAvant, qui) : sAvant;
  const vu: Totaux | null = sVu ? totaux(sVu.appels, sVu.recues) : null;
  const vuAvant: Totaux | null = sVuAvant ? totaux(sVuAvant.appels, sVuAvant.recues) : null;

  const plusieursJours = b.du !== b.au;
  const vueEffective = voitEquipe ? vue : 'moi';

  /** « +8 par rapport à la veille ». Rien tant que la période d'avant n'est pas lue. */
  const evol = (k: keyof Totaux, t: Totaux | null, ta: Totaux | null) =>
    !t || !ta ? undefined : periodeVide(ta) ? `aucune activité ${AVANT[periode].sur}` : `${ecart(t[k], ta[k])} par rapport ${AVANT[periode].vs}`;
  /** Le rendement ne se lit que sur plusieurs jours (sur une journée, il peut dépasser 100). */
  const tuileRendement = (t: Totaux) => (plusieursJours
    ? <Tuile n={rendement(t) ?? '—'} l="ordonnances reçues pour 100 patientes jointes" sous={t.jointes ? `${t.recues} pour ${t.jointes} jointe${t.jointes > 1 ? 's' : ''}` : 'aucune patiente jointe'} />
    : <Tuile n="—" l="ordonnances reçues pour 100 patientes jointes" sous="se lit sur 7 ou 30 jours" />);
  const tuileDelai = (recues: RecueStat[]) => {
    const d = delaiMoyen(recues);
    return <Tuile n={d === null ? '—' : `${virgule(d)} j`} l="en moyenne entre le dernier appel et l’ordonnance"
      sous={recues.length ? `sur ${recues.length} ordonnance${recues.length > 1 ? 's' : ''}` : 'aucune ordonnance sur la période'} />;
  };
  const rendementTxt = (t: Totaux) => (plusieursJours ? rendement(t) ?? '—' : '—');
  /** V1 : les promesses d'envoi, et les RDV / promesses de paiement détaillés. */
  const tuileVaEnvoyer = (t: Totaux, ta: Totaux | null) => (
    <Tuile n={t.vaEnvoyer} l="vont envoyer leur ordonnance" sous="résultat « Jointe, va envoyer »" evol={evol('vaEnvoyer', t, ta)} />
  );
  const tuileEngagements = (t: Totaux) => (
    <Tuile n={t.engagements} l="RDV médicaux ou promesses de paiement"
      sous={`${t.rdv} RDV · ${t.promesses} ${pluriel(t.promesses, 'promesse', 'promesses')} de paiement`} />
  );

  // ── La période libre ──
  const ouvrirPerso = () => { setBrouillon(perso ?? { du: b.du, au: b.au }); setErreurPerso(''); };
  const appliquerPerso = () => {
    if (!brouillon) return;
    const e = verifierPeriode(brouillon.du, brouillon.au, auj);
    if (e) { setErreurPerso(e); return; }
    setPerso({ ...brouillon }); setPeriode('perso'); setBrouillon(null); setErreurPerso('');
  };
  const choisirPeriode = (p: Periode) => { setPeriode(p); setBrouillon(null); setErreurPerso(''); };
  const avecFile = b.au === auj;

  const periodeTxt = plusieursJours ? `du ${formatDate(b.du).slice(0, 5)} au ${formatDate(b.au).slice(0, 5)}` : formatDate(b.au);
  const nomAffiche = (n: string) => (n === identite ? n + ' (vous)' : n);

  return (
    <div>
      {/* Qui, et sur quelle période */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {voitEquipe && (
          <div style={{ display: 'inline-flex', gap: 2, background: '#f1f5f9', borderRadius: 10, padding: 3 }}>
            <button onClick={() => setVue('moi')} aria-pressed={vueEffective === 'moi'} style={segment(vueEffective === 'moi')}><User size={13} /> Mon activité</button>
            <button onClick={() => setVue('equipe')} aria-pressed={vueEffective === 'equipe'} style={segment(vueEffective === 'equipe')}><Users size={13} /> Équipe</button>
          </div>
        )}
        {/* Le filtre par conseillère : vue « Équipe » seulement (l'admin a les noms, pas les autres). */}
        {vueEffective === 'equipe' && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)' }}>
            Conseillère
            <select value={qui ?? ''} onChange={e => setQui(e.target.value || null)}
              style={{ minHeight: 32, padding: '0 8px', borderRadius: 8, border: `1px solid ${qui ? 'var(--blue)' : 'var(--border)'}`, background: 'white', fontFamily: 'inherit', fontSize: 12.5, fontWeight: qui ? 700 : 500, color: 'var(--text)' }}>
              <option value="">Toute l’équipe</option>
              {[...new Set([...noms, ...(qui ? [qui] : [])])].map(n => <option key={n} value={n}>{nomAffiche(n)}</option>)}
            </select>
          </label>
        )}
        <div style={barreSegments}>
          {PERIODES.map(p => (
            <button key={p.id} onClick={() => choisirPeriode(p.id)} aria-pressed={periode === p.id} style={segment(periode === p.id)}>{p.libelle}</button>
          ))}
          <button onClick={() => (brouillon ? setBrouillon(null) : ouvrirPerso())} aria-pressed={periode === 'perso'} aria-expanded={Boolean(brouillon)}
            style={segment(periode === 'perso')}><CalendarRange size={13} /> Période…</button>
        </div>
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{periodeTxt}</span>
        {reel && (
          <button onClick={() => setRelire(n => n + 1)} title="Relire les chiffres"
            style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--blue)', fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}>
            <RefreshCw size={13} /> Actualiser
          </button>
        )}
      </div>

      {/* La période libre : deux dates, appliquées seulement une fois vérifiées (92 jours au plus). */}
      {brouillon && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', margin: '-4px 0 14px', padding: '10px 12px', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
          {(['du', 'au'] as const).map(k => (
            <label key={k} style={{ display: 'grid', gap: 3, fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
              {k === 'du' ? 'Du' : 'Au'}
              <input type="date" value={brouillon[k]} max={auj} onChange={e => { setBrouillon({ ...brouillon, [k]: e.target.value }); setErreurPerso(''); }}
                onKeyDown={e => { if (e.key === 'Enter') appliquerPerso(); }}
                style={{ minHeight: 32, padding: '0 8px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'inherit', fontSize: 13, color: 'var(--text)' }} />
            </label>
          ))}
          <button onClick={appliquerPerso}
            style={{ minHeight: 32, padding: '0 14px', borderRadius: 8, border: 'none', background: 'var(--blue)', color: 'white', fontFamily: 'Lexend,sans-serif', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>Afficher</button>
          <button onClick={() => { setBrouillon(null); setErreurPerso(''); }}
            style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: 'none', background: 'none', color: 'var(--text-2)', fontFamily: 'inherit', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}>Annuler</button>
          <span style={{ fontSize: 12, color: erreurPerso ? 'var(--st-echec-fg)' : 'var(--muted)', alignSelf: 'center' }}>
            {erreurPerso ? `Période impossible : ${erreurPerso}.` : `${JOURS_MAX_PERIODE} jours au plus, jusqu’à aujourd’hui.`}
          </span>
        </div>
      )}

      {erreur && (
        <p role="alert" style={{ margin: '0 0 12px', padding: '8px 12px', fontSize: 13, color: 'var(--st-echec-fg)', background: 'var(--st-echec-bg)', border: '1px solid var(--st-echec-bd)', borderRadius: 'var(--r-md)' }}>
          Chiffres illisibles : {erreur}.
        </p>
      )}
      {/* ⚠️ (2026-12-08) La file de toute l'équipe, par conseillère : l'admin seulement. Une conseillère
          ne voit que sa propre activité (son avancée est dans l'en-tête de « Mes appels »). */}
      {avecFile && voitEquipe && <CarteFileDuJour a={avancee} jour={etatFile?.jour ?? auj} erreur={avancee ? '' : erreurFile} />}
      {!s || !moi || !equipe || !sVu || !vu ? (
        !erreur && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Chargement des chiffres…</p>
      ) : vueEffective === 'moi' ? (
        <>
          {/* ── MON ACTIVITÉ ── */}
          <div style={grille}>
            <Tuile n={moi.notes} l="vos appels notés" sous={moi.lances ? `+ ${moi.lances} lancé${moi.lances > 1 ? 's' : ''} sans résultat noté` : undefined} evol={evol('notes', moi, moiAvant)} />
            <Tuile n={moi.jointes} l="patientes jointes" sous={`taux de contact : ${taux(moi)} %`} evol={evol('jointes', moi, moiAvant)} />
            {tuileVaEnvoyer(moi, moiAvant)}
            {tuileEngagements(moi)}
            <Tuile n={moi.recues} l="ordonnances reçues après votre appel" fort={moi.recues > 0} evol={evol('recues', moi, moiAvant)} />
            {tuileRendement(moi)}
            {tuileDelai(mesRecues)}
          </div>
          {sMoi && <ResultatsEtEntonnoir s={sMoi} t={moi} plusieursJours={plusieursJours} />}
          {sMoi && <ParHeure s={sMoi} qui="Vos appels" />}
          {plusieursJours && (
            <>
              <h3 style={titre}>Vos appels, jour par jour</h3>
              <div style={{ ...carte, padding: '12px 14px' }}><BarresParJour jours={parJour(mesAppels, b.du, b.au)} /></div>
            </>
          )}
          {sMoi && <ParEtapeEtHeure s={sMoi} qui="Vos appels" />}
          <h3 style={{ ...titre, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Award size={16} style={{ color: 'var(--st-ok-fg)' }} /> Les mamans qui ont envoyé leur ordonnance après votre appel
            <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}>· {mesRecues.length}</span>
          </h3>
          <div style={carte}>
            <ListeRecues recues={mesRecues} avecQui={false} onParcours={onParcours}
              vide={`Aucune sur la période pour l’instant. Elle compte dès qu’ORTHOP ne réclame plus son ordonnance, dans les ${FENETRE_RECUE_JOURS} jours qui suivent votre appel.`} />
          </div>
          {voitEquipe && <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--text-2)' }}>
            <strong>Toute l’équipe</strong> sur la période : {equipe.notes} appels notés, {equipe.jointes} patientes jointes ({taux(equipe)} %), {equipe.recues} ordonnance{equipe.recues > 1 ? 's' : ''} reçue{equipe.recues > 1 ? 's' : ''} après un appel.
          </p>}
        </>
      ) : (
        <>
          {/* ── ÉQUIPE (admin), ou UNE conseillère si le filtre est posé ── */}
          {qui && (
            <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-2)' }}>
              Chiffres de <strong>{nomAffiche(qui)}</strong> seulement.{' '}
              <button onClick={() => setQui(null)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: 'var(--blue)', fontWeight: 600, fontFamily: 'inherit', fontSize: 13 }}>Revenir à toute l’équipe</button>
            </p>
          )}
          <div style={grille}>
            <Tuile n={vu.notes} l="appels notés" sous={vu.lances ? `+ ${vu.lances} lancé${vu.lances > 1 ? 's' : ''} sans résultat noté` : undefined} evol={evol('notes', vu, vuAvant)} />
            <Tuile n={vu.jointes} l="patientes jointes" sous={`taux de contact : ${taux(vu)} %`} evol={evol('jointes', vu, vuAvant)} />
            {tuileVaEnvoyer(vu, vuAvant)}
            {tuileEngagements(vu)}
            <Tuile n={vu.declarees} l="disent l’avoir envoyée" sous="à vérifier dans le Contrôle" />
            <Tuile n={vu.sorties} l="sorties du parcours à l’appel" sous="refus ou invalide / bloqué" />
            <Tuile n={vu.recues} l="ordonnances reçues après un appel" fort={vu.recues > 0} evol={evol('recues', vu, vuAvant)} />
            {tuileRendement(vu)}
            {tuileDelai(sVu.recues)}
          </div>
          <ResultatsEtEntonnoir s={sVu} t={vu} plusieursJours={plusieursJours} />
          <ParHeure s={sVu} qui={qui ? `Appels de ${qui}` : 'Appels de l’équipe'} />
          {plusieursJours && (
            <>
              <h3 style={titre}>{qui ? `Appels de ${qui}, jour par jour` : 'Appels de l’équipe, jour par jour'}</h3>
              <div style={{ ...carte, padding: '12px 14px' }}><BarresParJour jours={parJour(sVu.appels, b.du, b.au)} /></div>
            </>
          )}
          <h3 style={titre}>Par conseillère <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}>· un nom pour ne voir qu’elle</span></h3>
          <div style={{ ...carte, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 940 }}>
              <thead><tr>
                <th style={th}>Conseillère</th><th style={th}>Appels notés</th><th style={th}>Jointes</th><th style={th}>Taux</th><th style={th}>Vont envoyer</th><th style={th}>RDV / promesses</th>
                <th style={th}>Dit l’avoir envoyée</th><th style={th}>Sans réponse</th><th style={th}>Sorties</th><th style={th}>Lancés sans résultat</th><th style={th}>Ordonnances reçues après</th>
                <th style={th} title="Ordonnances reçues pour 100 patientes jointes (sur 7 ou 30 jours)">Pour 100 jointes</th>
              </tr></thead>
              <tbody>
                {parPersonne(s).length === 0 && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={12}>Aucun appel sur la période.</td></tr>}
                {parPersonne(s).map(([nom, t]) => {
                  const choisie = qui === nom;
                  const filtrable = noms.includes(nom);
                  return (
                    <tr key={nom} style={{ background: choisie ? 'var(--blue-faint)' : undefined }}>
                      <td style={{ ...td, fontWeight: 700, color: 'var(--text)' }}>
                        {filtrable
                          ? <button onClick={() => setQui(choisie ? null : nom)} aria-pressed={choisie} title={choisie ? 'Revenir à toute l’équipe' : 'Ne voir que ses chiffres'}
                              style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, color: choisie ? 'var(--blue-dark)' : 'var(--text)', textAlign: 'left', textDecoration: choisie ? 'none' : 'underline dotted' }}>{nomAffiche(nom)}</button>
                          : nomAffiche(nom)}
                      </td>
                      <td style={td}>{t.notes}</td><td style={td}>{t.jointes}</td><td style={td}>{taux(t)} %</td><td style={td}>{t.vaEnvoyer}</td><td style={td}>{t.engagements}</td>
                      <td style={td}>{t.declarees}</td><td style={td}>{t.sansReponse}</td><td style={td}>{t.sorties}</td><td style={td}>{t.lances}</td>
                      <td style={{ ...td, fontWeight: 700, color: t.recues ? 'var(--st-ok-fg)' : 'var(--text-2)' }}>{t.recues}</td>
                      <td style={td}>{rendementTxt(t)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ParEtapeEtHeure s={sVu} qui={qui ? `Appels de ${qui}` : 'Appels de l’équipe'} />
          <h3 style={titre}>
            {qui ? `Ordonnances reçues après un appel de ${qui}` : 'Ordonnances reçues après un appel'}
            <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12.5 }}> · {sVu.recues.length}</span>
          </h3>
          <div style={carte}>
            <ListeRecues recues={sVu.recues} avecQui={!qui} onParcours={onParcours} vide="Aucune sur la période." />
          </div>
        </>
      )}

      <p style={{ display: 'flex', gap: 6, alignItems: 'flex-start', margin: '14px 0 0', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
        <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          Une ordonnance compte « après un appel » quand ORTHOP ne la réclame plus dans les {FENETRE_RECUE_JOURS} jours qui suivent un appel noté de l’équipe ;
          elle est attribuée au dernier appel noté. « Après » ne veut pas dire « grâce à » : l’IA, les SMS et les mails ont pu jouer aussi.
          {' '}« Pour 100 jointes » rapporte les ordonnances reçues sur la période aux patientes jointes sur la même période ; le délai part du dernier appel noté.
          {' '}L’étape est le J+N du parcours le jour de l’appel (compté depuis la fin de location), et une ordonnance compte à l’étape du dernier appel noté ;
          l’heure est celle du clic sur « Appeler ». Une patiente à plusieurs dossiers compte pour un seul appel.
          {vueEffective === 'moi' && voitEquipe === false && ' Vous ne voyez que vos propres chiffres : ceux de l’équipe sont réservés à la responsable.'}
          {' '}« Réponse favorable » : va l’envoyer, dit l’avoir envoyée, RDV médical ou promesse de paiement.
          {' '}Pas encore disponibles : montants récupérés, durée des appels (elle est dans 3CX, pas ici), mails de l’équipe (envoi pas encore activé).
        </span>
      </p>
    </div>
  );
}
