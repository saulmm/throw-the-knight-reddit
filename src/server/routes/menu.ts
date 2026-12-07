import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { utcDay } from '../../shared/days';
import { moderate, moderationOptions } from '../core/placements';
import { ensureDailyPost } from '../core/posts';
import { pinFor } from '../core/community';
import type { Deps } from '../core/ports';
import { deleteUser } from '../core/users';

export const DELETE_USER_FORM = 'deleteUserForm';
export const PLACEMENT_MOD_FORM = 'placementModForm';

export function postUrl(subredditName: string, postId: string): string {
  return `https://www.reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}/`;
}

/** Moderator and user menu actions (devvit.json `menu.items`). */
export function createMenu(deps: Deps): Hono {
  const menu = new Hono();

  /** Moderator: create today's post if it does not exist yet, then open it. */
  menu.post('/post-create', async (c) => {
    const ctx = deps.context();
    if (ctx.subredditName === undefined) return c.json<UiResponse>({ showToast: 'No subreddit in context' }, 400);
    try {
      const day = utcDay(deps.now());
      const r = await ensureDailyPost(deps, day, ctx.subredditName);
      await pinFor(deps, day, r);
      if (r.status === 'pending') return c.json<UiResponse>({ showToast: "Today's post is being created; try again in a minute" });
      const url = r.status === 'created' ? r.url : postUrl(ctx.subredditName, r.postId);
      return c.json<UiResponse>({ navigateTo: url });
    } catch (e) {
      deps.log.error('post-create failed', e);
      return c.json<UiResponse>({ showToast: 'Failed to create the post' }, 400);
    }
  });

  /** Moderator: ask for a username, then delete that player's data (forms/delete-user). */
  menu.post('/delete-user', (c) =>
    c.json<UiResponse>({
      showForm: {
        name: DELETE_USER_FORM,
        form: {
          title: "Delete a player's game data",
          description: 'Removes their throws, scores, streak and profile from this community.',
          acceptLabel: 'Delete',
          fields: [{ type: 'string', name: 'username', label: 'Username (without u/)', required: true }],
        },
      },
    })
  );

  /** Moderator: the reported player objects, with hide, dismiss, and remove actions (forms/placement-mod). */
  menu.post('/placement-reports', async (c) => {
    const options = await moderationOptions(deps);
    if (options.length === 0) return c.json<UiResponse>({ showToast: 'No reported player objects' });
    return c.json<UiResponse>({
      showForm: {
        name: PLACEMENT_MOD_FORM,
        form: {
          title: 'Reported player objects',
          description: 'A frozen field cannot change: hide the name tag instead. Pending placements for tomorrow can be removed.',
          acceptLabel: 'Apply',
          fields: [{ type: 'select', name: 'action', label: 'Action', options, required: true }],
        },
      },
    });
  });

  /** Any logged-in player: delete my own game data. */
  menu.post('/delete-me', async (c) => {
    const ctx = deps.context();
    if (ctx.userId === undefined) return c.json<UiResponse>({ showToast: 'Log in first' });
    await deleteUser(deps.redis, ctx.userId, deps.now());
    return c.json<UiResponse>({ showToast: { text: 'Your game data is deleted', appearance: 'success' } });
  });

  return menu;
}

/** Form submit endpoints (devvit.json `forms`). */
export function createForms(deps: Deps): Hono {
  const forms = new Hono();

  forms.post('/delete-user', async (c) => {
    // Not verified: the exact shape of a form submit body. Accept { username } and { values: { username } }.
    const body = (await c.req.json().catch(() => ({}))) as { username?: unknown; values?: { username?: unknown } };
    const raw = body.values?.username ?? body.username;
    const name = typeof raw === 'string' ? raw.trim().replace(/^u\//, '') : '';
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) return c.json<UiResponse>({ showToast: 'Not a valid username' });
    const userId = await deps.reddit.userIdByName(name).catch(() => undefined);
    if (userId === undefined) return c.json<UiResponse>({ showToast: `No user u/${name}` });
    const days = await deleteUser(deps.redis, userId, deps.now());
    return c.json<UiResponse>({ showToast: { text: `Deleted u/${name}: ${days} days of data`, appearance: 'success' } });
  });

  forms.post('/placement-mod', async (c) => {
    // Not verified: the exact shape of a form submit body; a select may submit a string or a list of strings.
    const body = (await c.req.json().catch(() => ({}))) as { action?: unknown; values?: { action?: unknown } };
    const raw = body.values?.action ?? body.action;
    const value = Array.isArray(raw) ? (raw[0] as unknown) : raw;
    if (typeof value !== 'string') return c.json<UiResponse>({ showToast: 'Choose an action' });
    return c.json<UiResponse>({ showToast: await moderate(deps, value) });
  });

  return forms;
}
