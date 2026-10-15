import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCachedToken } from '../platform/token';
import { enqueueClassRequest, listQueuedClassRequests, loadClassRequestsCache } from '../platform/classRequestsOffline';
import { createClassRequest, type ClassRequest } from './classRequests.service';
import { syncClassRequests } from './classRequestsSync.service';
vi.mock('./classRequests.service', () => ({ createClassRequest: vi.fn() }));
const input = { date: '2099-10-19', reason: 'Viaje familiar' };
const notice: ClassRequest = { id: 'server', studentId: 's1', date: input.date, slotId: '', reason: input.reason, status: 'PENDING', makeupStatus: 'NONE', makeupDate: null, makeupSlotId: null, reviewNote: null, student: { name: 'Ana' }, createdBy: null, reviewedBy: null };
const token = (actor: string) => `header.${btoa(JSON.stringify({ sub: actor }))}.signature`;
describe('offline notice synchronization', () => {
  beforeEach(() => { vi.resetAllMocks(); setCachedToken(token('parent')); vi.mocked(createClassRequest).mockResolvedValue(notice); });
  it('keeps a lost response queued and retries with the same identifier', async () => {
    const item = await enqueueClassRequest('parent', 'd1', 's1', input);
    vi.mocked(createClassRequest).mockRejectedValueOnce(new Error('Network Error'));
    await syncClassRequests('parent');
    expect(await listQueuedClassRequests('parent')).toHaveLength(1);
    await syncClassRequests('parent');
    expect(createClassRequest).toHaveBeenNthCalledWith(1, 'd1', expect.objectContaining({ clientRequestId: item.id }), token('parent'));
    expect(createClassRequest).toHaveBeenNthCalledWith(2, 'd1', expect.objectContaining({ clientRequestId: item.id }), token('parent'));
    expect(await listQueuedClassRequests('parent')).toHaveLength(0);
    expect((await loadClassRequestsCache('parent', 'd1', 's1'))?.items[0].id).toBe('server');
  });
  it('never submits another account’s pending notice', async () => {
    await enqueueClassRequest('parent', 'd1', 's1', input);
    setCachedToken(token('someone-else'));
    await syncClassRequests('parent');
    expect(createClassRequest).not.toHaveBeenCalled();
    expect(await listQueuedClassRequests('someone-else')).toHaveLength(0);
    expect(await listQueuedClassRequests('parent')).toHaveLength(1);
  });
  it('serializes simultaneous synchronization and drains notices added during upload', async () => {
    await enqueueClassRequest('parent', 'd1', 's1', input);
    let release!: (value: ClassRequest) => void;
    vi.mocked(createClassRequest).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const first = syncClassRequests('parent');
    const second = syncClassRequests('parent');
    expect(second).toBe(first);
    await vi.waitFor(() => expect(createClassRequest).toHaveBeenCalledTimes(1));
    await enqueueClassRequest('parent', 'd1', 's2', input);
    release(notice);
    await first;
    expect(createClassRequest).toHaveBeenCalledTimes(2);
    expect(await listQueuedClassRequests('parent')).toHaveLength(0);
  });
  it('retains forbidden sends for review without automatic retry loops', async () => {
    await enqueueClassRequest('parent', 'd1', 's1', input);
    vi.mocked(createClassRequest).mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { message: 'Vínculo revocado' } } });
    await syncClassRequests('parent'); await syncClassRequests('parent');
    expect(createClassRequest).toHaveBeenCalledTimes(1);
    expect((await listQueuedClassRequests('parent'))[0]).toMatchObject({ blocked: true, error: 'Vínculo revocado' });
  });
});
