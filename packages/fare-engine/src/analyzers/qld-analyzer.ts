import { Trip } from '../models/trip.js';
import {
  getEffectiveTimestamp,
  isSameCalendarDay,
  minutesBetweenTimestamps,
  round2,
} from '../parsers/time-utils.js';

const QLD_BASE_FARE = 0.5;
const QLD_DEFAULT_FARE_AMOUNT = 2.5;
const QLD_HIGH_FARE_THRESHOLD = 10.0;
const QLD_DUPLICATE_WINDOW_MINUTES = 30;
const QLD_TRANSFER_WINDOW_MINUTES = 60;

/**
 * Analyzes a single QLD (SEQ go card / Translink contactless) trip in context.
 *
 * Rules:
 * - Failed touch-off / failed touch-on: refund = max(0, fare - $0.50 base fare).
 * - Default fare ($2.50 on a normal trip): refund = $2.00 ($2.50 - $0.50 base fare).
 * - Duplicate charge: same day, same from/to, within 30 mins using effective date + touchOnTime,
 *   fare > 0 and within $0.10.
 * - Missed transfer: explicit TOUCH_ON_TRANSFER charged > $1.00 OR a second non-airport leg
 *   starting within 60 minutes of the prior leg's touchOffTime that was charged $0.50.
 * - Cancelled trip still charged & excessive fare (>= $10 excluding Airport).
 */
