import Papa from 'papaparse';
import { TransactionType, Trip } from '../models/trip.js';
import { round2 } from './time-utils.js';

export interface WaSmartRiderRow {
  date: string;
  time: string;
  action: string;
  location: string;
  service: string;
  busNumber: string;
  zone: string;
  amount: number | null;
  balance: number;
  notes: string;
  raw: string;
}

const BUS_TAG_ON_GRACE_MINUTES = 60;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export const WA_SMARTRIDER_CSV_COLUMNS = [
  'date',
  'time',
  'action',
  'location',
  'zone',
  'amount',
  'balance',
];

export function isWaSmartRiderHeader(headerLine: string): boolean {
  const columns = headerLine
    .toLowerCase()
    .split(/[,;\t]/)
    .map((column) => column.replace(/["']/g, '').trim());
  return WA_SMARTRIDER_CSV_COLUMNS.every((column) => columns.includes(column));
}

export function parseWaSmartRiderCsv(csvText: string): Trip[] {
  const result = Papa.parse<Record<string, string>>(csvText.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header: string) => header.trim().toLowerCase(),
  });

  const rows = result.data
    .map((record) => csvRecordToRow(record))
    .filter((row): row is WaSmartRiderRow => row !== null);

  return buildWaSmartRiderTrips(rows);
}

function csvRecordToRow(record: Record<string, string>): WaSmartRiderRow | null {
  const get = (key: string) => (record[key] ?? '').trim();
  const date = get('date');
  const action = get('action');
  if (!date || !action) return null;

  return {
    date,
    time: get('time'),
    action,
    location: get('location'),
    service: get('service'),
    busNumber: get('bus number'),
    zone: get('zone'),
    amount: parseWaAmount(get('amount')),
    balance: parseWaAmount(get('balance')) ?? 0,
    notes: get('notes'),
    raw: JSON.stringify(record),
  };
}

const DATE_RE =
  /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}[\s-][A-Za-z]{3}[\s-]\d{4})$/;
const TIME_RE = /^\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i;
const ACTION_RE =
  /^((?:normal|synthetic|manual|reversed?)\s+)?tag\s*(on|off)\b|^sv update\b|^(auto\s*load|autoload|top\s*up|add value)\b/i;
const NOTE_RE =
  /^(initial boarding|transfer|default fare|autoload top\s*up|autoload|top\s*up|continuation|refund|fare adjustment)$/i;
const MONEY_RE = /^\(?-?\s*\$?\s*-?\d+\.\d{1,2}\)?$/;
const INTEGER_RE = /^\d{1,5}[A-Z]?$/;
const INLINE_ROW_RE = /^(\S+)\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)\s+(.+)$/i;

export function parseWaSmartRiderPdfText(text: string): Trip[] {
  const cells = toPdfCells(text);
  const rows = groupPdfRecords(cells)
    .map((record) => pdfRecordToRow(record))
    .filter((row): row is WaSmartRiderRow => row !== null);

  return buildWaSmartRiderTrips(rows);
}

function toPdfCells(text: string): string[] {
  const cells: string[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line || /^--- Page \d+ ---$/.test(line)) continue;

    const inline = line.match(INLINE_ROW_RE);
    if (inline && DATE_RE.test(inline[1])) {
      cells.push(inline[1], inline[2], ...splitInlineRemainder(inline[3]));
      continue;
    }
    cells.push(line);
  }
  return cells;
}

function splitInlineRemainder(rest: string): string[] {
  const action = rest.match(ACTION_RE);
  if (!action) return [rest];

  const cells = [action[0]];
  let remainder = rest.slice(action[0].length).trim();

  const note = remainder.match(/\s*(initial boarding|transfer|default fare|autoload top\s*up)$/i);
  let noteCell: string | null = null;
  if (note) {
    noteCell = note[1];
    remainder = remainder.slice(0, note.index).trim();
  }

  const tokens = remainder.split(' ').filter(Boolean);
  const tail: string[] = [];
  while (
    tokens.length &&
    (MONEY_RE.test(tokens[tokens.length - 1]) || INTEGER_RE.test(tokens[tokens.length - 1]))
  ) {
    tail.unshift(tokens.pop()!);
  }
  if (tokens.length) cells.push(tokens.join(' '));
  cells.push(...tail);
  if (noteCell) cells.push(noteCell);
  return cells;
}

