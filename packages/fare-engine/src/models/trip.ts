export type TransportProvider =
  | 'qld'
  | 'nsw'
  | 'vic'
  | 'wa'
  | 'act'
  | 'tas'
  | 'nt'
  | 'sa'
  | 'unknown';

export type PaymentMedium = 'smartcard' | 'contactless';

export type ClaimEligibility = 'eligible' | 'expired' | 'review';

export type DiagramType =
  | 'missed_tap_off'
  | 'duplicate_charge'
  | 'missed_transfer'
  | 'other';

export type TransactionType =
  | 'TOUCH_ON'
  | 'TOUCH_ON_TRANSFER'
  | 'TOUCH_OFF'
  | 'TOP_UP'
  | 'AUTO_TOP_UP'
  | 'CANCEL'
  | 'FAILED_TOUCH_ON'
  | 'FAILED_TOUCH_OFF'
  | 'UNKNOWN';

export type AnomalyType =
  | 'FAILED_TOUCH_OFF'
  | 'FAILED_TOUCH_ON'
  | 'DUPLICATE_CHARGE'
  | 'EXCESSIVE_FARE'
  | 'CANCELLED_TRIP_CHARGED'
  | 'TRANSFER_NOT_APPLIED'
  | 'DEFAULT_FARE'
  | 'NONE';

export interface Trip {
  id?: string;
  provider: TransportProvider;
  paymentMedium?: PaymentMedium;
  date: Date;
  touchOnTime: string | null;
  from: string;
  touchOffTime: string | null;
  to: string;
  fare: number;
  credit: number | null;
  balance: number;
  transactionType: TransactionType;
  isAnomaly: boolean;
  anomalyType: AnomalyType;
  anomalyReason: string;
  potentialRefund: number;
  rawData: string;
  /** Route / service number when the statement has one (e.g. WA SmartRider: "910T"). */
  route?: string;
  /** Transport mode when available from contactless/portal data (e.g. "bus", "train", "ferry", "light_rail"). */
  mode?: string;
  /** The statement itself marks this trip as charged a default fare. */
  defaultFareCharged?: boolean;
  /** Claim eligibility after applying provider claim-window & review rules. */
  claimEligibility?: ClaimEligibility;
  /** Maximum claim window in days for this provider + payment medium (if applicable). */
  claimWindowDays?: number;
  /** Days elapsed since the trip date when evaluated. */
  daysSinceTrip?: number;
  /** Visual diagram type for Stage 2 Review. */
  diagramType?: DiagramType;
  /** Estimated normal fare used to compute potentialRefund, when available. */
  expectedFare?: number;
  /** True when potentialRefund is an upper-bound estimate rather than a fixed rule. */
  isRefundEstimate?: boolean;
  /** High-visibility callout text when claimEligibility === 'review'. */
  reviewCallout?: string;
}

export interface AnomalySummary {
  totalTrips: number;
  anomalyCount: number;
  eligibleCount: number;
  expiredCount: number;
  reviewCount: number;
  totalPotentialRefund: number;
  eligiblePotentialRefund: number;
  expiredPotentialRefund: number;
  anomaliesByType: Record<AnomalyType, number>;
}

export interface ScanResult {
  provider: TransportProvider;
  paymentMedium: PaymentMedium;
  trips: Trip[];
  summary: AnomalySummary;
  eligibleTrips: Trip[];
  expiredTrips: Trip[];
  reviewTrips: Trip[];
  parseWarnings: string[];
}