export function analyzeQldTrip(trip: Trip, allTrips: readonly Trip[], index: number): void {
  if (trip.transactionType === 'TOP_UP' || trip.transactionType === 'AUTO_TOP_UP') {
    return;
  }

  if (isFailedTouchOff(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'FAILED_TOUCH_OFF';
    trip.diagramType = 'missed_tap_off';
    trip.expectedFare = QLD_BASE_FARE;
    trip.potentialRefund = calculateNetQldRefund(trip.fare);
    trip.anomalyReason =
      `Failed to touch off — you were charged a penalty fare of $${trip.fare.toFixed(2)} instead of the $0.50 flat fare.`;
    return;
  }

  if (isFailedTouchOn(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'FAILED_TOUCH_ON';
    trip.diagramType = 'missed_tap_off';
    trip.expectedFare = QLD_BASE_FARE;
    trip.potentialRefund =
      trip.fare >= QLD_DEFAULT_FARE_AMOUNT ? calculateNetQldRefund(trip.fare) : 0;
    trip.anomalyReason =
      `Failed to touch on — you were charged $${trip.fare.toFixed(2)} instead of the $0.50 flat fare.`;
    return;
  }

  if (isCancelledButCharged(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'CANCELLED_TRIP_CHARGED';
    trip.diagramType = 'other';
    trip.expectedFare = 0;
    trip.potentialRefund = round2(trip.fare);
    trip.anomalyReason = `Trip was cancelled but you were still charged $${trip.fare.toFixed(2)}.`;
    return;
  }

  if (isExplicitTransferOvercharged(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'TRANSFER_NOT_APPLIED';
    trip.diagramType = 'missed_transfer';
    trip.expectedFare = 0;
    trip.potentialRefund = round2(trip.fare);
    trip.anomalyReason = `Transfer discount was not applied — you were charged $${trip.fare.toFixed(2)} on a transfer leg.`;
    return;
  }

  if (isExcessiveFare(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'EXCESSIVE_FARE';
    trip.diagramType = 'other';
    trip.potentialRefund = 0;
    trip.claimEligibility = 'review';
    trip.anomalyReason = `Fare of $${trip.fare.toFixed(2)} is unusually high and needs manual review.`;
    trip.reviewCallout = `Check this $${trip.fare.toFixed(2)} fare — standard SEQ trips are $0.50 unless travelling on Airtrain.`;
    return;
  }

  if (isDefaultFare(trip)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'DEFAULT_FARE';
    trip.diagramType = 'missed_tap_off';
    trip.expectedFare = QLD_BASE_FARE;
    trip.potentialRefund = calculateNetQldRefund(trip.fare);
    trip.anomalyReason =
      `You were charged Translink's $2.50 default fare instead of the $0.50 flat fare.`;
    return;
  }

  if (isDuplicateCharge(trip, allTrips, index)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'DUPLICATE_CHARGE';
    trip.diagramType = 'duplicate_charge';
    trip.expectedFare = 0;
    trip.potentialRefund = round2(trip.fare);
    trip.anomalyReason = `Duplicate charge detected for the same journey within 30 minutes.`;
    return;
  }

  if (isMissedSixtyMinuteTransfer(trip, allTrips, index)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'TRANSFER_NOT_APPLIED';
    trip.diagramType = 'missed_transfer';
    trip.expectedFare = 0;
    trip.potentialRefund = round2(trip.fare);
    trip.anomalyReason =
      `Charged $${trip.fare.toFixed(2)} for a transfer within 60 minutes of your previous touch-off (SEQ transfers within 60 minutes should be $0.00).`;
  }
}

function calculateNetQldRefund(fare: number): number {
  return Math.max(0, round2(fare - QLD_BASE_FARE));
}

function isFailedTouchOff(trip: Trip): boolean {
  return (
    trip.transactionType === 'FAILED_TOUCH_OFF' ||
    trip.to.toLowerCase().includes('failed to touch off') ||
    trip.to === 'Unknown'
  );
}

function isFailedTouchOn(trip: Trip): boolean {
  return (
    trip.transactionType === 'FAILED_TOUCH_ON' ||
    trip.from.toLowerCase().includes('failed to touch on') ||
    trip.from === 'Unknown'
  );
}

function isCancelledButCharged(trip: Trip): boolean {
  return trip.transactionType === 'CANCEL' && trip.fare > 0;
}

function isExplicitTransferOvercharged(trip: Trip): boolean {
  return trip.transactionType === 'TOUCH_ON_TRANSFER' && trip.fare > 1.0;
}

function isAirportTrip(trip: Trip): boolean {
  const fromLower = trip.from.toLowerCase();
  const toLower = trip.to.toLowerCase();
  return fromLower.includes('airport') || toLower.includes('airport') || fromLower.includes('airtrain') || toLower.includes('airtrain');
}

function isExcessiveFare(trip: Trip): boolean {
  if (trip.fare >= QLD_HIGH_FARE_THRESHOLD) {
    return !isAirportTrip(trip);
  }
  return false;
}

function isDefaultFare(trip: Trip): boolean {
  if (trip.defaultFareCharged && trip.fare > QLD_BASE_FARE) {
    return true;
  }
  if (Math.abs(trip.fare - QLD_DEFAULT_FARE_AMOUNT) < 0.01) {
    if (
      trip.transactionType === 'FAILED_TOUCH_ON' ||
      trip.transactionType === 'FAILED_TOUCH_OFF' ||
      trip.transactionType === 'TOP_UP' ||
      trip.transactionType === 'AUTO_TOP_UP' ||
      trip.transactionType === 'CANCEL'
    ) {
      return false;
    }
    return Boolean(trip.from && trip.to);
  }
  return false;
}

function isDuplicateCharge(trip: Trip, allTrips: readonly Trip[], index: number): boolean {
  if (trip.fare <= 0) return false;
  const tripTs = getEffectiveTimestamp(trip, 'touchOn');

  for (let i = 0; i < index; i++) {
    const other = allTrips[i];
    if (
      other.provider !== 'qld' ||
      other.transactionType === 'TOP_UP' ||
      other.transactionType === 'AUTO_TOP_UP' ||
      other.fare <= 0
    ) {
      continue;
    }

    if (!isSameCalendarDay(other.date, trip.date)) continue;
    if (other.from !== trip.from || other.to !== trip.to) continue;
    if (Math.abs(other.fare - trip.fare) >= 0.1) continue;

    const otherTs = getEffectiveTimestamp(other, 'touchOn');
    if (minutesBetweenTimestamps(otherTs, tripTs) <= QLD_DUPLICATE_WINDOW_MINUTES) {
      return true;
    }
  }

  return false;
}

function isMissedSixtyMinuteTransfer(trip: Trip, allTrips: readonly Trip[], index: number): boolean {
  if (trip.transactionType !== 'TOUCH_ON') return false;
  if (Math.abs(trip.fare - QLD_BASE_FARE) >= 0.01) return false;
  if (isAirportTrip(trip)) return false;
  if (!trip.touchOnTime) return false;

  const currentOnTs = getEffectiveTimestamp(trip, 'touchOn');
  let priorTransferCount = 0;

  for (let i = index - 1; i >= 0; i--) {
    const prev = allTrips[i];
    if (
      prev.provider !== 'qld' ||
      prev.transactionType === 'TOP_UP' ||
      prev.transactionType === 'AUTO_TOP_UP' ||
      prev.transactionType === 'CANCEL'
    ) {
      continue;
    }
    if (!isSameCalendarDay(prev.date, trip.date)) break;
    if (!prev.touchOffTime || isAirportTrip(prev)) break;

    // Only treat as a transfer if the previous leg was a completed paid or transfer leg
    if (prev.transactionType !== 'TOUCH_ON' && prev.transactionType !== 'TOUCH_ON_TRANSFER') {
      continue;
    }

    const prevOffTs = getEffectiveTimestamp(prev, 'touchOff');
    const gapMinutes = (currentOnTs - prevOffTs) / 60_000;

    // Must start after previous touch-off (or same minute) and within 60 minutes,
    // and not be the exact same origin/destination (which duplicate check already handles).
    if (gapMinutes >= 0 && gapMinutes <= QLD_TRANSFER_WINDOW_MINUTES) {
      if (prev.from === trip.from && prev.to === trip.to) {
        return false;
      }

      // Count consecutive preceding transfer legs in this journey:
      // Translink allows at most 3 free transfers per journey (4 legs total).
      for (let j = i; j >= 0; j--) {
        const leg = allTrips[j];
        if (leg.transactionType === 'TOUCH_ON_TRANSFER' || leg.anomalyType === 'TRANSFER_NOT_APPLIED') {
          priorTransferCount++;
        } else if (leg.transactionType === 'TOUCH_ON') {
          break;
        }
      }

      return priorTransferCount < 3;
    }

    break;
  }

  return false;
}
