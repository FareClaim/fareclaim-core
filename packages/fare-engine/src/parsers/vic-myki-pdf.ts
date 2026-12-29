import { TransactionType, Trip } from '../models/trip.js';

interface MykiEvent {
  date: Date;
  time: string;
  timestamp: number;
  kind: 'TOUCH_ON' | 'TOUCH_OFF' | 'TOP_UP' | 'CARD_PURCHASE' | 'UNKNOWN';
  location: string;
  amount: number | null;
  balance: number;
  rawData: string;
  sequence: number;
}

const MONTH_MAP: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

export function parseVicMykiPdfText(text: string): Trip[] {
  const lines = getRelevantLines(text);
  const events = extractEvents(lines);
  return reconstructTrips(events);
}

function getRelevantLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => Boolean(line))
    .filter((line) => !isNoise(line));
}

function isNoise(line: string): boolean {
  return (
    /^Page \d+$/i.test(line) ||
    /^\d+\/\d+$/.test(line) ||
    /^https?:\/\//i.test(line) ||
    /Manage your myki account online/i.test(line) ||
    /transport\.vic\.gov\.au/i.test(line) ||
    /Department of Transport and Planning/i.test(line) ||
    /myki mailbox/i.test(line) ||
    /Statement ABN/i.test(line) ||
    /Balance may be delayed/i.test(line) ||
    /^Status:/i.test(line) ||
    /^Active$/i.test(line) ||
    /^Full Fare$/i.test(line) ||
    /^Activity$/i.test(line) ||
    /^Details$/i.test(line) ||
    /^Credit\/Debit$/i.test(line) ||
    /^Balance$/i.test(line) ||
    /^Important Information/i.test(line) ||
    /^This is not a tax invoice/i.test(line) ||
    /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(line) ||
    /^(上午|下午)\s*\d{1,2}:\d{2}$/i.test(line) ||
    /^myki$/i.test(line) ||
    /^•••• \d+/i.test(line) ||
    /^\$\d+\.\d{2}$/.test(line)
  );
}

function extractEvents(lines: string[]): MykiEvent[] {
  const events: MykiEvent[] = [];
  let currentDate: Date | null = null;
  let currentTime: string | null = null;
  let currentLines: string[] = [];
  let sequence = 0;

  const flush = () => {
    if (!currentDate || !currentTime || currentLines.length === 0) {
      currentTime = null;
      currentLines = [];
      return;
    }

    const event = mapBlockToEvent(currentDate, currentTime, currentLines, sequence++);
    if (event) {
      events.push(event);
    }

    currentTime = null;
    currentLines = [];
  };

  for (const line of lines) {
    const parsedDate = parseDateHeader(line);
    if (parsedDate) {
      flush();
      currentDate = parsedDate;
      continue;
    }

    if (isTimeLine(line)) {
      flush();
      currentTime = line;
      continue;
    }

    if (currentTime) {
      currentLines.push(line);
    }
  }

  flush();

  return events.sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return a.timestamp - b.timestamp;
    }

    return getKindSortOrder(a.kind) - getKindSortOrder(b.kind) || a.sequence - b.sequence;
  });
}

function mapBlockToEvent(
  date: Date,
  time: string,
  lines: string[],
  sequence: number,
): MykiEvent | null {
  const joined = lines.join('\n');
  const kind = detectKind(joined);
  const amount = extractAmount(lines);
  const balance = extractBalance(lines);
  const location = extractLocation(lines, kind);
  const fullDate = combineDateAndTime(date, time);

  if (kind === 'UNKNOWN' && !amount && !location) {
    return null;
  }

  return {
    date: fullDate,
    time,
    timestamp: fullDate.getTime(),
    kind,
    location,
    amount,
    balance,
    rawData: [time, ...lines].join('\n'),
    sequence,
  };
}

