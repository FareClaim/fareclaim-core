/**
 * Strict Zero-PII Snapshot Redactor.
 *
 * Strips card/PAN numbers, transit card serials (Go Card 16-digit, Opal 16-digit,
 * myki 15-digit, SmartRider 9-digit), emails, Australian phone numbers, and
 * labeled account holder names/addresses while preserving transit dates, times,
 * stop names, routes, and fares for safe opt-in bug reports or beta fixtures.
 */

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

// AU mobile (04xx xxx xxx / +61 4xx xxx xxx) and landlines (02/03/07/08 xxxx xxxx)
const AU_PHONE_RE = /(?:\+?61[\s-]?(?:\(0\))?[\s-]?|0)(?:4\d{2}|[2378]\d)\s?-?\d{3,4}\s?-?\d{3,4}\b/g;

// Payment PANs & 12-19 digit transit card serials (allowing spaces or hyphens)
const LONG_CARD_NUMBER_RE = /\b(?:\d[\s-]?){12,19}\b/g;

// Masked card suffixes like "•••• 1234", "**** 1234", "ending in 1234", "x1234"
const MASKED_CARD_RE = /(?:[•*xX]{4,}\s*\d{4}|\b(?:ending\s+in|last\s*4|card\s*ending)\s*[:#]?\s*\d{4})\b/gi;

// Labeled transit serials / account IDs (e.g. "Card Number: 016123456", "Account ID: 88219")
const LABELED_ID_RE =
  /\b(card\s*(?:number|no\.?|id|#)|smartrider\s*(?:number|no\.?|id)|opal\s*(?:number|no\.?)|myki\s*(?:number|no\.?)|go\s*card\s*(?:number|no\.?)|account\s*(?:number|no\.?|id)|customer\s*(?:number|id))\s*[:#-]?\s*[A-Z0-9\s-]{4,24}/gi;

// Labeled personal fields (Name, Holder, Address)
const LABELED_PERSON_RE =
  /\b(account\s*holder|card\s*holder|customer\s*name|full\s*name|name|address)\s*:\s*[^\r\n,;"{}]{2,80}/gi;

const SENSITIVE_JSON_KEY_RE =
  /^(?:card(?:number|no|id|pan|last4)?|pan|account(?:number|no|id|holder|name)?|customer(?:name|id|email|phone)?|holder(?:name)?|fullname|firstname|lastname|email|phone|mobile|address|street|postcode|suburb|token|auth|cookie|session)$/i;

export function redactText(input: string): string {
  let out = input;
  out = out.replace(EMAIL_RE, '[REDACTED_EMAIL]');
  out = out.replace(LABELED_PERSON_RE, '$1: [REDACTED_NAME]');
  out = out.replace(LABELED_ID_RE, '$1: [REDACTED_CARD]');
  out = out.replace(MASKED_CARD_RE, '[REDACTED_CARD]');
  out = out.replace(LONG_CARD_NUMBER_RE, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    return digitsOnly.length >= 12 && digitsOnly.length <= 19 ? '[REDACTED_CARD]' : match;
  });
  out = out.replace(AU_PHONE_RE, '[REDACTED_PHONE]');
  return out;
}

export function redactSnapshot<T>(input: T): T {
  if (typeof input === 'string') {
    return redactText(input) as T;
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactSnapshot(item)) as T;
  }

  if (input instanceof Date) {
    return new Date(input.getTime()) as T;
  }

  if (typeof input === 'object' && input !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const normalizedKey = key.replace(/[\s_-]/g, '');
      if (SENSITIVE_JSON_KEY_RE.test(normalizedKey)) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSnapshot(value);
      }
    }
    return result as T;
  }

  return input;
}
