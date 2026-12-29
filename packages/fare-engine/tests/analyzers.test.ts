import { describe, expect, it } from 'vitest';
import { analyzeTrips, buildScanResult, getRefundableTrips, getSummary } from '../src/analyzers/analyze.js';
import { Trip } from '../src/models/trip.js';

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    provider: 'qld',
    paymentMedium: 'smartcard',
    date: new Date(2026, 11, 15, 10, 0),
    touchOnTime: '10:00 AM',
    from: 'Station A',
    touchOffTime: '10:30 AM',
    to: 'Station B',
    fare: 0.5,
    credit: null,
    balance: 20,
    transactionType: 'TOUCH_ON',
    isAnomaly: false,
    anomalyType: 'NONE',
    anomalyReason: '',
    potentialRefund: 0,
    rawData: '{}',
    ...overrides,
  };
}

const REF_DATE = new Date(2026, 11, 29); // Dec 29, 2026

describe('QLD Analyzer', () => {
  it('fixes legacy bug #1: $2.50 default fare yields $2.00 net refund (minus $0.50 base fare)', () => {
    const analyzed = analyzeTrips(
      [makeTrip({ fare: 2.5, transactionType: 'TOUCH_ON' })],
      { referenceDate: REF_DATE },
    );
    expect(analyzed[0].isAnomaly).toBe(true);
    expect(analyzed[0].anomalyType).toBe('DEFAULT_FARE');
    expect(analyzed[0].potentialRefund).toBe(2.0);
    expect(analyzed[0].diagramType).toBe('missed_tap_off');
  });

  it('fixes legacy bug #2: $5.00 failed touch-off yields $4.50 net refund', () => {
    const analyzed = analyzeTrips(
      [makeTrip({ fare: 5.0, transactionType: 'FAILED_TOUCH_OFF', to: 'Failed to touch Off' })],
      { referenceDate: REF_DATE },
    );
    expect(analyzed[0].potentialRefund).toBe(4.5);
  });

  it('fixes legacy bug #3: midnight date + distinct touchOnTime does NOT false-positive as duplicate', () => {
    const midnight = new Date(2026, 11, 15, 0, 0, 0);
    const trips = [
      makeTrip({ date: midnight, touchOnTime: '09:06 AM', touchOffTime: '09:20 AM', fare: 0.5 }),
      makeTrip({ date: midnight, touchOnTime: '18:14 PM', touchOffTime: '18:30 PM', fare: 0.5 }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[0].isAnomaly).toBe(false);
    expect(analyzed[1].isAnomaly).toBe(false);
  });

  it('detects true duplicate within 30 minutes even when date is midnight', () => {
    const midnight = new Date(2026, 11, 15, 0, 0, 0);
    const trips = [
      makeTrip({ date: midnight, touchOnTime: '09:00 AM', fare: 0.5 }),
      makeTrip({ date: midnight, touchOnTime: '09:05 AM', fare: 0.5 }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[0].isAnomaly).toBe(false);
    expect(analyzed[1].isAnomaly).toBe(true);
    expect(analyzed[1].anomalyType).toBe('DUPLICATE_CHARGE');
    expect(analyzed[1].diagramType).toBe('duplicate_charge');
    expect(analyzed[1].potentialRefund).toBe(0.5);
  });

  it('detects missed 60-minute transfer charged $0.50 on second non-airport leg', () => {
    const trips = [
      makeTrip({
        date: new Date(2026, 11, 15, 8, 0),
        touchOnTime: '08:00 AM',
        touchOffTime: '08:25 AM',
        from: 'Stop A',
        to: 'Cultural Centre',
        fare: 0.5,
      }),
      makeTrip({
        date: new Date(2026, 11, 15, 8, 40),
        touchOnTime: '08:40 AM',
        touchOffTime: '09:05 AM',
        from: 'Cultural Centre',
        to: 'UQ Lakes',
        fare: 0.5,
      }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[0].isAnomaly).toBe(false);
    expect(analyzed[1].isAnomaly).toBe(true);
    expect(analyzed[1].anomalyType).toBe('TRANSFER_NOT_APPLIED');
    expect(analyzed[1].diagramType).toBe('missed_transfer');
    expect(analyzed[1].potentialRefund).toBe(0.5);
  });

  it('does NOT flag a 5th QLD leg after 3 consecutive free transfers (Translink 3-transfer cap)', () => {
    const trips = [
      makeTrip({ date: new Date(2026, 7, 1, 10, 14), touchOnTime: '10:14 AM', touchOffTime: '10:29 AM', from: 'Stop 1', to: 'Stop 2', fare: 0.5, transactionType: 'TOUCH_ON' }),
      makeTrip({ date: new Date(2026, 7, 1, 11, 21), touchOnTime: '11:21 AM', touchOffTime: '11:32 AM', from: 'Stop 2 (Touch on Transfer)', to: 'Stop 3', fare: 0, transactionType: 'TOUCH_ON_TRANSFER' }),
      makeTrip({ date: new Date(2026, 7, 1, 11, 44), touchOnTime: '11:44 AM', touchOffTime: '12:06 PM', from: 'Stop 3 (Touch on Transfer)', to: 'Stop 4', fare: 0, transactionType: 'TOUCH_ON_TRANSFER' }),
      makeTrip({ date: new Date(2026, 7, 1, 12, 30), touchOnTime: '12:30 PM', touchOffTime: '12:42 PM', from: 'Stop 4 (Touch on Transfer)', to: 'Stop 5', fare: 0, transactionType: 'TOUCH_ON_TRANSFER' }),
      makeTrip({ date: new Date(2026, 7, 1, 12, 45), touchOnTime: '12:45 PM', touchOffTime: '13:08 PM', from: 'Stop 5', to: 'Stop 6', fare: 0.5, transactionType: 'TOUCH_ON' }),
    ];

    const analyzed = analyzeTrips(trips, { skipClaimWindow: true });
    expect(analyzed[4].isAnomaly).toBe(false);
  });

  it('does NOT flag Airtrain/Airport trips as excessive or missed transfers', () => {
    const trips = [
      makeTrip({ from: 'Central Station', to: 'Brisbane Airport', fare: 18.0 }),
    ];
    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[0].isAnomaly).toBe(false);
  });
});

describe('NSW Analyzer & Claim Windows', () => {
  it('learns usual NSW fare on same origin when estimating failed tap-off refund', () => {
    const trips = [
      makeTrip({
        provider: 'nsw',
        date: new Date(2026, 11, 10, 8, 30),
        touchOnTime: '08:30',
        from: 'St Leonards',
        to: 'Town Hall',
        fare: 3.79,
      }),
      makeTrip({
        provider: 'nsw',
        date: new Date(2026, 11, 15, 8, 32),
        touchOnTime: '08:32',
        from: 'St Leonards',
        to: 'Unknown',
        fare: 9.65,
        transactionType: 'FAILED_TOUCH_OFF',
      }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[1].isAnomaly).toBe(true);
    expect(analyzed[1].expectedFare).toBe(3.79);
    expect(analyzed[1].potentialRefund).toBe(5.86);
    expect(analyzed[1].isRefundEstimate).toBe(false);
  });

  it('marks NSW transfer within 60 minutes (unknown mode) as obvious Review with $0 estimate', () => {
    const trips = [
      makeTrip({
        provider: 'nsw',
        date: new Date(2026, 11, 15, 8, 0),
        touchOnTime: '08:00',
        touchOffTime: null,
        from: 'Parramatta Station',
        to: 'Central Station',
        fare: 4.5,
      }),
      makeTrip({
        provider: 'nsw',
        date: new Date(2026, 11, 15, 8, 42),
        touchOnTime: '08:42',
        touchOffTime: null,
        from: 'Central Stand B',
        to: 'Randwick',
        fare: 3.2,
      }),
    ];

    const result = buildScanResult(trips, 'nsw', 'smartcard', { referenceDate: REF_DATE });
    expect(result.reviewTrips).toHaveLength(1);
    expect(result.reviewTrips[0].anomalyType).toBe('TRANSFER_NOT_APPLIED');
    expect(result.reviewTrips[0].diagramType).toBe('missed_transfer');
    expect(result.reviewTrips[0].potentialRefund).toBe(0);
    expect(result.reviewTrips[0].claimEligibility).toBe('review');
    expect(result.reviewTrips[0].reviewCallout).toContain('ACTION NEEDED');
    expect(result.reviewTrips[0].reviewCallout).toContain('$2.00');
  });

  it('flags confirmed NSW multi-mode transfer with $2.00 refund when mode is known', () => {
    const trips = [
      makeTrip({
        provider: 'nsw',
        paymentMedium: 'contactless',
        date: new Date(2026, 11, 15, 8, 0),
        touchOnTime: '08:00',
        touchOffTime: '08:25',
        from: 'Chatswood',
        to: 'Wynyard',
        mode: 'train',
        fare: 4.2,
      }),
      makeTrip({
        provider: 'nsw',
        paymentMedium: 'contactless',
        date: new Date(2026, 11, 15, 8, 35),
        touchOnTime: '08:35',
        touchOffTime: '08:50',
        from: 'Wynyard Stand M',
        to: 'Neutral Bay',
        mode: 'bus',
        fare: 3.2,
      }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[1].anomalyType).toBe('TRANSFER_NOT_APPLIED');
    expect(analyzed[1].potentialRefund).toBe(2.0);
    expect(analyzed[1].claimEligibility).toBe('eligible');
  });

  it('splits 85-day-old NSW trip: eligible on Opal (90d) vs expired on Contactless (80d)', () => {
    const eightyFiveDaysAgo = new Date(REF_DATE.getTime() - 85 * 86_400_000);
    const opalTrip = makeTrip({
      provider: 'nsw',
      paymentMedium: 'smartcard',
      date: eightyFiveDaysAgo,
      transactionType: 'FAILED_TOUCH_OFF',
      to: 'Unknown',
      fare: 9.65,
    });
    const contactlessTrip = makeTrip({
      provider: 'nsw',
      paymentMedium: 'contactless',
      date: eightyFiveDaysAgo,
      transactionType: 'FAILED_TOUCH_OFF',
      to: 'Unknown',
      fare: 9.65,
    });

    const analyzedOpal = analyzeTrips([opalTrip], { referenceDate: REF_DATE });
    const analyzedContactless = analyzeTrips([contactlessTrip], { referenceDate: REF_DATE });

    expect(analyzedOpal[0].claimEligibility).toBe('eligible');
    expect(analyzedContactless[0].claimEligibility).toBe('expired');
    expect(getRefundableTrips(analyzedContactless)).toHaveLength(0);
    expect(getSummary(analyzedContactless).expiredCount).toBe(1);
    expect(getSummary(analyzedContactless).expiredPotentialRefund).toBe(9.65);
  });
});

describe('WA SmartRider Analyzer', () => {
  it('estimates synthetic tag-on refund using usual route fare', () => {
    const trips = [
      makeTrip({ provider: 'wa', route: '386T', from: 'CHRLS a Hilda', to: 'Perth Busport', fare: 2.8 }),
      makeTrip({
        provider: 'wa',
        route: '386T',
        from: 'FRMNTL S11',
        to: 'Perth Busport',
        fare: 4.9,
        transactionType: 'FAILED_TOUCH_ON',
        defaultFareCharged: true,
      }),
    ];

    const analyzed = analyzeTrips(trips, { referenceDate: REF_DATE });
    expect(analyzed[1].isAnomaly).toBe(true);
    expect(analyzed[1].potentialRefund).toBe(2.1);
  });
});