function groupPdfRecords(cells: string[]): string[][] {
  const records: string[][] = [];
  let current: string[] | null = null;

  for (let i = 0; i < cells.length; i++) {
    if (DATE_RE.test(cells[i]) && TIME_RE.test(cells[i + 1] ?? '')) {
      current = [cells[i], cells[i + 1]];
      records.push(current);
      i++;
      continue;
    }
    current?.push(cells[i]);
  }

  return records.filter((record) => record.some((cell) => ACTION_RE.test(cell)));
}

function pdfRecordToRow(record: string[]): WaSmartRiderRow | null {
  const [date, time, ...rest] = record;
  const actionIndex = rest.findIndex((cell) => ACTION_RE.test(cell));
  if (actionIndex === -1) return null;

  const action = rest[actionIndex];
  const others = rest.slice(actionIndex + 1);
  const notes = others.filter((cell) => NOTE_RE.test(cell));
  const money = others.filter((cell) => MONEY_RE.test(cell.replace(/\s/g, '')));
  const integers = others.filter((cell) => INTEGER_RE.test(cell));
  const text = others.filter(
    (cell) =>
      !NOTE_RE.test(cell) && !MONEY_RE.test(cell.replace(/\s/g, '')) && !INTEGER_RE.test(cell),
  );

  const amount = money.length >= 2 ? parseWaAmount(money[money.length - 2]) : null;
  const balance = money.length >= 1 ? parseWaAmount(money[money.length - 1]) ?? 0 : 0;

  let service = '';
  let busNumber = '';
  let zone = '';
  if (integers.length === 1) {
    zone = integers[0];
  } else if (integers.length >= 2) {
    service = integers[0];
    zone = integers[integers.length - 1];
    busNumber = integers.length >= 3 ? integers[1] : '';
  }

  return {
    date,
    time,
    action,
    location: text[0] ?? '',
    service,
    busNumber,
    zone,
    amount,
    balance,
    notes: notes.join(' '),
    raw: record.join(' | '),
  };
}

type RowKind = 'TAG_ON' | 'TAG_OFF' | 'TOP_UP' | 'OTHER';

interface OpenTagOn {
  row: WaSmartRiderRow;
  at: Date;
  deductionConsumed: boolean;
}

export function buildWaSmartRiderTrips(rows: WaSmartRiderRow[]): Trip[] {
  const ordered = rows
    .map((row, index) => ({ row, index, at: parseWaDateTime(row.date, row.time) }))
    .filter((entry): entry is { row: WaSmartRiderRow; index: number; at: Date } => entry.at !== null)
    .sort((a, b) => {
      const byTime = a.at.getTime() - b.at.getTime();
      if (byTime !== 0) return byTime;
      const byKind = kindOrder(classify(a.row)) - kindOrder(classify(b.row));
      return byKind !== 0 ? byKind : b.index - a.index;
    });

  const trips: Trip[] = [];
  let open: OpenTagOn | null = null;

  for (const { row, at } of ordered) {
    const kind = classify(row);

    if (kind === 'TOP_UP') {
      trips.push(topUpTrip(row, at));
      continue;
    }

    if (kind === 'TAG_ON') {
      let deductionConsumed = false;
      if (open) {
        trips.push(closeWithoutTagOff(open, row, at));
        deductionConsumed = deduction(row) > 0;
      }
      open = { row, at, deductionConsumed };
      continue;
    }

    if (kind === 'TAG_OFF') {
      if (open) {
        trips.push(journeyTrip(open, row, at));
        open = null;
      } else {
        trips.push(tagOffWithoutTagOn(row, at));
      }
    }
  }

  if (open) {
    trips.push(unmatchedTagOn(open, 0, false));
  }

  return trips;
}

