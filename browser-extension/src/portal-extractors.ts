import type { ContactlessPortalTripInput } from '@fareclaim/fare-engine';

const DATE_RE = /(\d{1,2}\/[A-Za-z]{3}\/\d{4}|\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/;
const TIME_RE = /(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i;
const FARE_RE = /([+-]?\s*\$\s*\d+\.\d{2})/;

/**
 * Extracts rendered trip rows from an official transit portal table or list DOM.
 * Strictly ignores <input>, <form>, password, and card-number fields so no credentials
 * or payment numbers are ever touched.
 */
export function extractPortalTripsFromDocument(doc: Document): ContactlessPortalTripInput[] {
  const rows: ContactlessPortalTripInput[] = [];
  const tableRows = Array.from(doc.querySelectorAll('table tbody tr, [role="row"]'));

  for (const tr of tableRows) {
    // Never read rows containing interactive credential/card inputs
    if (tr.querySelector('input[type="password"], input[autocomplete*="cc-"]')) {
      continue;
    }

    const cells = Array.from(tr.querySelectorAll('td, [role="cell"]'))
      .map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    if (cells.length < 3) continue;

    const parsed = parseCellGroup(cells);
    if (parsed) {
      rows.push(parsed);
    }
  }

  return rows;
}

function parseCellGroup(cells: string[]): ContactlessPortalTripInput | null {
  const joined = cells.join(' | ');
  const dateMatch = joined.match(DATE_RE);
  const fareMatch = [...cells].reverse().find((c) => FARE_RE.test(c))?.match(FARE_RE);

  if (!dateMatch || !fareMatch) {
    return null;
  }

  const timeMatches = cells.filter((c) => TIME_RE.test(c) && !DATE_RE.test(c));
  const touchOnTime = timeMatches[0]?.match(TIME_RE)?.[1] ?? null;
  const touchOffTime = timeMatches[1]?.match(TIME_RE)?.[1] ?? null;

  const textCells = cells.filter(
    (c) => !DATE_RE.test(c) && !TIME_RE.test(c) && !FARE_RE.test(c),
  );

  const from = textCells[0] ?? 'Unknown';
  const to = textCells[1] ?? '';
  const status = textCells.slice(2).join(' ').trim() || undefined;

  return {
    date: dateMatch[1],
    touchOnTime,
    touchOffTime,
    from,
    to,
    fare: fareMatch[1].replace(/\s/g, ''),
    status,
    raw: cells,
  };
}
