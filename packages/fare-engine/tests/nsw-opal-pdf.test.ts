import { describe, expect, it } from 'vitest';
import { parseNswOpalPdfText } from '../src/parsers/nsw-opal-pdf.js';

describe('parseNswOpalPdfText', () => {
  it('parses charged Opal trips and failed tap-offs in chronological order', () => {
    const text = `--- Page 3 ---
Wednesday 18 Mar 2026
https://transportnsw.info/opal-view
17:09
St Leonards
Town Hall
-$0.13
09:11
Botany Rd bf Grdnrs Rd
Unknown
Tap off not detected
-$3.30
3/4`;

    const trips = parseNswOpalPdfText(text);
    expect(trips).toHaveLength(2);
    expect(trips[0].touchOnTime).toBe('09:11');
    expect(trips[0].from).toBe('Botany Rd bf Grdnrs Rd');
    expect(trips[0].to).toBe('Unknown');
    expect(trips[0].transactionType).toBe('FAILED_TOUCH_OFF');
    expect(trips[0].fare).toBe(3.3);
    expect(trips[1].touchOnTime).toBe('17:09');
    expect(trips[1].from).toBe('St Leonards');
    expect(trips[1].to).toBe('Town Hall');
    expect(trips[1].fare).toBe(0.13);
  });
});