function classify(row: WaSmartRiderRow): RowKind {
  const action = row.action.toLowerCase();
  if (/tag\s*on/.test(action)) return 'TAG_ON';
  if (/tag\s*off/.test(action)) return 'TAG_OFF';
  if (
    (row.amount ?? 0) > 0 &&
    /sv update|top\s*up|autoload|add value|load/.test(`${action} ${row.notes.toLowerCase()}`)
  ) {
    return 'TOP_UP';
  }
  return 'OTHER';
}

function kindOrder(kind: RowKind): number {
  switch (kind) {
    case 'TOP_UP':
      return 0;
    case 'TAG_ON':
      return 1;
    case 'TAG_OFF':
      return 2;
    default:
      return 3;
  }
}

function isSynthetic(row: WaSmartRiderRow): boolean {
  return /synthetic/i.test(row.action);
}

function mentionsDefaultFare(row: WaSmartRiderRow): boolean {
  return /default\s*fare/i.test(`${row.notes} ${row.action}`);
}

function deduction(row: WaSmartRiderRow): number {
  return row.amount !== null && row.amount < 0 ? round2(-row.amount) : 0;
}

function journeyTrip(open: OpenTagOn, tagOff: WaSmartRiderRow, _tagOffAt: Date): Trip {
  const tagOn = open.row;
  const fare = round2((open.deductionConsumed ? 0 : deduction(tagOn)) + deduction(tagOff));
  let transactionType: TransactionType = /transfer/i.test(tagOn.notes)
    ? 'TOUCH_ON_TRANSFER'
    : 'TOUCH_ON';

  if (isSynthetic(tagOn)) {
    transactionType = 'FAILED_TOUCH_ON';
  } else if (isSynthetic(tagOff)) {
    transactionType = 'FAILED_TOUCH_OFF';
  }

  return baseTrip({
    date: open.at,
    touchOnTime: tagOn.time,
    touchOffTime: tagOff.time,
    from: tagOn.location,
    to: tagOff.location,
    fare,
    balance: tagOff.balance,
    transactionType,
    route: tagOn.service || tagOff.service,
    defaultFareCharged:
      mentionsDefaultFare(tagOn) ||
      mentionsDefaultFare(tagOff) ||
      isSynthetic(tagOn) ||
      isSynthetic(tagOff),
    rawData: [tagOn.raw, tagOff.raw].join('\n'),
  });
}

function closeWithoutTagOff(open: OpenTagOn, nextTagOn: WaSmartRiderRow, nextAt: Date): Trip {
  const minutesBetween = (nextAt.getTime() - open.at.getTime()) / 60_000;
  const bothBus = Boolean(open.row.busNumber) && Boolean(nextTagOn.busNumber);

  if (bothBus && minutesBetween <= BUS_TAG_ON_GRACE_MINUTES && !mentionsDefaultFare(nextTagOn)) {
    return baseTrip({
      date: open.at,
      touchOnTime: open.row.time,
      touchOffTime: nextTagOn.time,
      from: open.row.location,
      to: nextTagOn.location,
      fare: deduction(nextTagOn),
      balance: nextTagOn.balance,
      transactionType: /transfer/i.test(open.row.notes) ? 'TOUCH_ON_TRANSFER' : 'TOUCH_ON',
      route: open.row.service,
      defaultFareCharged: false,
      rawData: [open.row.raw, nextTagOn.raw].join('\n'),
    });
  }

  return unmatchedTagOn(open, deduction(nextTagOn), true, nextTagOn);
}

