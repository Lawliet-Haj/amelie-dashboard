import { useMemo } from 'react';
import { Bot, Headset, Mail, ArrowLeftRight } from 'lucide-react';
import type { Relance } from '../types';
import { Chip, type Ton } from '../ui';
import {
  CALENDRIER_V2, aContacterDansLeSegment, type Intervenant, type Phase,
} from '../lib/appelsEquipe';
import { aujourdhuiIso } from '../lib/format';

/**
 * LE PARCOURS V2 — qui intervient de J+1 à J+40, et dans quelle phase (MAQUETTE, 2026-11-30).
 *
 * ⚠️ Deux lectures, jamais confondues : l'ICÔNE dit qui agit (IA, équipe, écrit, décision),
 * la PUCE dit où en est la mise en place (en service, phase 1, phase 2, plus tard). Le chiffre
 * est ce qu'il y AURAIT à contacter aujourd'hui dans ce segment, avec les exclusions de la file
 * de l'équipe — pour une étape pas encore en service, c'est une mesure, pas un travail en cours.
 */
const ICONE: Record<Intervenant, typeof Bot> = { ia: Bot, equipe: Headset, ecrit: Mail, decision: ArrowLeftRight };
const PHASE: Record<Phase, { texte: string; ton: Ton }> = {
  'en-service': { texte: 'en service', ton: 'ok' },
  'phase-1': { texte: 'phase 1', ton: 'fort' },
  'phase-2': { texte: 'phase 2', ton: 'encours' },
  'plus-tard': { texte: 'plus tard', ton: 'neutre' },
};

export function CalendrierPropose({ relances, aujourdhui }: { relances: Relance[]; aujourdhui?: string }) {
  const auj = aujourdhui ?? aujourdhuiIso();
  const comptes = useMemo(
    () => CALENDRIER_V2.map(s => (s.de <= 29 ? aContacterDansLeSegment(relances, s, auj) : null)),
    [relances, auj]);

  return (
    <section style={{
      background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)',
      padding: 'var(--sp-4) var(--sp-5)', marginBottom: 'var(--sp-5)',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--sp-2)', flexWrap: 'wrap', marginBottom: 'var(--sp-1)' }}>
        <h3 style={{ fontFamily: 'Lexend,sans-serif', fontSize: 'var(--fs-lg)', fontWeight: 800, margin: 0 }}>
          Parcours V2, de J+1 à J+40
        </h3>
        <Chip texte="Maquette · à valider" ton="attente" />
      </div>
      <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', margin: '0 0 var(--sp-3)', lineHeight: 1.5 }}>
        L’équipe d’abord, l’IA en relais. La relance s’arrête à J+29 : J+30 est la bascule LTTC. Le chiffre : combien de
        patientes il y aurait à contacter <strong>aujourd’hui</strong> dans chaque période.
      </p>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {CALENDRIER_V2.map((s, i) => {
          const n = comptes[i];
          const equipe = s.actions.some(a => a.intervenant === 'equipe');
          return (
            <li key={s.de} style={{
              padding: '9px 10px', borderRadius: 'var(--r-md)', display: 'flex', flexDirection: 'column', gap: 5,
              background: equipe ? 'var(--st-fort-bg)' : 'var(--blue-faint)',
              border: `1.5px solid ${equipe ? 'var(--st-fort-bd)' : 'var(--border)'}`,
            }}>
              <span style={{ fontFamily: 'Lexend,sans-serif', fontWeight: 800, fontSize: 13.5, color: equipe ? 'var(--st-fort-fg)' : 'var(--text)' }}>
                {s.de === s.a ? `J+${s.de}` : `J+${s.de} → J+${s.a}`}
              </span>
              {s.actions.map((a, k) => {
                const Icone = ICONE[a.intervenant];
                return (
                  <span key={k} style={{ display: 'flex', alignItems: 'flex-start', gap: 5, fontSize: 11.5, lineHeight: 1.35, color: 'var(--text-2)' }}>
                    <Icone size={12} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
                    <span style={{ minWidth: 0 }}>
                      {a.texte}{' '}
                      <span style={{ fontWeight: 700, color: `var(--st-${PHASE[a.phase].ton}-fg)` }}>· {PHASE[a.phase].texte}</span>
                    </span>
                  </span>
                );
              })}
              {n !== null && (
                <span style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 'auto' }}>
                  <strong style={{ fontSize: 14, color: 'var(--text)' }}>{n}</strong> aujourd’hui
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
