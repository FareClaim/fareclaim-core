import { getProviderMetadata } from '../models/providers.js';
import { PaymentMedium, TransportProvider, Trip } from '../models/trip.js';

export function getCardLabel(
  provider: TransportProvider,
  paymentMedium: PaymentMedium = 'smartcard',
): string {
  if (paymentMedium === 'contactless') {
    return 'contactless card or phone';
  }
  const meta = getProviderMetadata(provider);
  return meta ? meta.smartcardName : 'transport card';
}

export function getOperatorLabel(provider: TransportProvider): string {
  const meta = getProviderMetadata(provider);
  return meta ? meta.operatorName : 'Translink';
}

export function buildTripMessage(trip: Trip): string {
  const date = trip.date.toLocaleDateString('en-AU', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const cardLabel = getCardLabel(trip.provider, trip.paymentMedium ?? 'smartcard');

  let message = `Hi, I'd like to request a fare adjustment for a trip paid with my ${cardLabel}. `;
  message += `On ${date}, I travelled from ${trip.from}`;

  if (
    trip.to &&
    trip.to !== 'Unknown' &&
    !trip.to.toLowerCase().includes('failed')
  ) {
    message += ` to ${trip.to}`;
  }
  message += `. `;

  if (trip.anomalyType === 'FAILED_TOUCH_OFF' || trip.anomalyType === 'DEFAULT_FARE') {
    message += `My tap-off was not registered, so I was charged a default fare of $${trip.fare.toFixed(2)} instead of the normal fare. `;
    message += `I completed the journey normally, so the reader appears not to have recorded my tap-off. `;
  } else if (trip.anomalyType === 'FAILED_TOUCH_ON') {
    message += `My tap-on was not registered, and I was charged $${trip.fare.toFixed(2)}. `;
  } else if (trip.anomalyType === 'DUPLICATE_CHARGE') {
    message += `I was charged twice ($${trip.fare.toFixed(2)}) for the same journey within a short window. `;
  } else if (trip.anomalyType === 'TRANSFER_NOT_APPLIED') {
    message += `My transfer discount was not applied, and I was charged $${trip.fare.toFixed(2)} on a connecting leg within 60 minutes. `;
  } else if (trip.anomalyType === 'CANCELLED_TRIP_CHARGED') {
    message += `This trip was cancelled, but I was still charged $${trip.fare.toFixed(2)}. `;
  }

  message += `Could you please review this trip and process the adjustment? Thank you.`;

  return message;
}

export function buildBulkInstructions(trips: readonly Trip[], totalPotentialRefund: number): string {
  if (trips.length === 0) {
    return 'No refundable trips found.';
  }

  const primaryProvider = trips[0].provider === 'unknown' ? 'qld' : trips[0].provider;
  const medium = trips[0].paymentMedium ?? 'smartcard';
  const cardLabel = getCardLabel(primaryProvider, medium);
  const operatorLabel = getOperatorLabel(primaryProvider);

  const lines: string[] = [
    '=== FareClaim Refund Summary ===',
    '',
    `Claimable trips: ${trips.length}`,
    `Estimated refund: $${totalPotentialRefund.toFixed(2)}`,
    '',
    `1. Open ${operatorLabel}'s refund or fare adjustment form.`,
    `2. Have your ${cardLabel} details ready.`,
    '3. Provide the trip details below:',
    '',
  ];

  for (const trip of trips) {
    lines.push(
      `Date: ${trip.date.toLocaleDateString('en-AU')}`,
      `From: ${trip.from}`,
      `To: ${trip.to || 'Unknown'}`,
      `Fare Charged: $${trip.fare.toFixed(2)}`,
      `Issue: ${trip.anomalyReason}`,
      `Estimated Refund: $${trip.potentialRefund.toFixed(2)}`,
      '---',
    );
  }

  lines.push('', 'Prepared locally on your device by FareClaim (https://fareclaim.app)');
  return lines.join('\n');
}
