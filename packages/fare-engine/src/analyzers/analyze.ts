import { AnomalySummary, AnomalyType, PaymentMedium, ScanResult, TransportProvider, Trip } from '../models/trip.js';
import { round2 } from '../parsers/time-utils.js';
import { evaluateClaimWindow } from './claim-window.js';
import { analyzeNswTrip } from './nsw-analyzer.js';
import { analyzeQldTrip } from './qld-analyzer.js';
import { analyzeWaTrip } from './wa-analyzer.js';

export interface AnalyzeOptions {
  /** Reference date used to evaluate claim windows (defaults to `new Date()`). */
  referenceDate?: Date;
  /** Skip claim-window expiry tagging (useful for historical fixture checks). */
  skipClaimWindow?: boolean;
}

/**
 * Pure analyzer: returns a cloned array of Trips with anomaly, refund, diagram,
 * and claim-window fields populated. Does not mutate the caller's input array.
 */
function analyzeVicTrip(trip: Trip): void {
  if (trip.transactionType === 'FAILED_TOUCH_OFF' || trip.transactionType === 'FAILED_TOUCH_ON') {
    trip.isAnomaly = true;
    trip.anomalyType = trip.transactionType;
    trip.diagramType = 'missed_tap_off';
    trip.potentialRefund = 0;
    trip.claimEligibility = 'review';
    trip.anomalyReason =
      trip.transactionType === 'FAILED_TOUCH_OFF'
        ? 'Incomplete myki touch-off detected. Check whether a default fare was charged.'
        : 'Incomplete myki touch-on detected. Review this trip against your usual myki fare.';
    trip.reviewCallout =
      'VIC myki default fares vary by zone and mode. Review this trip and lodge a reimbursement request with Transport Victoria if overcharged.';
  }
}

export function analyzeTrips(trips: readonly Trip[], options: AnalyzeOptions = {}): Trip[] {
  const analyzed: Trip[] = trips.map((t) => ({
    ...t,
    date: t.date instanceof Date ? new Date(t.date.getTime()) : new Date(t.date),
  }));

  for (let i = 0; i < analyzed.length; i++) {
    const trip = analyzed[i];
    if (trip.provider === 'qld') {
      analyzeQldTrip(trip, analyzed, i);
    } else if (trip.provider === 'nsw') {
      analyzeNswTrip(trip, analyzed, i);
    } else if (trip.provider === 'wa') {
      analyzeWaTrip(trip, analyzed, i);
    } else if (trip.provider === 'vic') {
      analyzeVicTrip(trip);
    }

    if (trip.isAnomaly && !options.skipClaimWindow) {
      evaluateClaimWindow(trip, options.referenceDate);
    }
  }

  return analyzed;
}

export function getSummary(trips: readonly Trip[]): AnomalySummary {
  const anomalies = trips.filter((t) => t.isAnomaly);
  const anomaliesByType: Record<AnomalyType, number> = {
    FAILED_TOUCH_OFF: 0,
    FAILED_TOUCH_ON: 0,
    DUPLICATE_CHARGE: 0,
    EXCESSIVE_FARE: 0,
    CANCELLED_TRIP_CHARGED: 0,
    TRANSFER_NOT_APPLIED: 0,
    DEFAULT_FARE: 0,
    NONE: 0,
  };

  let eligibleCount = 0;
  let expiredCount = 0;
  let reviewCount = 0;
  let totalPotentialRefund = 0;
  let eligiblePotentialRefund = 0;
  let expiredPotentialRefund = 0;

  for (const trip of anomalies) {
    anomaliesByType[trip.anomalyType]++;
    totalPotentialRefund += trip.potentialRefund;

    if (trip.claimEligibility === 'expired') {
      expiredCount++;
      expiredPotentialRefund += trip.potentialRefund;
    } else if (trip.claimEligibility === 'review') {
      reviewCount++;
    } else {
      eligibleCount++;
      eligiblePotentialRefund += trip.potentialRefund;
    }
  }

  return {
    totalTrips: trips.length,
    anomalyCount: anomalies.length,
    eligibleCount,
    expiredCount,
    reviewCount,
    totalPotentialRefund: round2(totalPotentialRefund),
    eligiblePotentialRefund: round2(eligiblePotentialRefund),
    expiredPotentialRefund: round2(expiredPotentialRefund),
    anomaliesByType,
  };
}

export function getRefundableTrips(trips: readonly Trip[]): Trip[] {
  return trips.filter(
    (t) => t.isAnomaly && t.potentialRefund > 0 && t.claimEligibility !== 'expired',
  );
}

export function buildScanResult(
  trips: readonly Trip[],
  provider: TransportProvider,
  paymentMedium: PaymentMedium = 'smartcard',
  options: AnalyzeOptions = {},
  parseWarnings: string[] = [],
): ScanResult {
  const analyzed = analyzeTrips(trips, options);
  const summary = getSummary(analyzed);
  const eligibleTrips = analyzed.filter(
    (t) => t.isAnomaly && t.claimEligibility === 'eligible',
  );
  const expiredTrips = analyzed.filter(
    (t) => t.isAnomaly && t.claimEligibility === 'expired',
  );
  const reviewTrips = analyzed.filter(
    (t) => t.isAnomaly && t.claimEligibility === 'review',
  );

  return {
    provider,
    paymentMedium,
    trips: analyzed,
    summary,
    eligibleTrips,
    expiredTrips,
    reviewTrips,
    parseWarnings,
  };
}
