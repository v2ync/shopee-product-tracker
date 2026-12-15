import { describe, expect, it, vi } from 'vitest';
import { prepareTestDatabase } from '../../../../scripts/db-target.mjs';

const DEV_URL = 'postgresql://shopee_dev:dev_pass@127.0.0.1:5432/shopee_dev?schema=public';
const VALID_TEST_URL =
  'postgresql://shopee_test:test_pass@127.0.0.1:5433/shopee_test?schema=public';

describe('test database target isolation', () => {
  it('refuses development database', async () => {
    const runMigrate = vi.fn();
    const verifyConnection = vi.fn().mockResolvedValue({
      database: 'shopee_test',
      user: 'shopee_test',
    });

    // 1. Missing TEST_DATABASE_URL
    await expect(
      prepareTestDatabase({ testUrl: '', devUrl: DEV_URL, verifyConnection, runMigrate }),
    ).rejects.toThrow(/TEST_DATABASE_URL/);

    // 2. Different password, same host/port/db as dev
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_test:different_pass@127.0.0.1:5432/shopee_dev',
        devUrl: DEV_URL,
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/development|port|database/i);

    // 3. localhost vs 127.0.0.1 on the same port and database as dev
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_test:test_pass@localhost:5432/shopee_dev',
        devUrl: DEV_URL,
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/development|port|database/i);

    // 4. localhost vs 127.0.0.1 collision even when devUrl uses port 5433 & shopee_test
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_test:test_pass@localhost:5433/shopee_test',
        devUrl: 'postgresql://shopee_dev:other_pass@127.0.0.1:5433/shopee_test',
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/matches development database/i);

    // 5. Wrong role
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_dev:test_pass@127.0.0.1:5433/shopee_test',
        devUrl: DEV_URL,
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/role|user/i);

    // 6. Wrong database name
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_test:test_pass@127.0.0.1:5433/shopee_dev',
        devUrl: DEV_URL,
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/database/i);

    // 7. Non-loopback host
    await expect(
      prepareTestDatabase({
        testUrl: 'postgresql://shopee_test:test_pass@192.168.1.50:5433/shopee_test',
        devUrl: DEV_URL,
        verifyConnection,
        runMigrate,
      }),
    ).rejects.toThrow(/loopback/i);

    // 8. Live DB check reports wrong current_database or current_user
    const badLiveVerify = vi.fn().mockResolvedValue({
      database: 'shopee_dev',
      user: 'shopee_test',
    });
    await expect(
      prepareTestDatabase({
        testUrl: VALID_TEST_URL,
        devUrl: DEV_URL,
        verifyConnection: badLiveVerify,
        runMigrate,
      }),
    ).rejects.toThrow(/current_database/i);

    expect(runMigrate).not.toHaveBeenCalled();
  });

  it('runs migrate only after static and live target checks pass', async () => {
    const runMigrate = vi.fn().mockResolvedValue(undefined);
    const verifyConnection = vi.fn().mockResolvedValue({
      database: 'shopee_test',
      user: 'shopee_test',
    });

    await prepareTestDatabase({
      testUrl: VALID_TEST_URL,
      devUrl: DEV_URL,
      verifyConnection,
      runMigrate,
    });

    expect(verifyConnection).toHaveBeenCalledTimes(1);
    expect(runMigrate).toHaveBeenCalledTimes(1);
    expect(runMigrate).toHaveBeenCalledWith(VALID_TEST_URL);
  });
});
