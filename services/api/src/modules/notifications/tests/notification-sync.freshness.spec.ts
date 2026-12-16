import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { NotificationSyncService } from '../notification-sync.service';

/**
 * When the inbox looks at a person's records is a latency rule, not a data rule: the first look is waited for, a stale
 * later one runs behind the response, and requests that overlap share one look.
 */
describe('NotificationSyncService freshness', () => {
  const user = (id: string) => ({ userId: id, roles: ['STUDENT'] }) as unknown as AuthenticatedUser;
  let service: NotificationSyncService;
  let release: Array<() => void>;
  let looks: number;

  beforeEach(() => {
    service = new NotificationSyncService({} as never, {} as never);
    release = [];
    looks = 0;
    // Replace the database work with a look that finishes only when the test says so.
    jest.spyOn(service as never, 'look').mockImplementation((() => {
      looks++;
      // Mirror the real method's bookkeeping, which marks the person as seen when a look starts.
      (service as unknown as { lastSync: Map<string, number> }).lastSync.set('u1', Date.now());
      return new Promise<void>((resolve) => release.push(resolve));
    }) as never);
  });

  const settled = async (p: Promise<unknown>) => {
    let done = false;
    void p.then(() => (done = true));
    await new Promise((r) => setImmediate(r));
    return done;
  };

  it('waits for a person\'s first look', async () => {
    const first = service.syncForInbox(user('u1'));
    expect(await settled(first)).toBe(false);
    release[0]();
    await first;
    expect(looks).toBe(1);
  });

  it('does not look again while the last look is fresh', async () => {
    const first = service.syncForInbox(user('u1'));
    release[0]();
    await first;
    await service.syncForInbox(user('u1'));
    await service.syncIfStale(user('u1'));
    expect(looks).toBe(1);
  });

  it('refreshes a stale look behind the response without waiting for it', async () => {
    const first = service.syncForInbox(user('u1'));
    release[0]();
    await first;
    (service as unknown as { lastSync: Map<string, number> }).lastSync.set('u1', Date.now() - 20_000);

    const again = service.syncForInbox(user('u1'));
    expect(await settled(again)).toBe(true); // not held up by the refresh
    expect(looks).toBe(2); // but the refresh did start
    release[1]();
  });

  it('keeps the badge less eager than the inbox', async () => {
    const first = service.syncIfStale(user('u1'));
    release[0]();
    await first;
    (service as unknown as { lastSync: Map<string, number> }).lastSync.set('u1', Date.now() - 20_000);
    await service.syncIfStale(user('u1')); // 20 s old: fresh enough for the badge
    expect(looks).toBe(1);
  });

  it('shares one look between overlapping requests for the same person', async () => {
    const a = service.sync(user('u1'));
    const b = service.sync(user('u1'));
    const c = service.syncForInbox(user('u1'));
    expect(looks).toBe(1);
    release[0]();
    await Promise.all([a, b, c]);
    expect(looks).toBe(1);
  });
});
