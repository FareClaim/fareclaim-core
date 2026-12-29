import type { ClaimQueueState, ExtensionMessage } from './messages.js';

const SESSION_QUEUE_KEY = 'fareclaim_claim_queue';

function updateBadge(queue: ClaimQueueState | null | undefined) {
  if (!chrome.action?.setBadgeText) return;
  const remaining = queue?.trips.filter((t) => !t.submitted).length ?? 0;
  void chrome.action.setBadgeText({ text: remaining > 0 ? String(remaining) : '' }).catch(() => {});
  if (remaining > 0 && chrome.action.setBadgeBackgroundColor) {
    void chrome.action.setBadgeBackgroundColor({ color: '#0284c7' }).catch(() => {});
  }
}

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {
    // Older Chrome versions ignore setPanelBehavior
  });

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse: (res: unknown) => void) => {
    if (message.type === 'START_CLAIM_QUEUE') {
      const state: ClaimQueueState = {
        ...message.payload,
        updatedAt: Date.now(),
      };
      chrome.storage.session
        .set({ [SESSION_QUEUE_KEY]: state })
        .then(() => {
          updateBadge(state);
          sendResponse({ ok: true });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message.type === 'GET_CLAIM_QUEUE') {
      chrome.storage.session
        .get(SESSION_QUEUE_KEY)
        .then((res) => sendResponse({ queue: (res[SESSION_QUEUE_KEY] as ClaimQueueState) ?? null }))
        .catch(() => sendResponse({ queue: null }));
      return true;
    }

    if (message.type === 'MARK_TRIP_SUBMITTED') {
      chrome.storage.session
        .get(SESSION_QUEUE_KEY)
        .then(async (res) => {
          const queue = res[SESSION_QUEUE_KEY] as ClaimQueueState | undefined;
          if (!queue) {
            sendResponse({ ok: false });
            return;
          }
          queue.trips = queue.trips.map((t) =>
            t.id === message.tripId ? { ...t, submitted: true } : t,
          );
          queue.updatedAt = Date.now();
          await chrome.storage.session.set({ [SESSION_QUEUE_KEY]: queue });
          updateBadge(queue);
          sendResponse({ ok: true, queue });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message.type === 'CLEAR_CLAIM_QUEUE') {
      chrome.storage.session
        .remove(SESSION_QUEUE_KEY)
        .then(() => {
          updateBadge(null);
          sendResponse({ ok: true });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    return false;
  },
);
