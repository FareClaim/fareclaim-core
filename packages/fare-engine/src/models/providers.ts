import { PaymentMedium, TransportProvider } from './trip.js';

export type RolloutStatus = 'live' | 'beta' | 'coming_soon' | 'not_applicable';

export interface ProviderMetadata {
  id: Exclude<TransportProvider, 'unknown'>;
  stateCode: string;
  stateName: string;
  smartcardName: string;
  operatorName: string;
  rolloutStatus: RolloutStatus;
  supportsContactless: boolean;
  smartcardClaimWindowDays: number | null;
  contactlessClaimWindowDays: number | null;
  smartcardPortalHostnames: readonly string[];
  contactlessPortalHostnames: readonly string[];
  officialSmartcardClaimUrl: string;
  officialContactlessClaimUrl: string | null;
  note?: string;
}

export const PROVIDERS: Record<Exclude<TransportProvider, 'unknown'>, ProviderMetadata> = {
  qld: {
    id: 'qld',
    stateCode: 'QLD',
    stateName: 'Queensland',
    smartcardName: 'go card',
    operatorName: 'Translink',
    rolloutStatus: 'live',
    supportsContactless: true,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: 90,
    smartcardPortalHostnames: ['gocard.translink.com.au'],
    contactlessPortalHostnames: ['ticketing.translink.com.au'],
    officialSmartcardClaimUrl: 'https://translink.com.au/contact-us/feedback-and-enquiries',
    officialContactlessClaimUrl: 'https://ticketing.translink.com.au/',
  },
  nsw: {
    id: 'nsw',
    stateCode: 'NSW',
    stateName: 'New South Wales',
    smartcardName: 'Opal',
    operatorName: 'Transport for NSW',
    rolloutStatus: 'live',
    supportsContactless: true,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: 80,
    smartcardPortalHostnames: ['transportnsw.info', 'www.opal.com.au', 'opal.com.au'],
    contactlessPortalHostnames: ['transportnsw.info'],
    officialSmartcardClaimUrl: 'https://www.opal.com.au/en/about-opal/login',
    officialContactlessClaimUrl: 'https://transportnsw.info/tickets-opal/opal/contactless-payments',
  },
  vic: {
    id: 'vic',
    stateCode: 'VIC',
    stateName: 'Victoria',
    smartcardName: 'myki',
    operatorName: 'Transport Victoria',
    rolloutStatus: 'beta',
    supportsContactless: false,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: null,
    smartcardPortalHostnames: ['transport.vic.gov.au', 'www.ptv.vic.gov.au'],
    contactlessPortalHostnames: [],
    officialSmartcardClaimUrl: 'https://transport.vic.gov.au/contact-us/public-transport-enquiries',
    officialContactlessClaimUrl: null,
  },
  wa: {
    id: 'wa',
    stateCode: 'WA',
    stateName: 'Western Australia',
    smartcardName: 'SmartRider',
    operatorName: 'Transperth',
    rolloutStatus: 'beta',
    supportsContactless: true,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: 35,
    smartcardPortalHostnames: ['smartrider.transperth.wa.gov.au', 'www.transperth.wa.gov.au'],
    contactlessPortalHostnames: ['transperth.cloudfare.au'],
    officialSmartcardClaimUrl: 'https://www.transperth.wa.gov.au/contact-us',
    officialContactlessClaimUrl: 'https://transperth.cloudfare.au/card-login',
  },
  act: {
    id: 'act',
    stateCode: 'ACT',
    stateName: 'Australian Capital Territory',
    smartcardName: 'MyWay+',
    operatorName: 'Transport Canberra',
    rolloutStatus: 'coming_soon',
    supportsContactless: true,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: 90,
    smartcardPortalHostnames: ['mywayplus.transport.act.gov.au'],
    contactlessPortalHostnames: ['mywayplus.transport.act.gov.au'],
    officialSmartcardClaimUrl: 'https://www.transport.act.gov.au/contact-us',
    officialContactlessClaimUrl: 'https://mywayplus.transport.act.gov.au/',
  },
  tas: {
    id: 'tas',
    stateCode: 'TAS',
    stateName: 'Tasmania',
    smartcardName: 'Greencard',
    operatorName: 'Metro Tasmania',
    rolloutStatus: 'coming_soon',
    supportsContactless: false,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: null,
    smartcardPortalHostnames: ['www.metrotas.com.au'],
    contactlessPortalHostnames: [],
    officialSmartcardClaimUrl: 'https://www.metrotas.com.au/contact/',
    officialContactlessClaimUrl: null,
  },
  nt: {
    id: 'nt',
    stateCode: 'NT',
    stateName: 'Northern Territory',
    smartcardName: 'Tap & Ride',
    operatorName: 'NT Public Transport',
    rolloutStatus: 'coming_soon',
    supportsContactless: true,
    smartcardClaimWindowDays: 90,
    contactlessClaimWindowDays: 90,
    smartcardPortalHostnames: [],
    contactlessPortalHostnames: [],
    officialSmartcardClaimUrl: 'https://nt.gov.au/driving/public-transport-cycling',
    officialContactlessClaimUrl: null,
  },
  sa: {
    id: 'sa',
    stateCode: 'SA',
    stateName: 'South Australia',
    smartcardName: 'metroCARD',
    operatorName: 'Adelaide Metro',
    rolloutStatus: 'not_applicable',
    supportsContactless: true,
    smartcardClaimWindowDays: null,
    contactlessClaimWindowDays: null,
    smartcardPortalHostnames: ['www.adelaidemetro.com.au'],
    contactlessPortalHostnames: [],
    officialSmartcardClaimUrl: 'https://www.adelaidemetro.com.au/about-us/contact',
    officialContactlessClaimUrl: null,
    note: 'Adelaide Metro uses tap-on-only flat 2-hour fares, so missed tap-off penalty fares do not occur.',
  },
};

export function getClaimWindowDays(
  provider: TransportProvider,
  paymentMedium: PaymentMedium = 'smartcard',
): number | null {
  if (provider === 'unknown') return null;
  const meta = PROVIDERS[provider];
  return paymentMedium === 'contactless'
    ? meta.contactlessClaimWindowDays
    : meta.smartcardClaimWindowDays;
}

export function getProviderMetadata(
  provider: TransportProvider,
): ProviderMetadata | null {
  if (provider === 'unknown') return null;
  return PROVIDERS[provider];
}
