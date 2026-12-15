import { describe, expect, it } from 'vitest';
import { redactForLog } from '../../src/common/redact';
import { parseEnv } from '../../src/config/env';

describe('env config and redaction', () => {
  it('rejects public host', () => {
    expect(() => parseEnv({ HOST: '0.0.0.0' })).toThrow(/HOST/);
    expect(() => parseEnv({ HOST: '192.168.1.10' })).toThrow(/HOST/);
    expect(() => parseEnv({ PORT: '0' })).toThrow(/PORT/);
    expect(() => parseEnv({ PORT: '70000' })).toThrow(/PORT/);
    expect(() => parseEnv({ PROVIDER_MODE: 'scraper' })).toThrow(/PROVIDER_MODE/);
  });

  it('requires key only in live mode', () => {
    const fixtureConfig = parseEnv({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3000',
      PROVIDER_MODE: 'fixture',
    });
    expect(fixtureConfig.providerMode).toBe('fixture');
    expect(fixtureConfig.addLiveTagApiKey).toBeUndefined();

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: '3000',
        PROVIDER_MODE: 'live',
      }),
    ).toThrow(/ADDLIVETAG_API_KEY/);

    const liveConfig = parseEnv({
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: '3000',
      PROVIDER_MODE: 'live',
      ADDLIVETAG_API_KEY: 'fake-test-key-value',
    });
    expect(liveConfig.providerMode).toBe('live');
    expect(liveConfig.addLiveTagApiKey).toBe('fake-test-key-value');
  });

  it('redacts nested secrets', () => {
    const sentinel = 'SENTINEL_SECRET_987654321';
    const rootCause = new Error(
      `Upstream failed at https://user:${sentinel}@api.example.com/v1?api_key=${sentinel}`,
    );
    const outerError = new Error(`Request failed with Bearer ${sentinel}`, {
      cause: rootCause,
    });
    const payload = {
      requestId: 'req-1',
      headers: {
        authorization: `Bearer ${sentinel}`,
        'x-api-key': sentinel,
        'content-type': 'application/json',
      },
      url: `https://api.example.com/items?token=${sentinel}&id=123`,
      nested: {
        apiKey: sentinel,
        error: outerError,
      },
    };

    const output = JSON.stringify(redactForLog(payload, [sentinel]));
    expect(output).not.toContain(sentinel);
    expect(output).toContain('[REDACTED]');
    expect(output).toContain('application/json');
  });

  it('blocks outbound non-loopback HTTP requests in test runner', async () => {
    expect(process.env.PROVIDER_MODE).toBe('fixture');
    await expect(fetch('https://example.com/health')).rejects.toThrow(/Outbound HTTP request/);
  });
});
