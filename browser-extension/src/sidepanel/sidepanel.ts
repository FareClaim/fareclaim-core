import {
  buildScanResult,
  buildTripMessage,
  detectProviderFromHostname,
  nswContactlessAdapter,
  qldContactlessAdapter,
  type ScanResult,
} from '@fareclaim/fare-engine';
import type { ClaimQueueState, PortalFillResponse, PortalScanResponse, QueuedClaimTrip } from '../messages.js';

const tabScan = document.getElementById('tab-scan') as HTMLButtonElement;
const tabQueue = document.getElementById('tab-queue') as HTMLButtonElement;
const viewScan = document.getElementById('view-scan') as HTMLElement;
const viewQueue = document.getElementById('view-queue') as HTMLElement;
const portalStatus = document.getElementById('sp-portal-status') as HTMLElement;
const scanStatus = document.getElementById('scan-status') as HTMLElement;
const scanResults = document.getElementById('scan-results') as HTMLElement;
const queueStatus = document.getElementById('queue-status') as HTMLElement;
const queueList = document.getElementById('queue-list') as HTMLUListElement;

function switchTab(target: 'scan' | 'queue') {
  const isScan = target === 'scan';
  tabScan.classList.toggle('is-active', isScan);
  tabQueue.classList.toggle('is-active', !isScan);
  tabScan.setAttribute('aria-selected', String(isScan));
  tabQueue.setAttribute('aria-selected', String(!isScan));
  viewScan.hidden = !isScan;
  viewQueue.hidden = isScan;
}

tabScan.addEventListener('click', () => switchTab('scan'));
tabQueue.addEventListener('click', () => {
  switchTab('queue');
  void loadQueue();
});

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

async function updatePortalHeader() {
  const tab = await getActiveTab();
  if (!tab?.url) return;
  try {
    const host = new URL(tab.url).hostname;
    const detected = detectProviderFromHostname(host);
    portalStatus.textContent = detected
      ? `${detected.provider.toUpperCase()} · ${detected.paymentMedium}`
      : host;
  } catch {
    portalStatus.textContent = 'Ready';
  }
}

document.getElementById('btn-scan-page')?.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    scanStatus.textContent = 'Open an official transit portal tab first.';
    return;
  }

  scanStatus.textContent = 'Scanning trips locally...';
  scanResults.innerHTML = '';

  try {
    const res = (await chrome.tabs.sendMessage(tab.id, {
      type: 'SCAN_PORTAL_DOM',
    })) as PortalScanResponse | undefined;

    if (!res?.ok || res.rows.length === 0) {
      scanStatus.textContent = 'No trip rows detected on this page. Open your travel history table and retry.';
      return;
    }

    const detected = detectProviderFromHostname(res.hostname) ?? {
      provider: 'qld' as const,
      paymentMedium: 'contactless' as const,
    };

    const parsedTrips =
      detected.provider === 'nsw'
        ? nswContactlessAdapter.parse(res.rows)
        : qldContactlessAdapter.parse(res.rows);
    const trips = parsedTrips.map((trip) => ({
      ...trip,
      paymentMedium: detected.paymentMedium,
    }));

    const result = buildScanResult(trips, detected.provider, detected.paymentMedium);
    renderScanResult(result);
  } catch {
    scanStatus.textContent = 'Could not read this tab. Open a supported QLD or NSW transit portal.';
  }
});

document.getElementById('btn-copy-redacted')?.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  try {
    const res = (await chrome.tabs.sendMessage(tab.id, {
      type: 'EXPORT_REDACTED_DOM',
    })) as { ok: boolean; snapshot?: unknown };
    if (res?.ok && res.snapshot) {
      await navigator.clipboard.writeText(JSON.stringify(res.snapshot, null, 2));
      scanStatus.textContent = 'Copied redacted zero-PII snapshot to clipboard.';
    }
  } catch {
    scanStatus.textContent = 'Open a supported transit portal first.';
  }
});

document.getElementById('btn-clear-queue')?.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CLEAR_CLAIM_QUEUE' });
  await loadQueue();
});

