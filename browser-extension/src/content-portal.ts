import { redactSnapshot } from '@fareclaim/fare-engine';
import type { ExtensionMessage, PortalScanResponse } from './messages.js';
import { fillPortalFormInDocument } from './portal-autofill.js';
import { extractPortalTripsFromDocument } from './portal-extractors.js';

/**
 * Runs ONLY on official Australian transit portals listed in manifest.json.
 * Handles 1-click DOM trip scanning, 1-click form autofill, and zero-PII snapshot export.
 */
chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse: (res: unknown) => void) => {
    if (message.type === 'SCAN_PORTAL_DOM') {
      const rows = extractPortalTripsFromDocument(document);
      const response: PortalScanResponse = {
        ok: true,
        hostname: window.location.hostname,
        rows,
      };
      sendResponse(response);
      return false;
    }

    if (message.type === 'FILL_PORTAL_FORM') {
      const result = fillPortalFormInDocument(document, message.trip);
      sendResponse(result);
      return false;
    }

    if (message.type === 'EXPORT_REDACTED_DOM') {
      const rows = extractPortalTripsFromDocument(document);
      const snapshot = redactSnapshot({
        hostname: window.location.hostname,
        pathname: window.location.pathname,
        rowCount: rows.length,
        sampleRows: rows.slice(0, 15),
      });
      sendResponse({ ok: true, snapshot });
      return false;
    }

    return false;
  },
);
