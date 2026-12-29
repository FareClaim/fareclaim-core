import { describe, expect, it } from 'vitest';
import { parseQldGoCardCsv } from '../src/parsers/qld-gocard-csv.js';

describe('parseQldGoCardCsv', () => {
  it('parses standard Go Card CSV with leading spaces in header', () => {
    const csv = ` Date,Time,From,Time,To,Fare,Credit,Balance
06/Aug/2025,11:54 AM,Tenth Avenue - 26,11:58 AM,Uni of Qld Arrival Stop,$ 0.50,,$ 19.46`;

    const trips = parseQldGoCardCsv(csv);
    expect(trips).toHaveLength(1);
    expect(trips[0].date.getFullYear()).toBe(2025);
    expect(trips[0].date.getMonth()).toBe(7);
    expect(trips[0].date.getDate()).toBe(6);
    expect(trips[0].from).toBe('Tenth Avenue - 26');
    expect(trips[0].to).toBe('Uni of Qld Arrival Stop');
    expect(trips[0].fare).toBe(0.5);
    expect(trips[0].balance).toBe(19.46);
    expect(trips[0].touchOffTime).toBe('11:58 AM');
  });

  it('does not roll 24-hour PM times into the next day', () => {
    const csv = `Date,Time,From,Time,To,Fare,Credit,Balance
06/Aug/2025,19:52 PM,UQ Chancellors Place - Stop A,19:58 PM,Tenth Avenue - 26,$ 0.50,,$ 18.96`;

    const trips = parseQldGoCardCsv(csv);
    expect(trips).toHaveLength(1);
    expect(trips[0].date.getDate()).toBe(6);
    expect(trips[0].date.getHours()).toBe(19);
    expect(trips[0].date.getMinutes()).toBe(52);
  });

  it('deduplicates repeated identical rows from overlapping exports', () => {
    const csv = `Date,Time,From,Time,To,Fare,Credit,Balance
12/Aug/2025,22:13 PM,Ann Street - Stop 11 (KGS),Unknown,Failed to touch Off,$ 2.50,,$ 13.46
12/Aug/2025,22:13 PM,Ann Street - Stop 11 (KGS),Unknown,Failed to touch Off,$ 2.50,,$ 13.46
19/Aug/2025,20:29 PM,Hawken Village - 30,Unknown,Failed to touch Off,$ 2.50,,$ 10.46`;

    const trips = parseQldGoCardCsv(csv);
    expect(trips).toHaveLength(2);
    expect(trips[0].transactionType).toBe('FAILED_TOUCH_OFF');
    expect(trips[0].date.getDate()).toBe(12);
    expect(trips[1].date.getDate()).toBe(19);
  });

  it('skips rows with unparseable dates and detects auto top-ups & transfers', () => {
    const csv = `Date,Time,From,Time,To,Fare,Credit,Balance
invalid-date,10:00 AM,Station A,10:30 AM,Station B,$ 2.00,,$ 50.00
05/Sep/2025,17:18 PM,Auto top up(Tenth Avenue - 26),,,,$ 20.00,$ 24.96
17/Sep/2025,19:42 PM,Hawken Village - 30 (Touch on Transfer),19:43 PM,Tenth Avenue - 26,$ 0.00,,$ 21.96`;

    const trips = parseQldGoCardCsv(csv);
    expect(trips).toHaveLength(2);
    expect(trips[0].transactionType).toBe('AUTO_TOP_UP');
    expect(trips[0].credit).toBe(20);
    expect(trips[1].transactionType).toBe('TOUCH_ON_TRANSFER');
    expect(trips[1].fare).toBe(0);
  });
});