function renderScanResult(result: ScanResult) {
  scanStatus.textContent = `Checked ${result.summary.totalTrips} trips locally.`;
  scanResults.innerHTML = '';

  const summaryEl = document.createElement('div');
  summaryEl.className = 'sp-summary';
  const strong = document.createElement('strong');
  strong.textContent = `$${result.summary.eligiblePotentialRefund.toFixed(2)} claimable`;
  summaryEl.append(strong, document.createTextNode(` (${result.eligibleTrips.length} trips)`));
  scanResults.appendChild(summaryEl);

  if (result.reviewTrips.length > 0) {
    const rev = document.createElement('div');
    rev.className = 'sp-review-box';
    rev.textContent = `Action needed: ${result.reviewTrips.length} transfer(s) within 60 mins to check ($0 unverified estimate).`;
    scanResults.appendChild(rev);
  }

  if (result.eligibleTrips.length > 0) {
    const queueBtn = document.createElement('button');
    queueBtn.type = 'button';
    queueBtn.className = 'btn btn-primary';
    queueBtn.textContent = 'Queue all for autofill';
    queueBtn.addEventListener('click', async () => {
      const trips: QueuedClaimTrip[] = result.eligibleTrips.map((t, i) => ({
        id: `scan-${i}-${Date.now()}`,
        date: t.date.toISOString(),
        touchOnTime: t.touchOnTime,
        from: t.from,
        to: t.to,
        fare: t.fare,
        potentialRefund: t.potentialRefund,
        message: buildTripMessage(t),
        submitted: false,
      }));
      await chrome.runtime.sendMessage({
        type: 'START_CLAIM_QUEUE',
        payload: { provider: result.provider, paymentMedium: result.paymentMedium, trips },
      });
      switchTab('queue');
      await loadQueue();
    });
    scanResults.appendChild(queueBtn);
  }
}

async function loadQueue() {
  const res = (await chrome.runtime.sendMessage({ type: 'GET_CLAIM_QUEUE' })) as {
    queue: ClaimQueueState | null;
  };
  queueList.innerHTML = '';

  if (!res?.queue || res.queue.trips.length === 0) {
    queueStatus.textContent = 'No claims queued yet. Scan a statement on fareclaim.app or this portal.';
    return;
  }

  const remaining = res.queue.trips.filter((t) => !t.submitted).length;
  queueStatus.textContent = `${remaining} of ${res.queue.trips.length} claims left to fill.`;

  for (const trip of res.queue.trips) {
    const li = document.createElement('li');
    li.className = `sp-item ${trip.submitted ? 'is-done' : ''}`;

    const head = document.createElement('div');
    head.className = 'sp-item-head';
    const dateSpan = document.createElement('span');
    const parsedDate = new Date(trip.date);
    dateSpan.textContent = Number.isNaN(parsedDate.getTime())
      ? trip.date
      : parsedDate.toLocaleDateString('en-AU');
    const refundSpan = document.createElement('span');
    const refundVal = Number.isFinite(Number(trip.potentialRefund))
      ? Number(trip.potentialRefund)
      : 0;
    refundSpan.textContent = `+$${refundVal.toFixed(2)}`;
    head.append(dateSpan, refundSpan);

    const meta = document.createElement('div');
    meta.className = 'sp-item-meta';
    meta.textContent = `${trip.from} → ${trip.to || 'Unknown'}`;

    const btns = document.createElement('div');
    btns.className = 'sp-item-btns';

    const fillBtn = document.createElement('button');
    fillBtn.type = 'button';
    fillBtn.className = 'btn btn-primary';
    fillBtn.textContent = 'Fill this trip';
    fillBtn.addEventListener('click', async () => {
      const tab = await getActiveTab();
      if (!tab?.id) return;
      try {
        const fillRes = (await chrome.tabs.sendMessage(tab.id, {
          type: 'FILL_PORTAL_FORM',
          trip,
        })) as PortalFillResponse | undefined;
        queueStatus.textContent = fillRes?.note ?? 'Open the official refund form tab, then click Fill this trip.';
      } catch {
        queueStatus.textContent = 'Open the official refund form tab, then click Fill this trip.';
      }
    });

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn-secondary';
    doneBtn.textContent = trip.submitted ? 'Submitted' : 'Mark submitted';
    doneBtn.disabled = Boolean(trip.submitted);
    doneBtn.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ type: 'MARK_TRIP_SUBMITTED', tripId: trip.id });
      await loadQueue();
    });

    btns.append(fillBtn, doneBtn);
    li.append(head, meta, btns);
    queueList.appendChild(li);
  }
}

async function initSidePanel() {
  await updatePortalHeader();
  const res = (await chrome.runtime.sendMessage({ type: 'GET_CLAIM_QUEUE' })) as {
    queue: ClaimQueueState | null;
  };
  const hasPending = Boolean(res?.queue?.trips.some((t) => !t.submitted));
  if (hasPending) {
    switchTab('queue');
  }
  await loadQueue();
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'session' && changes.fareclaim_claim_queue) {
    const next = changes.fareclaim_claim_queue.newValue as ClaimQueueState | undefined;
    if (next && next.trips.some((t) => !t.submitted)) {
      switchTab('queue');
    }
    void loadQueue();
  }
});

chrome.tabs.onActivated.addListener(() => {
  void updatePortalHeader();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    void updatePortalHeader();
  }
});

void initSidePanel();
