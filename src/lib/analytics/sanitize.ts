import { ALLOWED_EVENT_NAMES } from './events';
import { APP_NAME } from './config';

/**
 * What leaves the device is a route TEMPLATE, never the real address: shared
 * links carry the whole group in the hash (`#v3.…`) and group ids are in the
 * path. Everything here is pure.
 */

const GROUP_TABS = new Set(['expenses', 'balances', 'members']);
const SNAPSHOT_TABS = new Set(['expenses', 'balances']);

/** `/groups/abc_-X/expenses` becomes `/groups/[id]/expenses`. */
export function routeTemplate(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return '/';
  const [first, second, third] = segments;
  const tail = (allowed: Set<string>, part: string | undefined) =>
    part === undefined ? '' : `/${allowed.has(part) ? part : '[other]'}`;

  if (first === 'preguntas' && segments.length === 1) return '/preguntas';
  // A Shared group's link: the code lets anyone in, so it never leaves.
  if (first === 'g') return '/g/[code]';
  if (first === 'groups') {
    if (second === 'new' && segments.length === 2) return '/groups/new';
    if (second === undefined) return '/groups';
    if (segments.length > 3) return '/groups/[id]/[other]';
    return `/groups/[id]${tail(GROUP_TABS, third)}`;
  }
  if (first === 'shared') {
    if (second === undefined) return '/shared';
    // `/shared/expenses` (a link) or `/shared/<id>` (a saved capture).
    if (SNAPSHOT_TABS.has(second) && third === undefined) {
      return `/shared/${second}`;
    }
    if (segments.length > 3) return '/shared/[id]/[other]';
    return `/shared/[id]${tail(SNAPSHOT_TABS, third)}`;
  }
  return '/[other]';
}

/** `https://host/groups/x/balances?f=a#v3.zzz` becomes `https://host/groups/[id]/balances`. */
export function sanitizeUrl(url: string): string | undefined {
  try {
    const { origin, pathname } = new URL(url);
    return `${origin}${routeTemplate(pathname)}`;
  } catch {
    return undefined;
  }
}

/** The referrer keeps only its origin (`$direct` is PostHog's "no referrer"). */
export function sanitizeReferrer(referrer: string): string | undefined {
  if (referrer === '$direct') return referrer;
  try {
    const { origin } = new URL(referrer);
    return origin === 'null' ? undefined : origin;
  } catch {
    return undefined;
  }
}

/**
 * Text of an error (message, stack) with the addresses it mentions made
 * harmless: app routes become templates, any other address loses its query
 * and hash, and a bare `#v3.…` link payload is hidden. Message and stack stay.
 */
export function scrubText(text: string): string {
  return (
    text
      .replace(/https?:\/\/[^\s"'<>)\]]+/g, (match) => {
        try {
          const { origin, pathname } = new URL(match);
          const isRoute =
            pathname === '/' ||
            /^\/(groups|shared|preguntas)(\/|$)/.test(pathname);
          return `${origin}${isRoute ? routeTemplate(pathname) : pathname}`;
        } catch {
          return match.split(/[?#]/)[0];
        }
      })
      .replace(/#v\d+\.[A-Za-z0-9_-]+/g, '#[hash]')
      // Shared group link codes, in a path or a Firestore document name.
      .replace(/(\/g\/|invites\/)[A-Za-z0-9_-]{16}/g, '$1[code]')
  );
}

function scrubDeep(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, scrubDeep(v, depth + 1)])
  );
}

type Props = Record<string, unknown>;

/** Rewrites every address-like property PostHog adds on its own. */
function sanitizeProps(props: Props, isException: boolean): Props {
  const out: Props = {};
  for (const [key, value] of Object.entries(props)) {
    const lower = key.toLowerCase();
    if (typeof value === 'string' && /(^|[_$])pathname$/.test(lower)) {
      out[key] = routeTemplate(value);
    } else if (typeof value === 'string' && /(^|[_$])referrer$/.test(lower)) {
      const origin = sanitizeReferrer(value);
      if (origin !== undefined) out[key] = origin;
    } else if (typeof value === 'string' && /(^|[_$])url$/.test(lower)) {
      const url = sanitizeUrl(value);
      if (url !== undefined) out[key] = url;
    } else if (lower === 'title') {
      // The page title could carry a group name some day: never sent.
      continue;
    } else if (lower === '$referring_domain' && typeof value === 'string') {
      if (!/[/?#]/.test(value)) out[key] = value;
    } else if (isException) {
      out[key] = scrubDeep(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** The part of `posthog-js`'s `CaptureResult` that matters here. */
export interface CaptureLike {
  event: string;
  properties?: Props;
  $set?: Props;
  $set_once?: Props;
}

/**
 * `before_send`: the last gate before anything leaves the device. Drops any
 * event that is not one of ours (autocapture, web vitals, flags...), rewrites
 * addresses to templates, and makes sure `app` and `version` are there.
 */
export function sanitizeEvent<T extends CaptureLike>(
  capture: T,
  version: string
): T | null {
  if (!ALLOWED_EVENT_NAMES.has(capture.event)) return null;
  const isException = capture.event === '$exception';
  const next: T = {
    ...capture,
    properties: {
      ...sanitizeProps(capture.properties ?? {}, isException),
      app: APP_NAME,
      version,
    },
  };
  if (capture.$set) next.$set = sanitizeProps(capture.$set, false);
  if (capture.$set_once)
    next.$set_once = sanitizeProps(capture.$set_once, false);
  return next;
}
