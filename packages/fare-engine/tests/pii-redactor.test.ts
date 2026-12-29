import { describe, expect, it } from 'vitest';
import { redactSnapshot, redactText } from '../src/helpers/pii-redactor.js';

describe('pii-redactor', () => {
  it('strips PANs, transit card numbers, emails, AU phones, and names while preserving trip data', () => {
    const sample = [
      'Account Holder: Jane Citizen',
      'Email: jane.citizen@example.com.au',
      'Phone: +61 412 345 678',
      'Go Card Number: 0161 2345 6789 0123',
      'Card ending in 4242 (•••• 4242)',
      '12/Aug/2025,22:13 PM,Ann Street - Stop 11 (KGS),Unknown,Failed to touch Off,$ 2.50,,$ 13.46',
    ].join('\n');

    const redacted = redactText(sample);

    expect(redacted).not.toContain('Jane Citizen');
    expect(redacted).not.toContain('jane.citizen@example.com.au');
    expect(redacted).not.toContain('412 345 678');
    expect(redacted).not.toContain('0161 2345 6789 0123');
    expect(redacted).not.toContain('4242');

    // Transit data remains intact for debugging
    expect(redacted).toContain('12/Aug/2025,22:13 PM,Ann Street - Stop 11 (KGS)');
    expect(redacted).toContain('$ 2.50');
  });

  it('deep-redacts sensitive JSON keys in structured snapshots', () => {
    const snapshot = {
      provider: 'qld',
      cardNumber: '4111111111111111',
      customerName: 'Alex Commuter',
      email: 'alex@test.com',
      trips: [
        {
          date: '2026-12-20',
          from: 'Central Station',
          to: 'Unknown',
          fare: 2.5,
          rawNote: 'Contact 0411 222 333',
        },
      ],
    };

    const clean = redactSnapshot(snapshot);
    expect(clean.cardNumber).toBe('[REDACTED]');
    expect(clean.customerName).toBe('[REDACTED]');
    expect(clean.email).toBe('[REDACTED]');
    expect(clean.trips[0].from).toBe('Central Station');
    expect(clean.trips[0].fare).toBe(2.5);
    expect(clean.trips[0].rawNote).toBe('Contact [REDACTED_PHONE]');
  });
});
