import { PaymentMedium, TransportProvider, Trip } from '../models/trip.js';

export interface ContactlessPortalTripInput {
  /** ISO date string (YYYY-MM-DD), DD/MM/YYYY, or Date instance. */
  date: string | Date;
  touchOnTime?: string | null;
  touchOffTime?: string | null;
  from: string;
  to?: string | null;
  fare: number | string;
  route?: string | null;
  mode?: string | null;
  status?: string | null;
  defaultFareCharged?: boolean;
  raw?: unknown;
}

export interface StatementSourceAdapter<TRaw = unknown> {
  readonly id: string;
  readonly provider: Exclude<TransportProvider, 'unknown'>;
  readonly paymentMedium: PaymentMedium;
  readonly hostnames: readonly string[];
  canParse(input: unknown): input is TRaw;
  parse(input: TRaw): Trip[];
}
