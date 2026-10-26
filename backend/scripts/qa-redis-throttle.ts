/** Atomic distributed rate limits, against an explicitly provided disposable local Redis. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Redis } from 'ioredis';
import { RedisThrottleStorage } from '../src/common/redis-throttle.storage';

async function main() {
  const url = new URL(process.env.QA_REDIS_URL ?? '');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'QA requires local Redis');
  const clients = [new Redis(url.href), new Redis(url.href)];
  const stores = clients.map((client) => new RedisThrottleStorage(url.href, client));
  try {
    await Promise.all(clients.map((client) => client.ping()));
    const key = randomUUID();
    const hits = await Promise.all(
      Array.from({ length: 40 }, (_, i) => stores[i % 2].increment(key, 5000, 5, 5000, 'qa')),
    );
    assert.equal(hits.filter((hit) => !hit.isBlocked).length, 5);
    assert.equal(hits.filter((hit) => hit.isBlocked).length, 35);
    assert.ok(hits.every((hit) => hit.totalHits <= 6));
    assert.ok(hits.filter((hit) => hit.isBlocked).every((hit) => hit.timeToBlockExpire > 0));
    assert.equal((await stores[0].increment(key, 5000, 5, 5000, 'separate')).totalHits, 1);
    const short = randomUUID();
    await stores[0].increment(short, 2000, 1, 120, 'qa');
    assert.equal((await stores[1].increment(short, 2000, 1, 120, 'qa')).isBlocked, true);
    await delay(180);
    assert.equal((await stores[0].increment(short, 2000, 1, 120, 'qa')).totalHits, 1);
    const expires = randomUUID();
    await stores[0].increment(expires, 80, 2, 80, 'qa');
    await delay(130);
    assert.equal((await stores[1].increment(expires, 80, 2, 80, 'qa')).totalHits, 1);
    clients[1].disconnect();
    await assert.rejects(stores[1].increment(randomUUID(), 1000, 2, 1000, 'qa'), /No se pudo validar/);
    console.log(
      'OK Redis: 40 concurrent requests across two clients, shared limits, independent names, expiry, block reset and outage fail-closed',
    );
  } finally {
    await Promise.all(stores.map((store) => store.onModuleDestroy()));
  }
}
main().catch(() => {
  console.error('Redis throttle QA failed');
  process.exitCode = 1;
});
