import { describe, expect, it } from 'vitest';
import { avatarSrcOk, headCrop } from './avatar';

describe('avatar', () => {
  it('loads pictures only from Reddit image hosts or the page itself', () => {
    expect(avatarSrcOk('https://i.redd.it/snoovatar/avatars/a.png')).toBe(true);
    expect(avatarSrcOk('https://preview.redd.it/snoovatar/avatars/a-headshot.png?width=64')).toBe(true);
    expect(avatarSrcOk('/snoo.png')).toBe(true);
    expect(avatarSrcOk('https://cdn.example.com/a.png')).toBe(false);
    expect(avatarSrcOk('http://i.redd.it/a.png')).toBe(false);
    expect(avatarSrcOk('//evil.example.com/a.png')).toBe(false);
    expect(avatarSrcOk('data:image/png;base64,AAAA')).toBe(false);
    expect(avatarSrcOk(42)).toBe(false);
  });

  it('crops the head from a full-body snoovatar and uses a headshot whole', () => {
    expect(headCrop('https://i.redd.it/x-headshot.png', 256, 256)).toEqual({ sx: 0, sy: 0, side: 256 });
    const c = headCrop('https://i.redd.it/x.png', 380, 600);
    expect(c.side).toBeCloseTo(228);
    expect(c.sx).toBeCloseTo(76);
    expect(c.sy + c.side).toBeLessThan(600 / 2);
  });
});
