// Devvit Journeys. The official browser client (@devvit/analytics/client/reddit)
// posts to /api/telemetry/journey/*. The package ships an Express router for
// these paths; this is the same contract for Hono, forwarding to the server
// telemetry client. Events are only kept once Reddit allowlists the app.

import { Hono } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';

export const telemetryRoutes = new Hono();

const UNSPECIFIED = { receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Not recorded.' } };

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim().length > 0 ? v : undefined;

async function body(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  const b: unknown = await c.req.json().catch(() => ({}));
  return typeof b === 'object' && b !== null ? (b as Record<string, unknown>) : {};
}

telemetryRoutes.post('/journey/start', async (c) => {
  try {
    return c.json(await telemetry.startJourney());
  } catch (err) {
    console.warn('journey start dropped', err);
    return c.json({ journeyId: '', ...UNSPECIFIED });
  }
});

telemetryRoutes.post('/journey/app-ready', async (c) => {
  try {
    return c.json(await telemetry.appReady());
  } catch (err) {
    console.warn('app ready dropped', err);
    return c.json(UNSPECIFIED);
  }
});

telemetryRoutes.post('/journey/progress', async (c) => {
  const b = await body(c);
  const journeyId = str(b.journeyId);
  const progress = typeof b.progress === 'number' ? Math.max(0, Math.min(1, b.progress)) : undefined;
  if (!journeyId || progress === undefined) return c.json({ error: 'journeyId and progress are required', ...UNSPECIFIED }, 400);
  try {
    const action = str(b.action);
    const actionDetails = str(b.actionDetails);
    return c.json(
      await telemetry.journeyProgress({
        journeyId,
        progress,
        ...(action ? { action } : {}),
        ...(actionDetails ? { actionDetails } : {}),
      }),
    );
  } catch (err) {
    console.warn('journey progress dropped', err);
    return c.json(UNSPECIFIED);
  }
});

telemetryRoutes.post('/journey/interaction', async (c) => {
  const b = await body(c);
  const action = str(b.action);
  if (!action) return c.json({ error: 'action is required', ...UNSPECIFIED }, 400);
  try {
    const journeyId = str(b.journeyId);
    const actionDetails = str(b.actionDetails);
    return c.json(
      await telemetry.journeyInteraction({
        action,
        journeyId: journeyId ?? '',
        actionDetails: actionDetails ?? '',
      }),
    );
  } catch (err) {
    console.warn('journey interaction dropped', err);
    return c.json(UNSPECIFIED);
  }
});

telemetryRoutes.post('/journey/end', async (c) => {
  const b = await body(c);
  const journeyId = str(b.journeyId);
  if (!journeyId) return c.json({ error: 'journeyId is required', ...UNSPECIFIED }, 400);
  const game = typeof b.game === 'object' && b.game !== null ? (b.game as Record<string, unknown>) : null;
  try {
    return c.json(
      await telemetry.endJourney({
        journeyId,
        complete: b.complete === true,
        ...(game
          ? {
              game: {
                win: game.win === true,
                score: typeof game.score === 'number' ? game.score : 0,
              },
            }
          : {}),
      }),
    );
  } catch (err) {
    console.warn('journey end dropped', err);
    return c.json(UNSPECIFIED);
  }
});
