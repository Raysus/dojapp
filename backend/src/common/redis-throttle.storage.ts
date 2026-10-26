import {
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { Redis } from 'ioredis';
import { createHash } from 'crypto';

/** One atomic Redis clock/window/block operation, shared by every API replica. */
export const THROTTLE_LUA = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local ttl, limit, duration = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local state = redis.call('HMGET', KEYS[1], 'hits', 'window', 'block')
local hits, window, blocked = tonumber(state[1]) or 0, tonumber(state[2]) or 0, tonumber(state[3]) or 0
if blocked > now then return {hits, math.max(0, window - now), 1, blocked - now} end
if blocked > 0 or window <= now then hits = 0; window = now + ttl; blocked = 0 end
hits = hits + 1
if hits > limit then blocked = now + duration end
redis.call('HSET', KEYS[1], 'hits', hits, 'window', window, 'block', blocked)
redis.call('PEXPIRE', KEYS[1], math.max(window, blocked) - now)
return {hits, math.max(0, window - now), blocked > now and 1 or 0, math.max(0, blocked - now)}
`;

export class RedisThrottleStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly redis: Redis;
  constructor(url: string, client?: Redis) {
    this.redis =
      client ??
      new Redis(url, {
        maxRetriesPerRequest: 1,
        connectTimeout: 3000,
        enableOfflineQueue: false,
      });
    this.redis.on('error', () => undefined);
  }
  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ) {
    if (
      ![ttl, limit, blockDuration].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      )
    )
      throw new ServiceUnavailableException('Configuración de límite inválida');
    const digest = createHash('sha256')
      .update(`${throttlerName}:${key}`)
      .digest('hex');
    try {
      const result: unknown = await this.redis.eval(
        THROTTLE_LUA,
        1,
        `dojirapp:throttle:${digest}`,
        ttl,
        limit,
        blockDuration,
      );
      if (
        !Array.isArray(result) ||
        result.length !== 4 ||
        !result.every(
          (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0,
        )
      )
        throw new Error('Invalid Redis result');
      const [totalHits, expires, blocked, blockExpires] = result as number[];
      return {
        totalHits,
        timeToExpire: Math.ceil(expires / 1000),
        isBlocked: blocked === 1,
        timeToBlockExpire: Math.ceil(blockExpires / 1000),
      };
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo validar el límite de solicitudes. Inténtalo de nuevo.',
      );
    }
  }
  async onModuleDestroy() {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}
