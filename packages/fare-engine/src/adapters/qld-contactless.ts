import { TransactionType, Trip } from '../models/trip.js';
import { parseTimeParts } from '../parsers/time-utils.js';
import { ContactlessPortalTripInput, StatementSourceAdapter } from './types.js';

/**
 * Adapter seam for Queensland Translink Contactless (ticketing.translink.com.au, Cubic ABT SPA).
 * Normalizes same-origin JSON or DOM table rows captured by the Chrome Side Panel into Trip[].
 */
export const qldContactlessAdapter: StatementSourceAdapter<ContactlessPortalTripInput[]> = {
  id: 'qld-contactless',
  provider: 'qld',
  paymentMedium: 'contactless',
  hostnames: ['ticketing.translink.com.au'],

  canParse(input: unknown): input is ContactlessPortalTripInput[] {
    return (
      Array.isArray(input) &&
      input.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          'date' in item &&
          'from' in item &&
          'fare' in item,
      )
    );
  },

  parse(rows: ContactlessPortalTripInput[]): Trip[] {
    const trips: Trip[] = [];

    for (const row of rows) {
      const date = parsePortalDate(row.date, row.touchOnTime);
      if (!date) continue;

      const fare = parsePortalFare(row.fare);
      const from = (row.from ?? '').trim();
      const to = (row.to ?? '').trim();
      const status = (row.status ?? '').toLowerCase();

      const failedTapOff =
        /missed|incomplete|failed|tap\s*off\s*not\s*detected|default/i.test(status) ||
        to === '' ||
        /^unknown$/i.test(to) ||
        /failed to touch off/i.test(to);

      const failedTapOn = /^unknown$/i.test(from) || /failed to touch on/i.test(from);

      let transactionType: TransactionType = 'TOUCH_ON';
      if (failedTapOff) {
        transactionType = 'FAILED_TOUCH_OFF';
      } else if (failedTapOn) {
        transactionType = 'FAILED_TOUCH_ON';
      } else if (/transfer/i.test(status)) {
        transactionType = 'TOUCH_ON_TRANSFER';
      }

      trips.push({
        provider: 'qld',
        paymentMedium: 'contactless',
        date,
        touchOnTime: row.touchOnTime ?? null,
        from: from || 'Unknown',
        touchOffTime: row.touchOffTime ?? null,
        to: to || (failedTapOff ? 'Unknown' : ''),
        fare,
        credit: null,
        balance: 0,
        transactionType,
        route: row.route ?? undefined,
        mode: row.mode ?? undefined,
        defaultFareCharged: Boolean(row.defaultFareCharged || /default/i.test(status)),
        isAnomaly: false,
        anomalyType: 'NONE',
        anomalyReason: '',
        potentialRefund: 0,
        rawData: JSON.stringify(row.raw ?? row),
      });
    }

    return trips.sort((a, b) => a.date.getTime() - b.date.getTime());
  },
};

function parsePortalDate(input: string | Date, timeStr?: string | null): Date | null {
  let base: Date;
  if (input instanceof Date) {
    base = new Date(input.getTime());
  } else {
    const trimmed = input.trim();
    const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (iso) {
      base = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    } else if (dmy) {
      base = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    } else {
      base = new Date(trimmed);
    }
  }

  if (Number.isNaN(base.getTime())) return null;

  const timeParts = parseTimeParts(timeStr);
  if (timeParts && base.getHours() === 0 && base.getMinutes() === 0) {
    return new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      timeParts.hours,
      timeParts.minutes,
      timeParts.seconds,
    );
  }

  return base;
}

function parsePortalFare(fare: number | string): number {
  if (typeof fare === 'number') {
    return Number.isFinite(fare) ? Math.abs(fare) : 0;
  }
  const cleaned = fare.replace(/[$,\s+-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}
