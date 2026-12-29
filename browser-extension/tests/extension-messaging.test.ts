import { beforeEach, describe, expect, it, vi } from 'vitest';

type RuntimeListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (res: unknown) => void,
) => boolean | void;

function setupChromeMock() {
  const sessionStore = new Map<string, unknown>();
  const runtimeListeners: RuntimeListener[] = [];

  const chromeMock = {
    sidePanel: {
      setPanelBehavior: vi.fn().mockResolvedValue(undefined),
    },
    storage: {
      session: {
        get: vi.fn(async (key: string) => ({ [key]: sessionStore.get(key) })),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) {
            sessionStore.set(k, v);
          }
        }),
        remove: vi.fn(async (key: string) => {
          sessionStore.delete(key);
        }),
      },
    },
    runtime: {
      sendMessage: vi.fn(),
      onMessage: {
        addListener: vi.fn((fn: RuntimeListener) => {
          runtimeListeners.push(fn);
        }),
      },
    },
  };

  (globalThis as unknown as { chrome: unknown }).chrome = chromeMock;
  return { chromeMock, runtimeListeners, sessionStore };
}

describe('Extension Security & RAM-Only Session Queue', () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = '';
    delete document.documentElement.dataset.fareclaimExtension;
  });

  it('content-fareclaim rejects cross-origin and non-self-source postMessage events', async () => {
    const { chromeMock } = setupChromeMock();
    await import('../src/content-fareclaim.js');

    expect(document.documentElement.dataset.fareclaimExtension).toBe('1');

    // Spoofed origin must be ignored
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.example.com',
        source: window,
        data: {
          type: 'FARECLAIM_START_CLAIM',
          provider: 'qld',
          trips: [{ date: '2026-12-20', from: 'A', to: 'B', fare: 2.5, potentialRefund: 2.0, message: 'hi' }],
        },
      }),
    );

    // Different source window must be ignored
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        source: null,
        data: {
          type: 'FARECLAIM_START_CLAIM',
          provider: 'qld',
          trips: [{ date: '2026-12-20', from: 'A', to: 'B', fare: 2.5, potentialRefund: 2.0, message: 'hi' }],
        },
      }),
    );

    expect(chromeMock.runtime.sendMessage).not.toHaveBeenCalled();

    // Legitimate same-origin, same-window message is forwarded
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        source: window,
        data: {
          type: 'FARECLAIM_START_CLAIM',
          provider: 'nsw',
          paymentMedium: 'contactless',
          trips: [{ date: '2026-12-20', from: 'Wynyard', to: 'Unknown', fare: 9.65, potentialRefund: 9.65, message: 'refund' }],
        },
      }),
    );

    expect(chromeMock.runtime.sendMessage).toHaveBeenCalledTimes(1);
    const sent = chromeMock.runtime.sendMessage.mock.calls[0][0];
    expect(sent.type).toBe('START_CLAIM_QUEUE');
    expect(sent.payload.provider).toBe('nsw');
    expect(sent.payload.paymentMedium).toBe('contactless');
    expect(sent.payload.trips[0].submitted).toBe(false);

    // Ping/Pong handshake on same origin
    const postMessageSpy = vi.spyOn(window, 'postMessage');
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        source: window,
        data: { type: 'FARECLAIM_EXT_PING' },
      }),
    );
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: 'FARECLAIM_EXT_PONG' },
      window.location.origin,
    );

    // Caps trips at 200 and sanitizes invalid/negative amounts & unknown providers
    const oversizedTrips = Array.from({ length: 210 }, (_, idx) => ({
      date: '2026-12-20',
      from: `Stop ${idx}`,
      to: 'Central',
      fare: idx === 0 ? -5 : 2.5,
      potentialRefund: idx === 0 ? 99_999 : 2.0,
      message: 'refund',
    }));
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        source: window,
        data: {
          type: 'FARECLAIM_START_CLAIM',
          provider: 'invalid-provider',
          paymentMedium: 'crypto',
          trips: oversizedTrips,
        },
      }),
    );
    expect(chromeMock.runtime.sendMessage).toHaveBeenCalledTimes(2);
    const cappedSent = chromeMock.runtime.sendMessage.mock.calls[1][0];
    expect(cappedSent.payload.provider).toBe('qld');
    expect(cappedSent.payload.paymentMedium).toBe('smartcard');
    expect(cappedSent.payload.trips).toHaveLength(200);
    expect(cappedSent.payload.trips[0].fare).toBe(0);
    expect(cappedSent.payload.trips[0].potentialRefund).toBe(0);
  });

  it('background manages claim queue in RAM-only chrome.storage.session and marks trips submitted', async () => {
    const { runtimeListeners } = setupChromeMock();
    await import('../src/background.js');

    expect(runtimeListeners).toHaveLength(1);
    const listener = runtimeListeners[0];

    const callListener = (msg: unknown) =>
      new Promise<Record<string, unknown>>((resolve) => {
        listener(msg, {}, (res) => resolve(res as Record<string, unknown>));
      });

    const markMissingRes = await callListener({ type: 'MARK_TRIP_SUBMITTED', tripId: 'trip-1' });
    expect(markMissingRes.ok).toBe(false);

    const startRes = await callListener({
      type: 'START_CLAIM_QUEUE',
      payload: {
        provider: 'qld',
        paymentMedium: 'smartcard',
        trips: [
          {
            id: 'trip-1',
            date: '2026-12-20',
            from: 'Central',
            to: 'Unknown',
            fare: 2.5,
            potentialRefund: 2.0,
            message: 'Refund please',
            submitted: false,
          },
        ],
      },
    });
    expect(startRes.ok).toBe(true);

    const markRes = await callListener({ type: 'MARK_TRIP_SUBMITTED', tripId: 'trip-1' });
    expect(markRes.ok).toBe(true);
    const queue = markRes.queue as { trips: Array<{ id: string; submitted: boolean }> };
    expect(queue.trips[0].submitted).toBe(true);

    const clearRes = await callListener({ type: 'CLEAR_CLAIM_QUEUE' });
    expect(clearRes.ok).toBe(true);

    const emptyRes = await callListener({ type: 'GET_CLAIM_QUEUE' });
    expect(emptyRes.queue).toBeNull();
  });

  it('content-portal scans rows, autofills forms, and exports zero-PII redacted DOM snapshot', async () => {
    const { runtimeListeners } = setupChromeMock();
    document.body.innerHTML = `
      <table>
        <tbody>
          <tr>
            <td>2026-12-20</td>
            <td>08:15 AM</td>
            <td>Central Station</td>
            <td>Jane Citizen jane@example.com 4111111111111111</td>
            <td>$2.50</td>
          </tr>
        </tbody>
      </table>
      <form>
        <textarea name="enquiry_comments"></textarea>
      </form>
    `;

    await import('../src/content-portal.js');
    const listener = runtimeListeners[0];

    let scanRes: { ok: boolean; rows?: Array<{ date: string }> } | undefined;
    listener({ type: 'SCAN_PORTAL_DOM' }, {}, (res) => {
      scanRes = res as typeof scanRes;
    });
    expect(scanRes?.ok).toBe(true);
    expect(scanRes?.rows).toHaveLength(1);

    let fillRes: { ok: boolean; filledCount?: number } | undefined;
    listener(
      {
        type: 'FILL_PORTAL_FORM',
        trip: {
          id: 't1',
          date: '2026-12-20',
          from: 'Central Station',
          to: 'Unknown',
          fare: 2.5,
          potentialRefund: 2.0,
          message: 'Refund default fare $2.50',
        },
      },
      {},
      (res) => {
        fillRes = res as typeof fillRes;
      },
    );
    expect(fillRes?.ok).toBe(true);
    expect(fillRes?.filledCount).toBe(1);
    expect(document.querySelector('textarea')?.value).toContain('Refund default fare $2.50');

    let response: { ok: boolean; snapshot?: { sampleRows: Array<{ to: string }> } } | undefined;
    listener({ type: 'EXPORT_REDACTED_DOM' }, {}, (res) => {
      response = res as typeof response;
    });

    expect(response?.ok).toBe(true);
    const rowText = JSON.stringify(response?.snapshot);
    expect(rowText).not.toContain('jane@example.com');
    expect(rowText).not.toContain('4111111111111111');
    expect(rowText).toContain('Central Station');
  });
});
