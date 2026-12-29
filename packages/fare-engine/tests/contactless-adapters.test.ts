import { describe, expect, it } from 'vitest';
import { nswContactlessAdapter } from '../src/adapters/nsw-contactless.js';
import { qldContactlessAdapter } from '../src/adapters/qld-contactless.js';
import { buildScanResult } from '../src/analyzers/analyze.js';

describe('Contactless Portal Adapters', () => {
  it('normalizes QLD contactless portal trips and flags missed tap-off at $2.00 net refund', () => {
    const rawRows = [
      {
        date: '2026-12-20',
        touchOnTime: '08:15',
        touchOffTime: '08:42',
        from: 'South Brisbane Station',
        to: 'Central Station',
        fare: '$0.50',
        status: 'Completed',
      },
      {
        date: '2026-12-21',
        touchOnTime: '17:45',
        from: 'Central Station',
        to: '',
        fare: 2.5,
        status: 'Incomplete / Default Fare',
      },
    ];

    expect(qldContactlessAdapter.canParse(rawRows)).toBe(true);
    const trips = qldContactlessAdapter.parse(rawRows);
    const result = buildScanResult(trips, 'qld', 'contactless', {
      referenceDate: new Date(2026, 11, 29),
    });

    expect(result.paymentMedium).toBe('contactless');
    expect(result.eligibleTrips).toHaveLength(1);
    expect(result.eligibleTrips[0].potentialRefund).toBe(2.0);
    expect(result.eligibleTrips[0].claimWindowDays).toBe(90);
  });

  it('normalizes NSW contactless portal trips with 80-day claim window', () => {
    const rawRows = [
      {
        date: '2026-12-22',
        touchOnTime: '09:05',
        from: 'Wynyard',
        to: 'Unknown',
        fare: '-$9.65',
        status: 'Tap off not detected',
      },
    ];

    expect(nswContactlessAdapter.canParse(rawRows)).toBe(true);
    const trips = nswContactlessAdapter.parse(rawRows);
    const result = buildScanResult(trips, 'nsw', 'contactless', {
      referenceDate: new Date(2026, 11, 29),
    });

    expect(result.eligibleTrips).toHaveLength(1);
    expect(result.eligibleTrips[0].claimWindowDays).toBe(80);
    expect(result.eligibleTrips[0].potentialRefund).toBe(9.65);
  });
});
