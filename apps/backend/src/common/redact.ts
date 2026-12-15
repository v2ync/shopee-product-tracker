const REDACTED = '[REDACTED]';

const SENSITIVE_KEY_PATTERN =
  /^(authorization|x-api-key|api[-_]?key|cookie|set-cookie|password|passwd|secret|token|access[-_]?token|refresh[-_]?token|database[-_]?url|addlivetag[-_]?api[-_]?key)$/i;

const BEARER_PATTERN = /(Bearer\s+)[^\s"',;]+/gi;
const URL_CREDENTIALS_PATTERN = /([a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:)[^@\s/]+(@)/gi;
const SENSITIVE_QUERY_PATTERN = /([?&](?:api[_-]?key|apikey|token|secret|password|key)=)[^&#\s]+/gi;

export function redactString(input: string, secrets: string[] = []): string {
  let result = input
    .replace(BEARER_PATTERN, `$1${REDACTED}`)
    .replace(URL_CREDENTIALS_PATTERN, `$1${REDACTED}$2`)
    .replace(SENSITIVE_QUERY_PATTERN, `$1${REDACTED}`);

  for (const secret of secrets) {
    if (secret) {
      result = result.split(secret).join(REDACTED);
    }
  }
  return result;
}

export function redactForLog(
  value: unknown,
  secrets: string[] = [],
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value, secrets);
  if (typeof value !== 'object') return value;

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (value instanceof Error) {
    const out: Record<string, unknown> = {
      name: value.name,
      message: redactString(value.message, secrets),
    };
    if (value.stack) {
      out.stack = redactString(value.stack, secrets);
    }
    if ('cause' in value && value.cause !== undefined) {
      out.cause = redactForLog(value.cause, secrets, seen);
    }
    return out;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactForLog(item, secrets, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = REDACTED;
    } else {
      out[key] = redactForLog(entry, secrets, seen);
    }
  }
  return out;
}
