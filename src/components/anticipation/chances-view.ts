// src/components/anticipation/chances-view.ts : « Chances pour demain » (24/12/2026), une question simple par sujet et par département, et le
// contrôle public de ces pourcentages. Vue pure : aucun accès réseau ni DOM, tout texte venu du serveur est échappé.
import type { DailyQuestions, DailyScore } from '../../types/index.ts';
import { escapeHtml } from '../france-intel-events.ts';
import { departementName } from '../layer-panel/health-format.ts';
import { weekdayOf } from '../layer-panel/format.ts';

const SHOWN = 6;
const NB = '\u00a0';

/** « 12 % », jamais « 0 % ». */
export const percent = (p: number): string => (p < 0.01 ? `moins de 1${NB}%` : `${Math.round(p * 100)}${NB}%`);
const oneDecimal = (p: number): string => `${(p * 100).toFixed(1).replace('.', ',')}${NB}%`;

function against(p: number, habit: number): string {
  if (p >= habit * 1.5 && p - habit >= 0.01) return 'plus que d\u2019habitude';
  if (p <= habit / 1.5 && habit - p >= 0.01) return 'moins que d\u2019habitude';
  return 'comme d\u2019habitude';
}

const row = (name: string, p: number, note: string): string =>
  `<li class="anr-ch"><span>${escapeHtml(name)}${note ? ` <small>${escapeHtml(note)}</small>` : ''}</span><b>${percent(p)}</b><i style="--w:${Math.max(1, Math.round(p * 100))}%" aria-hidden="true"></i></li>`;

/** Une phrase vérifiable plutôt qu'une promesse : ce que valaient les annonces de 5 à 35 %. */
export function trustText(q: DailyQuestions): string {
  const s = q.live && q.live.days >= 14 ? q.live : q.replay;
  const mid = s.bins.filter((b) => b.from >= 0.05 && b.to <= 0.35);
  const cases = mid.reduce((n, b) => n + b.cases, 0);
  if (cases < 100) return '';
  const said = mid.reduce((n, b) => n + b.said * b.cases, 0) / cases, seen = mid.reduce((n, b) => n + b.seen * b.cases, 0) / cases;
  return `Contrôle ${s === q.live ? 'des annonces déjà jugées' : 'sur les jours passés, rejoués'} : quand l\u2019outil disait entre 5 et 35${NB}% (${oneDecimal(said)} en moyenne), c\u2019est arrivé ${oneDecimal(seen)} du temps, sur ${cases.toLocaleString('fr-FR')} cas.`;
}

export function chancesHtml(q: DailyQuestions | null, dept: string): string {
  if (!q || !q.current) return '';
  const day = `${weekdayOf(q.day, 'long')} ${Number(q.day.slice(8))}/${q.day.slice(5, 7)}`;
  const head = `<h3>${escapeHtml(`Chances ${day}${dept ? ` · ${departementName(dept)}` : ''}`)}</h3>`;
  let body: string;
  if (dept !== '') {
    const i = q.depts.indexOf(dept);
    if (i < 0) return `${head}<p class="anr-hint">Pas de chiffre pour ce département : l\u2019historique ne couvre que la métropole.</p>`;
    const rows = [...q.topics].sort((a, b) => b.probs[i] - a.probs[i]).map((t) => row(t.label, t.probs[i], t.learned ? against(t.probs[i], t.habit[i]) : ''));
    body = `<ul>${rows.slice(0, SHOWN).join('')}</ul>${rows.length > SHOWN ? `<details data-k="chances"><summary>${rows.length - SHOWN} autres sujets</summary><ul>${rows.slice(SHOWN).join('')}</ul></details>` : ''}`;
  } else {
    const rows = q.topics.map((t) => {
      const k = t.probs.reduce((best, p, j) => (p > t.probs[best] ? j : best), 0);
      return { p: t.probs[k], html: row(t.label, t.probs[k], `le plus haut : ${departementName(q.depts[k])}`) };
    }).sort((a, b) => b.p - a.p).map((x) => x.html);
    body = `<ul>${rows.slice(0, SHOWN).join('')}</ul><p class="anr-hint">Choisissez un département plus bas pour ses propres chances.</p>`;
  }
  const trust = trustText(q);
  return head + body
    + (q.blind ? '<p class="anr-hint"><b>Prudence</b> : la presse n\u2019a presque pas été relevée aujourd\u2019hui.</p>' : '')
    + (trust ? `<p class="anr-hint">${escapeHtml(trust)}</p>` : '')
    + '<p class="anr-warn">Chances que la presse signale au moins un fait de ce type dans le département, calculées la veille à 18 h sur les jours passés. Un fait que la presse ne rapporte pas n\u2019est pas compté.</p>';
}

/** Écart en moins par rapport à l'habitude seule, en % ; positif : l'outil fait mieux. */
export const gainOf = (s: DailyScore): number => (s.habit > 0 ? (1 - s.error / s.habit) * 100 : 0);

const binName = (b: DailyScore['bins'][number]): string => (b.from === 0 ? `moins de ${Math.round(b.to * 100)}${NB}%` : b.to >= 1 ? `plus de ${Math.round(b.from * 100)}${NB}%` : `${Math.round(b.from * 100)} à ${Math.round(b.to * 100)}${NB}%`);

/** Section du bilan public. */
export function dailyScoreHtml(q: DailyQuestions | null): string {
  if (!q) return '';
  const live = q.live, s = live ?? q.replay, gain = gainOf(s);
  const verdict = Math.abs(gain) < 0.5 ? 'fait jeu égal avec' : gain > 0 ? `se trompe ${gain.toFixed(1).replace('.', ',')}${NB}% de moins que` : `se trompe ${(-gain).toFixed(1).replace('.', ',')}${NB}% de plus que`;
  return `<section class="anb-box"><h3>Les pourcentages du lendemain tiennent-ils parole ?</h3>
    <p class="anb-hint">${live ? `Annonces figées la veille, puis jugées : ${live.days} jour${live.days > 1 ? 's' : ''}` : `Aucune annonce encore jugée. En attendant, rejeu sur ${s.days} jours passés`}, ${s.cases.toLocaleString('fr-FR')} questions, ${s.events.toLocaleString('fr-FR')} faits. L’outil ${verdict} la simple habitude de chaque département.</p>
    <table class="anb-tbl"><thead><tr><th>Chance annoncée</th><th>Questions</th><th>Annoncé</th><th>Arrivé</th></tr></thead><tbody>${s.bins.map((b) => `<tr><td>${binName(b)}</td><td>${b.cases.toLocaleString('fr-FR')}</td><td>${oneDecimal(b.said)}</td><td>${oneDecimal(b.seen)}</td></tr>`).join('')}</tbody></table>
    <p class="anb-hint">Les deux dernières colonnes doivent se ressembler. Sujets où l’outil a appris à faire mieux que l’habitude : ${escapeHtml(q.topics.filter((t) => t.learned).map((t) => t.label.toLowerCase()).join(', ') || 'aucun pour l’instant')}. Ailleurs, il donne l’habitude récente du département.</p></section>`;
}
