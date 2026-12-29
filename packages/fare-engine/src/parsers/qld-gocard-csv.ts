import Papa from 'papaparse';
import { TransactionType, Trip } from '../models/trip.js';
import { parseTimeParts } from './time-utils.js';

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Parses a Translink SEQ go card travel history CSV string into chronologically
 * ordered, deduplicated Trip records. Pure string input (no browser File API)
 * so it runs identically in browser islands, Chrome extensions, and Node tests.
 */
export function parseQldGoCardCsv(csvText: string): Trip[] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const results = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header: string) => header.trim(),
  });

  const trips: Trip[] = [];
  const seenTrips = new Set<string>();

  for (const row of results.data) {
    const trip = parseRow(row);
    if (!trip) continue;

    const tripKey = getTripKey(trip);
    if (seenTrips.has(tripKey)) {
      continue;
    }
    seenTrips.add(tripKey);
    trips.push(trip);
  }

  return trips.sort((a, b) => {
    const dateCompare = a.date.getTime() - b.date.getTime();
    if (dateCompare !== 0) return dateCompare;
    return parseTimeToMinutes(a.touchOnTime) - parseTimeToMinutes(b.touchOnTime);
  });
}

function parseRow(row: Record<string, string>): Trip | null {
  const dateStr = row['Date']?.trim();
  const fromTimeStr = row['Time']?.trim();
  const from = getFromLocation(row);
  const toTimeStr = getToTime(row);
  const to = getToLocation(row);
  const fareStr = row['Fare']?.trim();
  const creditStr = row['Credit']?.trim();
  const balanceStr = row['Balance']?.trim();

  if (!dateStr && !from) {
    return null;
  }

  const date = parseDate(dateStr ?? '', fromTimeStr);
  if (!date) {
    return null;
  }

  const fare = parseCurrency(fareStr);
  const credit = parseCurrency(creditStr);
  const balance = parseCurrency(balanceStr);
  const transactionType = determineTransactionType(from, to, credit);

  return {
    provider: 'qld',
    paymentMedium: 'smartcard',
    date,
    touchOnTime: fromTimeStr || null,
    from: from || '',
    touchOffTime: toTimeStr || null,
    to: to || '',
    fare,
    credit: credit > 0 ? credit : null,
    balance,
    transactionType,
    isAnomaly: false,
    anomalyType: 'NONE',
    anomalyReason: '',
    potentialRefund: 0,
    rawData: JSON.stringify(row),
  };
}

function getFromLocation(row: Record<string, string>): string {
  return row['From']?.trim() || row['Station_Stop']?.trim() || '';
}

function getToLocation(row: Record<string, string>): string {
  return row['To']?.trim() || '';
}

function getToTime(row: Record<string, string>): string {
  // Go Card CSV exports have two "Time" columns (PapaParse renames the second to "Time_1").
  const keys = Object.keys(row);
  const timeKeys = keys.filter((k) => k.toLowerCase().includes('time'));
  if (timeKeys.length >= 2) {
    return row[timeKeys[1]]?.trim() || '';
  }
  return '';
}

function parseDate(dateStr: string, timeStr?: string): Date | null {
  if (!dateStr) return null;

  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;

  // Format: "03/Feb/2023" or "11/Jan/2022"
  const namedMatch = dateStr.match(/^(\d{1,2})\/([A-Za-z]{3})\/(\d{4})$/);
  if (namedMatch) {
    day = Number.parseInt(namedMatch[1], 10);
    month = MONTH_MAP[namedMatch[2].toLowerCase()];
    year = Number.parseInt(namedMatch[3], 10);
  }

  // Format: "DD/MM/YYYY"
  if (month === undefined) {
    const numericMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (numericMatch) {
      day = Number.parseInt(numericMatch[1], 10);
      month = Number.parseInt(numericMatch[2], 10) - 1;
      year = Number.parseInt(numericMatch[3], 10);
      if (month < 0 || month > 11 || day < 1 || day > 31) {
        month = undefined;
      }
    }
  }

  // Format: "YYYY-MM-DD"
  if (month === undefined) {
    const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      year = Number.parseInt(isoMatch[1], 10);
      month = Number.parseInt(isoMatch[2], 10) - 1;
      day = Number.parseInt(isoMatch[3], 10);
    }
  }

  if (month === undefined || day === undefined || year === undefined) {
    const parsed = new Date(dateStr);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const timeParts = parseTimeParts(timeStr);
  const hours = timeParts?.hours ?? 0;
  const minutes = timeParts?.minutes ?? 0;

  return new Date(year, month, day, hours, minutes);
}

function parseCurrency(value?: string): number {
  if (!value) return 0;
  const cleaned = value.replace(/[$,\s]/g, '').trim();
  const parsed = Number.parseFloat(cleaned);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function parseTimeToMinutes(timeStr: string | null): number {
  const parts = parseTimeParts(timeStr);
  if (!parts) return 0;
  return parts.hours * 60 + parts.minutes;
}

function getTripKey(trip: Trip): string {
  return [
    trip.provider,
    trip.date.getTime(),
    trip.touchOnTime,
    trip.from,
    trip.touchOffTime,
    trip.to,
    trip.fare.toFixed(2),
    trip.credit?.toFixed(2) ?? '',
    trip.balance.toFixed(2),
    trip.transactionType,
  ].join('|');
}

function determineTransactionType(from: string, to: string, credit: number): TransactionType {
  const fromLower = from.toLowerCase();
  const toLower = to.toLowerCase();

  if (credit > 0) {
    if (fromLower.includes('auto top up')) {
      return 'AUTO_TOP_UP';
    }
    if (fromLower.includes('top up')) {
      return 'TOP_UP';
    }
  }

  if (fromLower.includes('failed to touch on') || from === 'Unknown') {
    return 'FAILED_TOUCH_ON';
  }

  if (toLower.includes('failed to touch off') || to === 'Unknown') {
    return 'FAILED_TOUCH_OFF';
  }

  if (toLower.includes('cancel touch on')) {
    return 'CANCEL';
  }

  if (fromLower.includes('touch on transfer') || fromLower.includes('(touch on transfer)')) {
    return 'TOUCH_ON_TRANSFER';
  }

  if (from && to) {
    return 'TOUCH_ON';
  }

  return 'UNKNOWN';
}
