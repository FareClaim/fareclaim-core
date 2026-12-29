import { describe, expect, it } from 'vitest';
import type { QueuedClaimTrip } from '../src/messages.js';
import { fillPortalFormInDocument } from '../src/portal-autofill.js';

const sampleTrip: QueuedClaimTrip = {
  id: 't1',
  date: '2026-12-20T08:15:00.000Z',
  touchOnTime: '08:15 AM',
  from: 'Ann Street - Stop 11 (KGS)',
  to: 'Central Station',
  fare: 2.5,
  potentialRefund: 2.0,
  message: 'Hi, please refund the $2.50 default fare on my go card.',
};

describe('fillPortalFormInDocument', () => {
  it('fills official Translink Go Card enquiry form fields without submitting', () => {
    document.body.innerHTML = `
      <form>
        <input id="incident-date" />
        <input id="journey-timepicker" />
        <input id="mode-bus" type="radio" />
        <input id="station-from" />
        <input id="station-to" />
        <textarea id="enquiry-comments"></textarea>
        <button id="submit-btn" type="submit">Submit</button>
      </form>
    `;

    const res = fillPortalFormInDocument(document, sampleTrip);
    expect(res.ok).toBe(true);
    expect(res.filledCount).toBe(6);
    expect((document.getElementById('incident-date') as HTMLInputElement).value).toBe('20/12/2026');
    expect((document.getElementById('mode-bus') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('station-from') as HTMLInputElement).value).toBe('Ann Street - Stop 11 (KGS)');
    expect((document.getElementById('enquiry-comments') as HTMLTextAreaElement).value).toContain('$2.50');
  });

  it('preserves AU DD/MM/YYYY date strings without swapping month and day', () => {
    document.body.innerHTML = `<form><input id="incident-date" /></form>`;

    const res = fillPortalFormInDocument(document, {
      ...sampleTrip,
      date: '04/03/2026',
    });
    expect(res.ok).toBe(true);
    expect((document.getElementById('incident-date') as HTMLInputElement).value).toBe('04/03/2026');
  });

  it('falls back to filling generic / Opal refund textarea when Translink IDs are absent', () => {
    document.body.innerHTML = `<form><textarea name="enquiry_comments"></textarea></form>`;

    const res = fillPortalFormInDocument(document, sampleTrip);
    expect(res.ok).toBe(true);
    expect(res.filledCount).toBe(1);
    expect(document.querySelector('textarea')?.value).toContain('$2.50');
  });
});