function reconstructTrips(events: MykiEvent[]): Trip[] {
  const trips: Trip[] = [];
  const openTouchOns: MykiEvent[] = [];

  for (const event of events) {
    if (event.kind === 'TOP_UP') {
      trips.push(createStandaloneTrip(event, 'TOP_UP'));
      continue;
    }

    if (event.kind === 'CARD_PURCHASE') {
      continue;
    }

    if (event.kind === 'TOUCH_ON') {
      openTouchOns.push(event);
      continue;
    }

    if (event.kind === 'TOUCH_OFF') {
      const touchOn = openTouchOns.shift();
      if (touchOn) {
        trips.push({
          provider: 'vic',
          paymentMedium: 'smartcard',
          date: touchOn.date,
          touchOnTime: touchOn.time,
          from: touchOn.location || 'Unknown',
          touchOffTime: event.time,
          to: event.location || 'Unknown',
          fare: Math.abs(event.amount ?? 0),
          credit: null,
          balance: event.balance,
          transactionType: 'TOUCH_ON',
          isAnomaly: false,
          anomalyType: 'NONE',
          anomalyReason: '',
          potentialRefund: 0,
          rawData: `${touchOn.rawData}\n---\n${event.rawData}`,
        });
      } else {
        trips.push(createStandaloneTrip(event, 'FAILED_TOUCH_ON'));
      }
    }
  }

  for (const event of openTouchOns) {
    trips.push(createStandaloneTrip(event, 'FAILED_TOUCH_OFF'));
  }

  return trips.sort((a, b) => a.date.getTime() - b.date.getTime());
}

function createStandaloneTrip(event: MykiEvent, transactionType: TransactionType): Trip {
  const isTopUp = transactionType === 'TOP_UP';

  return {
    provider: 'vic',
    paymentMedium: 'smartcard',
    date: event.date,
    touchOnTime: event.time,
    from: isTopUp ? 'Top up myki Money' : event.location || 'Unknown',
    touchOffTime: null,
    to: transactionType === 'FAILED_TOUCH_OFF' ? 'Unknown' : '',
    fare: isTopUp ? 0 : Math.abs(event.amount ?? 0),
    credit: isTopUp ? Math.abs(event.amount ?? 0) : null,
    balance: event.balance,
    transactionType,
    isAnomaly: false,
    anomalyType: 'NONE',
    anomalyReason: '',
    potentialRefund: 0,
    rawData: event.rawData,
  };
}

function detectKind(text: string): MykiEvent['kind'] {
  if (/Top up myki\s*Money/i.test(text)) return 'TOP_UP';
  if (/Card\s*Purchase/i.test(text)) return 'CARD_PURCHASE';
  if (/Touch on/i.test(text)) return 'TOUCH_ON';
  if (/Touch off/i.test(text)) return 'TOUCH_OFF';
  return 'UNKNOWN';
}

function extractAmount(lines: string[]): number | null {
  const amountLine = lines.find((line) => /^[+-]\s*\$\d+\.\d{2}$/.test(line));
  if (!amountLine) return null;
  return Number.parseFloat(amountLine.replace(/\s/g, '').replace(/[$+]/g, ''));
}

function extractBalance(lines: string[]): number {
  const balanceLine = [...lines].reverse().find((line) => /^-?\$\d+\.\d{2}$/.test(line));
  if (!balanceLine) return 0;
  return Number.parseFloat(balanceLine.replace('$', ''));
}

function extractLocation(lines: string[], kind: MykiEvent['kind']): string {
  const locationLines = lines.filter((line) => {
    if (line === '-' || /^[+-]?\s*\$\d+\.\d{2}$/.test(line) || /^-?\$\d+\.\d{2}$/.test(line)) {
      return false;
    }
    if (/Touch on|Touch off|Top up myki\s*Money|Card\s*Purchase/i.test(line)) {
      return false;
    }
    return true;
  });

  if (kind === 'TOP_UP') return 'Top up myki Money';
  return locationLines.join(' ').replace(/\s+,/g, ',').trim();
}

function parseDateHeader(line: string): Date | null {
  const match = line.match(
    /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/,
  );
  if (!match) return null;
  const [, , day, month, year] = match;
  const monthIdx = MONTH_MAP[month];
  if (monthIdx === undefined) return null;
  return new Date(Number(year), monthIdx, Number(day));
}

function isTimeLine(line: string): boolean {
  return /^\d{1,2}:\d{2}\s*(am|pm)$/i.test(line);
}

function combineDateAndTime(date: Date, time: string): Date {
  const match = time.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
  if (!match) return new Date(date);

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3].toLowerCase();

  if (meridiem === 'pm' && hours !== 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;

  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
}

function getKindSortOrder(kind: MykiEvent['kind']): number {
  switch (kind) {
    case 'TOP_UP':
      return 0;
    case 'TOUCH_ON':
      return 1;
    case 'TOUCH_OFF':
      return 2;
    default:
      return 3;
  }
}
