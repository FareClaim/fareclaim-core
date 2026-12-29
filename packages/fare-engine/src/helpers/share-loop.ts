import { getProviderMetadata } from '../models/providers.js';
import { TransportProvider, Trip } from '../models/trip.js';

/**
 * Privacy-safe helpers for the FareClaim PLG share loop.
 * Never reads station names, card numbers, or trip dates into share text.
 */
export const SHARE_ORIGIN = 'https://fareclaim.app';

/** Below this amount, prompt users to refer a commuter rather than sharing a small dollar card. */
export const SHARE_CARD_MIN_AMOUNT = 5;

/** ~6 months. Shorter histories get the "export your full history" nudge. */
export const FULL_HISTORY_DAYS = 183;

/** Go Card's portal only goes back 6 months, so use a looser threshold to avoid nagging. */
export const FULL_HISTORY_DAYS_QLD = 150;

const BUCKET_STEPS = [1000, 500, 250, 100, 50, 25, 10] as const;

export function amountBucket(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0';
  if (amount < 10) return 'under-10';
  for (const step of BUCKET_STEPS) {
    if (amount >= step) return step === 1000 ? '1000-plus' : String(step);
  }
  return 'under-10';
}

export function shareCampaign(amount: number): string {
  return `found-${amountBucket(amount)}`;
}

export function shareLink(amount: number): string {
  return `${SHARE_ORIGIN}/?ref=share&utm_source=share&utm_campaign=${shareCampaign(amount)}`;
}

export function formatAmount(amount: number): string {
  return `$${Math.max(amount, 0).toFixed(2)}`;
}

export function networkLabel(provider?: TransportProvider): string {
  if (!provider || provider === 'unknown') return 'transport card';
  return getProviderMetadata(provider)?.smartcardName ?? 'transport card';
}

export type ShareMode = 'found' | 'refer';

export function shareMode(amount: number): ShareMode {
  return amount >= SHARE_CARD_MIN_AMOUNT ? 'found' : 'refer';
}

export function referShareText(provider?: TransportProvider): string {
  const card = networkLabel(provider);
  return (
    `Ride with ${card} or tap your card every week? Missed tap-offs and unapplied transfers silently trigger default fares, and most commuters never claim them back. ` +
    `FareClaim checks your trip history for free on your own device in under 2 minutes:`
  );
}

export function facebookShareUrl(link: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
}

export function xShareUrl(text: string, link: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`;
}

export function whatsappShareUrl(text: string, link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`;
}

export function historySpanDays(trips: readonly Pick<Trip, 'date'>[]): number {
  let min = Infinity;
  let max = -Infinity;
  for (const trip of trips) {
    const time = trip.date instanceof Date ? trip.date.getTime() : new Date(trip.date).getTime();
    if (!Number.isFinite(time)) continue;
    if (time < min) min = time;
    if (time > max) max = time;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
  return Math.round((max - min) / 86_400_000);
}

export function needsLongerHistory(spanDays: number, provider?: TransportProvider): boolean {
  const bar = provider === 'qld' ? FULL_HISTORY_DAYS_QLD : FULL_HISTORY_DAYS;
  return spanDays < bar;
}

export function maxHistoryHint(provider?: TransportProvider): string {
  switch (provider) {
    case 'nsw':
      return 'Opal lets you view up to 18 months of travel history (online claims cover the last 90 days, or 80 days for contactless).';
    case 'qld':
      return 'The go card site goes back up to six months, so set the calendar to the widest date range before exporting.';
    case 'vic':
      return 'Pick the widest date range myki allows before exporting your travel history.';
    case 'wa':
      return 'Pick the widest date range SmartRider My Account allows before exporting your travel history.';
    default:
      return 'Pick the widest date range your transport portal allows before exporting your history.';
  }
}
