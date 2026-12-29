import type { ContactlessPortalTripInput, PaymentMedium, TransportProvider } from '@fareclaim/fare-engine';

export interface QueuedClaimTrip {
  id: string;
  date: string;
  touchOnTime?: string | null;
  from: string;
  to: string;
  fare: number;
  potentialRefund: number;
  message: string;
  submitted?: boolean;
}

export interface ClaimQueueState {
  provider: TransportProvider;
  paymentMedium: PaymentMedium;
  trips: QueuedClaimTrip[];
  updatedAt: number;
}

export type ExtensionMessage =
  | { type: 'START_CLAIM_QUEUE'; payload: Omit<ClaimQueueState, 'updatedAt'> }
  | { type: 'GET_CLAIM_QUEUE' }
  | { type: 'MARK_TRIP_SUBMITTED'; tripId: string }
  | { type: 'CLEAR_CLAIM_QUEUE' }
  | { type: 'SCAN_PORTAL_DOM' }
  | { type: 'FILL_PORTAL_FORM'; trip: QueuedClaimTrip }
  | { type: 'EXPORT_REDACTED_DOM' };

export interface PortalScanResponse {
  ok: boolean;
  hostname: string;
  rows: ContactlessPortalTripInput[];
  error?: string;
}

export interface PortalFillResponse {
  ok: boolean;
  filledCount: number;
  note: string;
}
