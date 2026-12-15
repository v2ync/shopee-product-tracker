import 'reflect-metadata';
import http from 'node:http';
import https from 'node:https';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isLoopbackHost(host: string | null | undefined): boolean {
  if (!host) return true;
  const cleaned = host.replace(/^\[|\]$/g, '').toLowerCase();
  return LOOPBACK_HOSTS.has(cleaned) || LOOPBACK_HOSTS.has(host.toLowerCase());
}

function extractHost(input: unknown): string | undefined {
  if (typeof input === 'string') {
    try {
      return new URL(input).hostname;
    } catch {
      return undefined;
    }
  }
  if (input instanceof URL) return input.hostname;
  if (input && typeof input === 'object') {
    const obj = input as { hostname?: string; host?: string; url?: string };
    if (obj.hostname) return obj.hostname;
    if (obj.host) return obj.host.split(':')[0];
    if (obj.url) return extractHost(obj.url);
  }
  return undefined;
}

// Lock test runner to fixture mode and block outbound non-loopback HTTP calls.
process.env.NODE_ENV = 'test';
process.env.PROVIDER_MODE = 'fixture';

const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const host = extractHost(input);
  if (!isLoopbackHost(host)) {
    return Promise.reject(
      new Error(`Outbound HTTP request blocked in test runner: ${String(host)}`),
    );
  }
  return originalFetch(input, init);
};

function guardNodeRequest<T extends (...args: never[]) => unknown>(original: T): T {
  return ((...args: unknown[]) => {
    const host = extractHost(args[0]);
    if (!isLoopbackHost(host)) {
      throw new Error(`Outbound HTTP request blocked in test runner: ${String(host)}`);
    }
    return Reflect.apply(original, undefined, args);
  }) as unknown as T;
}

http.request = guardNodeRequest(http.request.bind(http));
http.get = guardNodeRequest(http.get.bind(http));
https.request = guardNodeRequest(https.request.bind(https));
https.get = guardNodeRequest(https.get.bind(https));
