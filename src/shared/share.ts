// Result wording, shared by the result card and the results-thread comment.
// The comment never shows the route, only numbers, so it cannot spoil the map.

export type Rating = { paws: number; label: string };

export function rating(score: number, par: number): Rating {
  if (par <= 0) return { paws: 1, label: 'Quick stroll' };
  const share = score / par;
  if (score >= par) return { paws: 5, label: 'Perfect walk' };
  if (share >= 0.9) return { paws: 4, label: 'Great walk' };
  if (share >= 0.75) return { paws: 3, label: 'Good walk' };
  if (share >= 0.5) return { paws: 2, label: 'Nice stroll' };
  return { paws: 1, label: 'Quick stroll' };
}

export type ShareInput = {
  number: number;
  weekday: string;
  score: number;
  par: number;
  steps: number;
  leash: number;
  streak: number;
};

export function shareText(s: ShareInput): string {
  const r = rating(s.score, s.par);
  const paws = '🐾'.repeat(r.paws);
  const streak = s.streak >= 2 ? ` · ${s.streak}-day streak` : '';
  return `Sniffari #${s.number} (${s.weekday}): ${s.score} of ${s.par} sniff points, ${s.steps}/${s.leash} steps. ${r.label} ${paws}${streak}`;
}

/** "1:07" for 67 seconds; "—" when unknown. */
export function formatSecs(secs: number | null): string {
  if (secs === null || !Number.isFinite(secs)) return '—';
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
