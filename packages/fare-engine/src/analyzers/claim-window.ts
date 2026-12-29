import { getClaimWindowDays } from '../models/providers.js';
import { ClaimEligibility, Trip } from '../models/trip.js';

const MS_PER_DAY = 86_400_000;

/**
 * Evaluates whether a flagged trip is still inside its provider's official online
 * claim window (e.g. 90 days for QLD Go Card & NSW Opal, 80 days for NSW contactless).
 *
 * Preserves explicit `'review'` trips unless they have already expired.
 */
export function evaluateClaimWindow(trip: Trip, referenceDate: Date = new Date()): ClaimEligibility {
  if (!trip.isAnomaly) {
    return 'eligible';
  }

  const windowDays = getClaimWindowDays(trip.provider, trip.paymentMedium ?? 'smartcard');
  const tripTime = trip.date instanceof Date ? trip.date.getTime() : new Date(trip.date).getTime();
  const daysSinceTrip = Math.max(0, Math.floor((referenceDate.getTime() - tripTime) / MS_PER_DAY));

  trip.daysSinceTrip = daysSinceTrip;
  if (windowDays !== null) {
    trip.claimWindowDays = windowDays;
  }

  if (windowDays !== null && daysSinceTrip > windowDays) {
    trip.claimEligibility = 'expired';
    return 'expired';
  }

  if (trip.claimEligibility === 'review' || trip.potentialRefund <= 0) {
    trip.claimEligibility = 'review';
    return 'review';
  }

  trip.claimEligibility = 'eligible';
  return 'eligible';
}
