import type { PaymentMedium, TransportProvider } from '@fareclaim/fare-engine';
import type { QueuedClaimTrip } from './messages.js';

const VALID_PROVIDERS = new Set<TransportProvider>([
  'qld',
  'nsw',
  'vic',
  'wa',
  'act',
  'tas',
  'nt',
  'sa',
  'unknown',
]);

const VALID_MEDIUMS = new Set<PaymentMedium>(['smartcard', 'contactless']);
const MAX_QUEUED_TRIPS = 200;

function sanitizeString(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function sanitizeAmount(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 && num <= 10_000 ? Math.round(num * 100) / 100 : 0;
}

/**
 * Runs ONLY on https://fareclaim.app/* (and http://127.0.0.1:4321/* in dev builds).
 * Signals extension presence to ClaimStage.tsx and forwards validated claim queues to
 * RAM-only chrome.storage.session via background.ts.
 */
document.documentElement.dataset.fareclaimExtension = '1';

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window || event.origin !== window.location.origin) {
    return;
  }

  const data = event.data as
    | { type: 'FARECLAIM_EXT_PING' }
    | {
        type: 'FARECLAIM_START_CLAIM';
        provider?: unknown;
        paymentMedium?: unknown;
        trips?: unknown;
      }
    | undefined;

  if (!data || typeof data !== 'object') return;

  if (data.type === 'FARECLAIM_EXT_PING') {
    window.postMessage({ type: 'FARECLAIM_EXT_PONG' }, window.location.origin);
    return;
  }

  if (data.type === 'FARECLAIM_START_CLAIM' && Array.isArray(data.trips)) {
    const provider: TransportProvider =
      typeof data.provider === 'string' && VALID_PROVIDERS.has(data.provider as TransportProvider)
        ? (data.provider as TransportProvider)
        : 'qld';
    const paymentMedium: PaymentMedium =
      typeof data.paymentMedium === 'string' &&
      VALID_MEDIUMS.has(data.paymentMedium as PaymentMedium)
        ? (data.paymentMedium as PaymentMedium)
        : 'smartcard';

    const trips: QueuedClaimTrip[] = data.trips
      .slice(0, MAX_QUEUED_TRIPS)
      .filter((t): t is Record<string, unknown> => typeof t === 'object' && t !== null)
      .map((t, idx) => ({
        id: `trip-${idx}-${Date.now()}`,
        date: sanitizeString(t.date, 40),
        touchOnTime: typeof t.touchOnTime === 'string' ? sanitizeString(t.touchOnTime, 20) : null,
        from: sanitizeString(t.from, 160),
        to: sanitizeString(t.to, 160),
        fare: sanitizeAmount(t.fare),
        potentialRefund: sanitizeAmount(t.potentialRefund),
        message: sanitizeString(t.message, 1200),
        submitted: false,
      }))
      .filter((t) => Boolean(t.date) && Boolean(t.from));

    if (trips.length === 0) return;

    void chrome.runtime.sendMessage({
      type: 'START_CLAIM_QUEUE',
      payload: {
        provider,
        paymentMedium,
        trips,
      },
    });
  }
});
