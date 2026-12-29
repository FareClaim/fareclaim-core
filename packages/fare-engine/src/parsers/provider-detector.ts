import { PaymentMedium, TransportProvider } from '../models/trip.js';
import { PROVIDERS } from '../models/providers.js';
import { isWaSmartRiderHeader } from './wa-smartrider.js';

const QLD_GOCARD_HEADER_TOKENS = ['date', 'time', 'from', 'to', 'fare'];

export function isQldGoCardHeader(headerLine: string): boolean {
  const columns = headerLine
    .toLowerCase()
    .split(/[,;\t]/)
    .map((column) => column.replace(/["']/g, '').trim());
  const hasFrom = columns.includes('from') || columns.includes('station_stop');
  return (
    hasFrom &&
    QLD_GOCARD_HEADER_TOKENS.filter((t) => t !== 'from').every((col) =>
      columns.includes(col),
    )
  );
}

export function detectProviderFromText(text: string, fileName: string): TransportProvider {
  const normalizedText = text.toLowerCase();
  const normalizedFileName = fileName.toLowerCase();
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';

  if (
    normalizedText.includes('smartrider') ||
    normalizedText.includes('transperth') ||
    (normalizedFileName.endsWith('.csv') && isWaSmartRiderHeader(firstLine))
  ) {
    return 'wa';
  }

  if (
    normalizedText.includes('opal cards') ||
    normalizedText.includes('transportnsw.info') ||
    normalizedText.includes('opal.com.au')
  ) {
    return 'nsw';
  }

  if (
    normalizedText.includes('manage your myki account online') ||
    normalizedText.includes('transport.vic.gov.au') ||
    normalizedText.includes('myki')
  ) {
    return 'vic';
  }

  if (
    normalizedText.includes('translink') ||
    normalizedText.includes('go card') ||
    (normalizedFileName.endsWith('.csv') && isQldGoCardHeader(firstLine))
  ) {
    return 'qld';
  }

  return 'unknown';
}

export interface HostnameDetectionResult {
  provider: TransportProvider;
  paymentMedium: PaymentMedium;
}

/**
 * Resolves a portal hostname (e.g. from Chrome Side Panel activeTab URL)
 * to the corresponding Australian state provider and payment medium.
 */
export function detectProviderFromHostname(hostname: string): HostnameDetectionResult | null {
  const normalized = hostname.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!normalized) return null;

  for (const meta of Object.values(PROVIDERS)) {
    if (meta.contactlessPortalHostnames.includes(normalized)) {
      // Note: transportnsw.info serves both Opal and Contactless; default contactless when matched explicitly on contactless-only hosts
      const isAlsoSmartcard = meta.smartcardPortalHostnames.includes(normalized);
      return {
        provider: meta.id,
        paymentMedium: isAlsoSmartcard ? 'smartcard' : 'contactless',
      };
    }
    if (meta.smartcardPortalHostnames.includes(normalized)) {
      return {
        provider: meta.id,
        paymentMedium: 'smartcard',
      };
    }
  }

  return null;
}
