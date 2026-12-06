import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  bind: vi.fn(async () => {}), start: vi.fn(async () => {}),
  read: vi.fn(async () => ({status:'off', trips:[]})), permissions: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: {getPlatform: () => 'android'}, registerPlugin: () => mocks }));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: {requestPermissions: mocks.permissions} }));
import { bindTrips, controlTrips } from './trips';

it('rejects an old permission response after changing account and returning to the same car', async () => {
  let resolvePermission!: (permission: {location: string}) => void;
  mocks.permissions.mockReturnValue(new Promise(resolve => { resolvePermission = resolve; }));
  await bindTrips('owner','a');
  const pending = controlTrips('owner/a','start');
  await vi.waitFor(() => expect(mocks.permissions).toHaveBeenCalledOnce());
  await bindTrips('owner','b');
  await bindTrips('owner','a');
  resolvePermission({location:'granted'});
  await expect(pending).rejects.toThrow('בחירת הרכב השתנתה');
  expect(mocks.start).not.toHaveBeenCalled();
});
