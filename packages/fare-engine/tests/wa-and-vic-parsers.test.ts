import { describe, expect, it } from 'vitest';
import { parseVicMykiPdfText } from '../src/parsers/vic-myki-pdf.js';
import { parseWaSmartRiderCsv, parseWaSmartRiderPdfText } from '../src/parsers/wa-smartrider.js';

describe('WA SmartRider parsers', () => {
  it('pairs SmartRider CSV tag-on and tag-off rows and detects synthetic default fare', () => {
    const csv = `Date,Time,Action,Location,Service,Bus Number,Zone,Amount,Balance,Notes
2026-03-25,14:51:01,Normal TAG OFF,Perth Busport,910T,3478,0,-3.50,14.05,Default Fare
2026-03-25,14:51:01,Synthetic TAG ON,FRMNTL S11,910T,3478,0,0.00,17.55,Default Fare`;

    const trips = parseWaSmartRiderCsv(csv);
    expect(trips).toHaveLength(1);
    expect(trips[0].transactionType).toBe('FAILED_TOUCH_ON');
    expect(trips[0].fare).toBe(3.5);
    expect(trips[0].defaultFareCharged).toBe(true);
    expect(trips[0].route).toBe('910T');
  });

  it('parses inline SmartRider PDF rows', () => {
    const pdfText = `--- Page 1 ---
2026-03-25 08:00:00 Normal TAG ON CHRLS a Hilda 386T 1234 1 0.00 20.00 Initial Boarding
2026-03-25 08:32:00 Normal TAG OFF Perth Busport 386T 1234 1 -2.80 17.20`;

    const trips = parseWaSmartRiderPdfText(pdfText);
    expect(trips).toHaveLength(1);
    expect(trips[0].from).toBe('CHRLS a Hilda');
    expect(trips[0].to).toBe('Perth Busport');
    expect(trips[0].fare).toBe(2.8);
  });
});

describe('VIC myki PDF parser', () => {
  it('reconstructs touch-on + touch-off pairs and unmatched touch-ons', () => {
    const text = `Manage your myki account online
Wednesday 18 Mar 2026
8:10 am
Touch on
Flinders Street Station
-
$20.00
8:35 am
Touch off
Richmond Station
- $5.30
$14.70
5:15 pm
Touch on
Richmond Station
-
$14.70`;

    const trips = parseVicMykiPdfText(text);
    expect(trips).toHaveLength(2);
    expect(trips[0].from).toBe('Flinders Street Station');
    expect(trips[0].to).toBe('Richmond Station');
    expect(trips[0].fare).toBe(5.3);
    expect(trips[1].transactionType).toBe('FAILED_TOUCH_OFF');
  });
});
