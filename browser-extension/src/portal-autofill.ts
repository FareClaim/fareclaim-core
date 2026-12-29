import type { PortalFillResponse, QueuedClaimTrip } from './messages.js';

function setFieldValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): boolean {
  if (!value) return false;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.style.outline = '2px solid #12355b';
  el.style.backgroundColor = '#edf2f7';
  return true;
}

function inferModeId(from: string): string {
  const lower = from.toLowerCase();
  if (lower.includes('bus') || lower.includes('stop')) return 'mode-bus';
  if (lower.includes('ferry') || lower.includes('terminal')) return 'mode-ferry';
  if (lower.includes('tram') || lower.includes('g:link')) return 'mode-tram';
  return 'mode-train';
}

function formatAuDate(isoOrDate: string): string {
  const trimmed = isoOrDate.trim();
  // Explicitly preserve DD/MM/YYYY so JS Date doesn't misparse as US MM/DD/YYYY
  const auMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (auMatch) {
    const [, d, m, y] = auMatch;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Fills official transit refund forms in the active tab.
 * Never clicks Submit — leaves review and submission strictly to the commuter.
 */
export function fillPortalFormInDocument(doc: Document, trip: QueuedClaimTrip): PortalFillResponse {
  let filledCount = 0;

  // 1. Translink Go Card official enquiry form selectors
  const dateEl = doc.getElementById('incident-date') as HTMLInputElement | null;
  const timeEl = doc.getElementById('journey-timepicker') as HTMLInputElement | null;
  const fromEl = doc.getElementById('station-from') as HTMLInputElement | null;
  const toEl = doc.getElementById('station-to') as HTMLInputElement | null;
  const commentsEl = doc.getElementById('enquiry-comments') as HTMLTextAreaElement | null;
  const modeEl = doc.getElementById(inferModeId(trip.from)) as HTMLInputElement | null;

  if (dateEl && setFieldValue(dateEl, formatAuDate(trip.date))) filledCount++;
  if (timeEl && trip.touchOnTime && setFieldValue(timeEl, trip.touchOnTime)) filledCount++;
  if (modeEl) {
    modeEl.checked = true;
    modeEl.dispatchEvent(new Event('change', { bubbles: true }));
    filledCount++;
  }
  if (fromEl && setFieldValue(fromEl, trip.from)) filledCount++;
  if (toEl && trip.to && trip.to !== 'Unknown' && setFieldValue(toEl, trip.to)) filledCount++;
  if (commentsEl && setFieldValue(commentsEl, trip.message)) filledCount++;

  // 2. Fallback for NSW Opal / Transport Connect / other official feedback textareas
  if (filledCount === 0) {
    const genericTextarea = doc.querySelector<HTMLTextAreaElement>(
      'textarea[name*="comment" i], textarea[name*="message" i], textarea[name*="detail" i], textarea[name*="reason" i], textarea',
    );
    if (genericTextarea && setFieldValue(genericTextarea, trip.message)) {
      filledCount++;
    }
  }

  return {
    ok: filledCount > 0,
    filledCount,
    note:
      filledCount > 0
        ? `Filled ${filledCount} field(s). Review your details and click Submit on the portal.`
        : 'No matching refund form fields found on this page. Navigate to the refund form or copy the message.',
  };
}
