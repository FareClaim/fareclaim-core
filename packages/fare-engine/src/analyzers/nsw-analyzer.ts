import { Trip } from '../models/trip.js';
import {
  getEffectiveTimestamp,
  isSameCalendarDay,
  minutesBetweenTimestamps,
  round2,
} from '../parsers/time-utils.js';
import { estimateExpectedFare } from './fare-estimator.js';

const NSW_DUPLICATE_WINDOW_MINUTES = 30;
const NSW_TRANSFER_WINDOW_MINUTES = 60;
const NSW_ADULT_TRANSFER_DISCOUNT = 2.0;

/**
 * Analyzes a single NSW (Opal card or Transport Connect contactless) trip.
 *
 * Rules:
 * - Failed tap-off: uses self-learned expected fare from the commuter's own normal trips
 *   when available; otherwise falls back to full trip fare marked as an estimate.
 * - Duplicate charge: same day, same origin/destination, within 30 mins, same fare > 0.
 * - Missed transfer:
 *   - If transport modes are explicitly known and differ (e.g. bus ↔ train) within 60 mins
 *     with no discount applied, flags TRANSFER_NOT_APPLIED ($2.00).
 *   - Otherwise (e.g. Opal PDF without explicit mode labels), flags as high-visibility
 *     `claimEligibility: 'review'` with `potentialRefund: 0` and an unmistakable callout
 *     so the commuter checks whether they changed modes for the $2.00 NSW transfer discount.
 */
export function analyzeNswTrip(trip: Trip, allTrips: readonly Trip[], index: number): void {
  if (trip.transactionType === 'TOP_UP' || trip.transactionType === 'AUTO_TOP_UP') {
    return;
  }

  if (trip.transactionType === 'FAILED_TOUCH_OFF' || trip.defaultFareCharged) {
    const expected = estimateExpectedFare(trip, allTrips, 'nsw');
    const hasExpected = expected.basis !== null && expected.fare > 0 && expected.fare < trip.fare;
    const refund = hasExpected ? Math.max(0, round2(trip.fare - expected.fare)) : round2(trip.fare);

    trip.isAnomaly = true;
    trip.anomalyType =
      trip.transactionType === 'FAILED_TOUCH_OFF' ? 'FAILED_TOUCH_OFF' : 'DEFAULT_FARE';
    trip.diagramType = 'missed_tap_off';
    trip.potentialRefund = refund;
    trip.expectedFare = hasExpected ? expected.fare : undefined;
    trip.isRefundEstimate = !hasExpected;
    trip.anomalyReason = hasExpected
      ? `Tap off not detected — you were charged a default fare of $${trip.fare.toFixed(2)}. Your usual fare for ${expected.basis} is $${expected.fare.toFixed(2)}.`
      : `Tap off not detected in the Opal statement (charged $${trip.fare.toFixed(2)}). You may have been charged the maximum default fare.`;
    return;
  }

  if (isNswDuplicateCharge(trip, allTrips, index)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'DUPLICATE_CHARGE';
    trip.diagramType = 'duplicate_charge';
    trip.expectedFare = 0;
    trip.potentialRefund = round2(trip.fare);
    trip.anomalyReason = `Duplicate charge detected — charged $${trip.fare.toFixed(2)} twice for the same journey within 30 minutes.`;
    return;
  }

  const transferCheck = checkNswTransfer(trip, allTrips, index);
  if (transferCheck) {
    trip.isAnomaly = true;
    trip.anomalyType = 'TRANSFER_NOT_APPLIED';
    trip.diagramType = 'missed_transfer';

    if (transferCheck.confirmedMultiMode) {
      trip.potentialRefund = Math.min(NSW_ADULT_TRANSFER_DISCOUNT, round2(trip.fare));
      trip.anomalyReason = `Transfer between ${transferCheck.prevMode} and ${transferCheck.currMode} within ${transferCheck.gapMinutes} minutes may be missing the $2.00 Opal transfer discount.`;
    } else {
      trip.potentialRefund = 0;
      trip.claimEligibility = 'review';
      trip.anomalyReason = `Second paid tap within ${transferCheck.gapMinutes} minutes ($${trip.fare.toFixed(2)}) — check if you switched modes for NSW's $2.00 transfer discount.`;
      trip.reviewCallout = `ACTION NEEDED — Check this transfer (${transferCheck.gapMinutes} mins after previous leg): if you switched modes (e.g. bus ↔ train/ferry/light rail), Transport for NSW owes you a $2.00 transfer discount.`;
    }
  }
}

function isNswDuplicateCharge(trip: Trip, allTrips: readonly Trip[], index: number): boolean {
  if (trip.fare <= 0) return false;
  const tripTs = getEffectiveTimestamp(trip, 'touchOn');

  for (let i = 0; i < index; i++) {
    const other = allTrips[i];
    if (
      other.provider !== 'nsw' ||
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
    if (minutesBetweenTimestamps(otherTs, tripTs) <= NSW_DUPLICATE_WINDOW_MINUTES) {
      return true;
    }
  }

  return false;
}

interface NswTransferCheckResult {
  confirmedMultiMode: boolean;
  gapMinutes: number;
  prevMode?: string;
  currMode?: string;
}

function checkNswTransfer(
  trip: Trip,
  allTrips: readonly Trip[],
  index: number,
): NswTransferCheckResult | null {
  if (trip.transactionType !== 'TOUCH_ON' || trip.fare < NSW_ADULT_TRANSFER_DISCOUNT) {
    return null;
  }

  const tripTs = getEffectiveTimestamp(trip, 'touchOn');

  for (let i = index - 1; i >= 0; i--) {
    const prev = allTrips[i];
    if (
      prev.provider !== 'nsw' ||
      prev.transactionType === 'TOP_UP' ||
      prev.transactionType === 'AUTO_TOP_UP'
    ) {
      continue;
    }
    if (!isSameCalendarDay(prev.date, trip.date)) break;
    if (prev.fare <= 0) continue;
    // Do not flag a transfer-review immediately after an incomplete tap-off (already flagged)
    if (prev.transactionType === 'FAILED_TOUCH_OFF') return null;

    // Compare against prior touchOffTime when available, otherwise prior touchOnTime
    const prevTs = prev.touchOffTime
      ? getEffectiveTimestamp(prev, 'touchOff')
      : getEffectiveTimestamp(prev, 'touchOn');
    const gapMinutes = Math.round((tripTs - prevTs) / 60_000);

    if (gapMinutes <= 0 || gapMinutes > NSW_TRANSFER_WINDOW_MINUTES) {
      break;
    }

    // Same origin/destination is a duplicate, not a transfer
    if (prev.from === trip.from && prev.to === trip.to) {
      return null;
    }

    const prevMode = prev.mode?.trim().toLowerCase();
    const currMode = trip.mode?.trim().toLowerCase();

    if (prevMode && currMode) {
      if (prevMode === currMode) {
        // Same-mode transfers combine distance in NSW; no $2.00 transfer discount applies
        return null;
      }
      return {
        confirmedMultiMode: true,
        gapMinutes,
        prevMode,
        currMode,
      };
    }

    // Mode unknown (e.g. standard Opal PDF) -> flag as prominent Review with $0 estimate
    return {
      confirmedMultiMode: false,
      gapMinutes,
    };
  }

  return null;
}
