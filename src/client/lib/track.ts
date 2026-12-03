// Devvit Journeys, fire and forget. Events fire only on committed actions
// (a step, a finished walk), never on page views. No usernames or routes.

import { telemetry } from '@devvit/analytics/client/reddit';

const safe = (p: () => Promise<unknown>): void => {
  try {
    p().catch(() => undefined);
  } catch {
    // Telemetry must never break the game.
  }
};

let started = false;
let bestProgress = 0;

export const track = {
  ready(): void {
    safe(() => telemetry.appReady());
  },
  /** The first step of a walk starts the journey. */
  start(): void {
    if (started) return;
    started = true;
    safe(() => telemetry.startJourney());
  },
  /** Share of the perfect score sniffed so far. */
  progress(score: number, par: number): void {
    if (!started || par <= 0) return;
    const p = Math.min(0.95, score / par);
    if (p <= bestProgress) return;
    bestProgress = p;
    safe(() => telemetry.progress({ progress: p, action: 'sniff' }));
  },
  action(action: string): void {
    safe(() => telemetry.interaction({ action }));
  },
  finished(score: number, par: number): void {
    safe(() => telemetry.endJourney({ complete: true, game: { win: score >= par, score } }));
    started = false;
    bestProgress = 0;
  },
};
