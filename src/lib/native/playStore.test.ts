import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const fake = vi.hoisted(() => ({
  native: true, platform: 'android', available: true,
  openListing: vi.fn(), checkUpdate: vi.fn(),
}));
vi.mock('./platform', () => ({ get nativeBuild() { return fake.native; } }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => fake.platform, isPluginAvailable: (name: string) => name === 'PlayStore' && fake.available },
  registerPlugin: () => fake,
}));
async function rows() {
  const { PlayStoreActions } = await import('../../components/account/PlayStoreActions');
  return renderToStaticMarkup(createElement(PlayStoreActions));
}

describe('Google Play controls in About', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    Object.assign(fake, { native: true, platform: 'android', available: true });
  });
  it('renders two explicit actions and a status region without initiating a store visit or a check', async () => {
    const html = await rows();
    expect(html).toContain('דירוג האפליקציה בחנות');
    expect(html).toContain('בדיקת עדכון בחנות');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('account-play-open');
    expect(fake.checkUpdate).not.toHaveBeenCalled();
    expect(fake.openListing).not.toHaveBeenCalled();
  });
  it.each([[false, 'android', true], [true, 'ios', true], [true, 'android', false]] as const)(
    'hides both on PWA, iOS or older shells (%s %s %s)', async (native, platform, available) => {
      Object.assign(fake, { native, platform, available });
      expect(await rows()).toBe('');
      const api = await import('./playStore');
      expect(await api.checkStoreUpdate()).toBe('unknown');
      expect(await api.openPlayListing()).toBe(false);
      expect(fake.checkUpdate).not.toHaveBeenCalled();
      expect(fake.openListing).not.toHaveBeenCalled();
    });
  it.each(['current', 'available', 'inProgress', 'unknown'])('returns %s without opening the listing', async status => {
    fake.checkUpdate.mockResolvedValueOnce({ status });
    const { checkStoreUpdate } = await import('./playStore');
    expect(await checkStoreUpdate()).toBe(status);
    expect(fake.checkUpdate).toHaveBeenCalledExactlyOnceWith();
    expect(fake.openListing).not.toHaveBeenCalled();
  });
  it('keeps a failed or malformed check unknown and supports an explicit retry after a failed handoff', async () => {
    fake.checkUpdate.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ status: 'stale' }).mockResolvedValueOnce(null);
    fake.openListing.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
    const { checkStoreUpdate, openPlayListing } = await import('./playStore');
    for (let i = 0; i < 3; i++) expect(await checkStoreUpdate()).toBe('unknown');
    expect(fake.openListing).not.toHaveBeenCalled();
    expect(await openPlayListing()).toBe(false);
    expect(await openPlayListing()).toBe(true);
  });
});
