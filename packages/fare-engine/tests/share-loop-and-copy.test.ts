import { describe, expect, it } from 'vitest';
import { buildBulkInstructions, buildTripMessage } from '../src/helpers/refund-copy.js';
import { amountBucket, referShareText, shareLink, shareMode } from '../src/helpers/share-loop.js';
import { Trip } from '../src/models/trip.js';

describe('share-loop & refund-copy', () => {
  it('uses found vs refer mode and omits legacy $5M Hunt wording', () => {
    expect(shareMode(4.5)).toBe('refer');
    expect(shareMode(5.0)).toBe('found');
    expect(amountBucket(27.5)).toBe('25');
    expect(shareLink(27.5)).toBe('https://fareclaim.app/?ref=share&utm_source=share&utm_campaign=found-25');

    const text = referShareText('nsw');
    expect(text).toContain('Opal');
    expect(text).not.toContain('$5M');
    expect(text).not.toContain('5,000,000');
  });

  it('builds clear refund messages for both smartcard and contactless trips', () => {
    const trip: Trip = {
      provider: 'qld',
      paymentMedium: 'contactless',
      date: new Date(2026, 11, 20),
      touchOnTime: '08:15 AM',
      from: 'Central Station',
      touchOffTime: null,
      to: 'Unknown',
      fare: 2.5,
      credit: null,
      balance: 0,
      transactionType: 'FAILED_TOUCH_OFF',
      isAnomaly: true,
      anomalyType: 'FAILED_TOUCH_OFF',
      anomalyReason: 'Failed to touch off',
      potentialRefund: 2.0,
      rawData: '{}',
    };

    const msg = buildTripMessage(trip);
    expect(msg).toContain('contactless card or phone');
    expect(msg).toContain('Central Station');
    expect(msg).toContain('$2.50');

    const bulk = buildBulkInstructions([trip], 2.0);
    expect(bulk).toContain('Translink');
    expect(bulk).toContain('$2.00');
  });
});
