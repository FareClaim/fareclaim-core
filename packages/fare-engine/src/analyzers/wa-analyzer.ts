import { Trip } from '../models/trip.js';
import { round2 } from '../parsers/time-utils.js';
import { estimateExpectedFare } from './fare-estimator.js';

/**
 * WA Transperth SmartRider analyzer (Beta).
 * Uses self-learning expected fare from the commuter's own normal trips on the same
 * route/stop to estimate the overcharge on synthetic tag-ons and default fares.
 */
export function analyzeWaTrip(trip: Trip, allTrips: readonly Trip[], index: number): void {
  if (trip.transactionType === 'TOP_UP' || trip.transactionType === 'AUTO_TOP_UP') {
    return;
  }

  const failedTagOn = trip.transactionType === 'FAILED_TOUCH_ON';
  const failedTagOff = trip.transactionType === 'FAILED_TOUCH_OFF';

  if (trip.fare > 0 && (trip.defaultFareCharged || failedTagOn || failedTagOff)) {
    const expected = estimateExpectedFare(trip, allTrips, 'wa');
    const refund = Math.max(0, round2(trip.fare - expected.fare));
    const charged = `$${trip.fare.toFixed(2)}`;
    const basis = expected.basis
      ? ` Your usual fare for ${expected.basis} is $${expected.fare.toFixed(2)}.`
      : '';

    trip.isAnomaly = true;
    trip.diagramType = 'missed_tap_off';
    trip.expectedFare = expected.basis ? expected.fare : undefined;
    trip.potentialRefund = refund;

    if (failedTagOn) {
      trip.anomalyType = 'FAILED_TOUCH_ON';
      trip.anomalyReason =
        `SmartRider recorded no tag on for this trip (it added a synthetic tag on) and charged a default fare of ${charged}.${basis} ` +
        `Transperth can review this if the reader failed or you tagged on and it did not register.`;
    } else if (failedTagOff) {
      trip.anomalyType = 'FAILED_TOUCH_OFF';
      trip.anomalyReason =
        `No tag off was recorded, so Transperth deducted a default fare of ${charged} at your next tag on.${basis}`;
    } else {
      trip.anomalyType = 'DEFAULT_FARE';
      trip.anomalyReason = `SmartRider charged a default fare of ${charged} on this trip.${basis}`;
    }
    return;
  }

  if (isWaDuplicateCharge(trip, allTrips, index)) {
    trip.isAnomaly = true;
    trip.anomalyType = 'DUPLICATE_CHARGE';
    trip.diagramType = 'duplicate_charge';
    trip.expectedFare = 0;
    trip.anomalyReason = `SmartRider charged this tag off twice at the same time and place.`;
    trip.potentialRefund = round2(trip.fare);
  }
}

function isWaDuplicateCharge(trip: Trip, allTrips: readonly Trip[], index: number): boolean {
  if (trip.fare <= 0 || !trip.touchOffTime) return false;
  for (let i = 0; i < index; i++) {
    const other = allTrips[i];
    if (
      other.provider === 'wa' &&
      other.fare > 0 &&
      other.to === trip.to &&
      other.touchOffTime === trip.touchOffTime &&
      other.date.toDateString() === trip.date.toDateString()
    ) {
      return true;
    }
  }
  return false;
}
