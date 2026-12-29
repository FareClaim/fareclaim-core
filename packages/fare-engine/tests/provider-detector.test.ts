import { describe, expect, it } from 'vitest';
import {
  detectProviderFromHostname,
  detectProviderFromText,
} from '../src/parsers/provider-detector.js';

describe('provider-detector', () => {
  it('detects QLD Go Card CSV by header', () => {
    const csv = ' Date,Time,From,Time,To,Fare,Credit,Balance\n06/Aug/2025,11:54 AM,A,11:58 AM,B,$0.50,,$10.00';
    expect(detectProviderFromText(csv, 'Travel_history.csv')).toBe('qld');
  });

  it('rejects unrelated CSV files as unknown instead of blindly assuming QLD', () => {
    const bankCsv = 'Date,Description,Debit,Credit,Balance\n2026-01-01,Woolworths,42.50,,500.00';
    expect(detectProviderFromText(bankCsv, 'bank_statement.csv')).toBe('unknown');
  });

  it('detects NSW Opal PDF', () => {
    expect(detectProviderFromText('Opal cards | transportnsw.info\nWednesday 18 Mar 2026', 'opal.pdf')).toBe('nsw');
  });

  it('detects WA SmartRider CSV and PDF', () => {
    const waHeader = 'Date,Time,Action,Location,Service,Bus Number,Zone,Amount,Balance,Notes\n';
    expect(detectProviderFromText(waHeader, 'history.csv')).toBe('wa');
    expect(detectProviderFromText('Transperth SmartRider Travel History', 'wa.pdf')).toBe('wa');
  });

  it('detects VIC myki PDF', () => {
    expect(detectProviderFromText('Manage your myki account online\ntransport.vic.gov.au', 'myki.pdf')).toBe('vic');
  });

  it('resolves Chrome Side Panel portal hostnames accurately', () => {
    expect(detectProviderFromHostname('ticketing.translink.com.au')).toEqual({
      provider: 'qld',
      paymentMedium: 'contactless',
    });
    expect(detectProviderFromHostname('gocard.translink.com.au')).toEqual({
      provider: 'qld',
      paymentMedium: 'smartcard',
    });
    expect(detectProviderFromHostname('https://transperth.cloudfare.au/card-login')).toEqual({
      provider: 'wa',
      paymentMedium: 'contactless',
    });
    expect(detectProviderFromHostname('transportnsw.info')).toEqual({
      provider: 'nsw',
      paymentMedium: 'smartcard',
    });
    expect(detectProviderFromHostname('example.com')).toBeNull();
  });
});
