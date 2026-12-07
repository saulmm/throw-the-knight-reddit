import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { createApp } from './app';
import { devvitDeps } from './core/platform';

serve({
  fetch: createApp(devvitDeps()).fetch,
  createServer,
  port: getServerPort(),
});