function unmatchedTagOn(
  open: OpenTagOn,
  fare: number,
  chargedAtNextTagOn: boolean,
  nextTagOn?: WaSmartRiderRow,
): Trip {
  return baseTrip({
    date: open.at,
    touchOnTime: open.row.time,
    touchOffTime: null,
    from: open.row.location,
    to: 'Unknown',
    fare,
    balance: nextTagOn?.balance ?? open.row.balance,
    transactionType: 'FAILED_TOUCH_OFF',
    route: open.row.service,
    defaultFareCharged: chargedAtNextTagOn && fare > 0,
    rawData: [open.row.raw, nextTagOn?.raw].filter(Boolean).join('\n'),
  });
}

function tagOffWithoutTagOn(row: WaSmartRiderRow, at: Date): Trip {
  return baseTrip({
    date: at,
    touchOnTime: null,
    touchOffTime: row.time,
    from: 'Unknown',
    to: row.location,
    fare: deduction(row),
    balance: row.balance,
    transactionType: 'FAILED_TOUCH_ON',
    route: row.service,
    defaultFareCharged: mentionsDefaultFare(row) || deduction(row) > 0,
    rawData: row.raw,
  });
}

function topUpTrip(row: WaSmartRiderRow, at: Date): Trip {
  const autoload = /autoload|auto\s*load|auto\s*top/i.test(row.notes);
  return {
    ...baseTrip({
      date: at,
      touchOnTime: row.time,
      touchOffTime: null,
      from: autoload ? 'Autoload top up' : 'Top up',
      to: '',
      fare: 0,
      balance: row.balance,
      transactionType: autoload ? 'AUTO_TOP_UP' : 'TOP_UP',
      route: '',
      defaultFareCharged: false,
      rawData: row.raw,
    }),
    credit: row.amount,
  };
}

function baseTrip(fields: {
  date: Date;
  touchOnTime: string | null;
  touchOffTime: string | null;
  from: string;
  to: string;
  fare: number;
  balance: number;
  transactionType: TransactionType;
  route: string;
  defaultFareCharged: boolean;
  rawData: string;
}): Trip {
  return {
    provider: 'wa',
    paymentMedium: 'smartcard',
    date: fields.date,
    touchOnTime: fields.touchOnTime,
    from: fields.from,
    touchOffTime: fields.touchOffTime,
    to: fields.to,
    fare: fields.fare,
    credit: null,
    balance: fields.balance,
    transactionType: fields.transactionType,
    route: fields.route || undefined,
    defaultFareCharged: fields.defaultFareCharged,
    isAnomaly: false,
    anomalyType: 'NONE',
    anomalyReason: '',
    potentialRefund: 0,
    rawData: fields.rawData,
  };
}

export function parseWaDateTime(dateStr: string, timeStr: string): Date | null {
  const date = dateStr.trim();
  let year: number;
  let month: number;
  let day: number;

  const iso = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dmy = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const named = date.match(/^(\d{1,2})[\s/-]([A-Za-z]{3})[A-Za-z]*[\s/-](\d{4})/);

  if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])];
  } else if (dmy) {
    [day, month, year] = [Number(dmy[1]), Number(dmy[2]) - 1, Number(dmy[3])];
  } else if (named) {
    const monthIndex = MONTHS.indexOf(named[2].toLowerCase());
    if (monthIndex === -1) return null;
    [day, month, year] = [Number(named[1]), monthIndex, Number(named[3])];
  } else {
    return null;
  }

  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  const time = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  let hours = time ? Number(time[1]) : 0;
  const minutes = time ? Number(time[2]) : 0;
  const seconds = time?.[3] ? Number(time[3]) : 0;
  const period = time?.[4]?.toLowerCase();
  if (period === 'pm' && hours < 12) hours += 12;
  if (period === 'am' && hours === 12) hours = 0;

  return new Date(year, month, day, hours, minutes, seconds);
}

export function parseWaAmount(value: string | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const cleaned = value.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const negativeParens = /^\(.*\)$/.test(cleaned);
  const parsed = Number.parseFloat(cleaned.replace(/[()]/g, ''));
  if (Number.isNaN(parsed)) return null;
  return negativeParens ? -parsed : parsed;
}
