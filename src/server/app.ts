import { Hono } from 'hono';
import type { Deps } from './core/ports';
import { createApi } from './routes/api';
import { createForms, createMenu } from './routes/menu';
import { createScheduler, createTriggers } from './routes/triggers';

/** The whole server as one Hono app: /api for the client, /internal for Devvit. Tests build it with fakes. */
export function createApp(deps: Deps): Hono {
  const app = new Hono();
  const internal = new Hono();
  internal.route('/menu', createMenu(deps));
  internal.route('/forms', createForms(deps));
  internal.route('/triggers', createTriggers(deps));
  internal.route('/scheduler', createScheduler(deps));
  app.route('/api', createApi(deps));
  app.route('/internal', internal);
  return app;
}
