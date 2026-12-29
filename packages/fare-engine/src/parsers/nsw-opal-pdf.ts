import { Trip } from '../models/trip.js';

interface NswTransactionBlock {
  date: Date;
  time: string;
  lines: string[];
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

/**
 * Parses text extracted from an Opal activity statement PDF (transportnsw.info)
 * into chronologically ordered Trip records.
 */
export function parseNswOpalPdfText(text: string): Trip[] {
  const lines = getRelevantLines(text);
  const blocks = extractBlocks(lines);
  const trips = blocks
    .map((block) => mapBlockToTrip(block))
    .filter((trip): trip is Trip => trip !== null);

  return trips.sort((a, b) => a.date.getTime() - b.date.getTime());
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
    /^---\s*Page \d+\s*---$/i.test(line) ||
    /^\d+\/\d+$/.test(line) ||
    /^https?:\/\//i.test(line) ||
    /Opal cards \| transportnsw\.info/i.test(line) ||
    /transportnsw\.info\/opal-view/i.test(line) ||
    /privacy|terms|refund policy|help/i.test(line)
  );
}

function extractBlocks(lines: string[]): NswTransactionBlock[] {
  const blocks: NswTransactionBlock[] = [];
  let currentDate: Date | null = null;
  let currentTime: string | null = null;
  let currentLines: string[] = [];

  const flush = () => {
    if (!currentDate || !currentTime || currentLines.length === 0) {
      currentTime = null;
      currentLines = [];
      return;
    }

    blocks.push({
      date: combineDateAndTime(currentDate, currentTime),
      time: currentTime,
      lines: [...currentLines],
    });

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
  return blocks;
}

function mapBlockToTrip(block: NswTransactionBlock): Trip | null {
  const amountIndex = block.lines.findIndex((line) => isAmountLine(line));
  if (amountIndex === -1) {
    return null;
  }

  const amount = parseAmount(block.lines[amountIndex]);
  const detailLines = block.lines.slice(0, amountIndex);
  const hasTapOffNotDetected = detailLines.some((line) => /tap off not detected/i.test(line));
  const locationLines = detailLines.filter((line) => !/tap off not detected/i.test(line));

  if (locationLines.length === 0) {
    return null;
  }

  const from = locationLines[0] ?? '';
  const to = locationLines.slice(1).join(' ').trim() || (hasTapOffNotDetected ? 'Unknown' : '');
  const isTopUp = amount > 0 && /top\s*up|auto\s*top/i.test(detailLines.join(' '));
  const transactionType = isTopUp
    ? /auto\s*top/i.test(detailLines.join(' '))
      ? 'AUTO_TOP_UP'
      : 'TOP_UP'
    : hasTapOffNotDetected
      ? 'FAILED_TOUCH_OFF'
      : 'TOUCH_ON';

  return {
    provider: 'nsw',
    paymentMedium: 'smartcard',
    date: block.date,
    touchOnTime: block.time,
    from,
    touchOffTime: null,
    to,
    fare: isTopUp ? 0 : Math.abs(amount) || 0,
    credit: amount > 0 ? amount : null,
    balance: 0,
    transactionType,
    isAnomaly: false,
    anomalyType: 'NONE',
    anomalyReason: '',
    potentialRefund: 0,
    rawData: [block.time, ...block.lines].join('\n'),
  };
}

function parseDateHeader(line: string): Date | null {
  const match = line.match(
    /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/,
  );

  if (!match) {
    return null;
  }

  const [, , day, month, year] = match;
  const monthIdx = MONTH_MAP[month];
  if (monthIdx === undefined) return null;

  return new Date(Number(year), monthIdx, Number(day));
}

function isTimeLine(line: string): boolean {
  return /^\d{1,2}:\d{2}$/.test(line);
}

function isAmountLine(line: string): boolean {
  return /^[+-]?\$\d+\.\d{2}$/.test(line);
}

function parseAmount(line: string): number {
  return Number.parseFloat(line.replace(/[$+]/g, ''));
}

function combineDateAndTime(date: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
}
