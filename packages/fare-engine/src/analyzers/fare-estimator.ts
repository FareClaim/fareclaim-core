import { TransportProvider, Trip } from '../models/trip.js';

export interface ExpectedFareEstimate {
  fare: number;
  basis: string | null;
}

/**
 * Learns a commuter's usual normal fare from their own non-default trips.
 * Most specific match first:
 *   1. Same route + same known stop(s)
 *   2. Same route (or same known origin/destination pair)
 *   3. Most common paid fare on the statement
 */
export function estimateExpectedFare(
  trip: Trip,
  allTrips: readonly Trip[],
  provider: TransportProvider,
): ExpectedFareEstimate {
  const normal = allTrips.filter(
    (t) =>
      t.provider === provider &&
      t !== trip &&
      t.transactionType === 'TOUCH_ON' &&
      !t.defaultFareCharged,
  );

  const route = extractRouteNumber(trip.route);
  const knownFrom =
    trip.from && trip.from !== 'Unknown' && trip.transactionType !== 'FAILED_TOUCH_ON'
      ? trip.from
      : null;
  const knownTo =
    trip.to && trip.to !== 'Unknown' && trip.transactionType !== 'FAILED_TOUCH_OFF'
      ? trip.to
      : null;

  if (route) {
    const sameRoute = normal.filter((t) => extractRouteNumber(t.route) === route);
    const sameStops = sameRoute.filter(
      (t) => (!knownFrom || t.from === knownFrom) && (!knownTo || t.to === knownTo),
    );
    if (sameStops.length > 0 && (knownFrom || knownTo)) {
      const stops = `${knownFrom ? ` from ${knownFrom}` : ''}${knownTo ? ` to ${knownTo}` : ''}`;
      return { fare: mostCommonFare(sameStops), basis: `route ${route}${stops}` };
    }
    if (sameRoute.length > 0) {
      return { fare: mostCommonFare(sameRoute), basis: `route ${route}` };
    }
  }

  // Stop-based match for providers without route numbers (e.g. NSW Opal)
  if (knownFrom && knownTo) {
    const samePair = normal.filter((t) => t.from === knownFrom && t.to === knownTo && t.fare > 0);
    if (samePair.length > 0) {
      return {
        fare: Math.min(mostCommonFare(samePair), trip.fare),
        basis: `${knownFrom} to ${knownTo}`,
      };
    }
  }

  if (knownFrom) {
    const sameOrigin = normal.filter((t) => t.from === knownFrom && t.fare > 0);
    if (sameOrigin.length > 0) {
      return {
        fare: Math.min(mostCommonFare(sameOrigin), trip.fare),
        basis: `trips from ${knownFrom}`,
      };
    }
  }

  const paid = normal.filter((t) => t.fare > 0);
  if (paid.length > 0) {
    return {
      fare: Math.min(mostCommonFare(paid), trip.fare),
      basis: 'a typical trip on this card',
    };
  }

  return { fare: 0, basis: null };
}

/** "910T" / "910F" (to / from city) → "910". */
export function extractRouteNumber(route: string | undefined): string | null {
  const match = route?.match(/^\d+/);
  return match ? match[0] : null;
}

export function mostCommonFare(trips: readonly Trip[]): number {
  if (trips.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const t of trips) {
    const key = t.fare.toFixed(2);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = trips[0].fare.toFixed(2);
  for (const [key, count] of counts) {
    const bestCount = counts.get(best) ?? 0;
    if (count > bestCount || (count === bestCount && Number(key) < Number(best))) {
      best = key;
    }
  }
  return Number(best);
}
