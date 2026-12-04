import React from 'react';

export type TzProviderKey = 'airtel' | 'vodacom' | 'tigo' | 'halotel' | 'unknown';

export interface TzProviderInfo {
  key: TzProviderKey;
  name: string;
  brandName: string;
  swTitle: string;
  enTitle: string;
  brandColor: string;
  brandBg: string;
  brandBorder: string;
  badgeTextColor: string;
  ussdCode: string;
  prefixes: string[];
  sampleNumber: string;
  defaultPaybill: string;
  steps: {
    step: number;
    sw: string;
    en: string;
  }[];
}

export const TZ_PROVIDERS: Record<TzProviderKey, TzProviderInfo> = {
  airtel: {
    key: 'airtel',
    name: 'Airtel Money',
    brandName: 'Airtel',
    swTitle: 'Weka pesa ukitumia Airtel',
    enTitle: 'Deposit using Airtel Money',
    brandColor: '#E40000',
    brandBg: '#FFF0F0',
    brandBorder: '#FFB8B8',
    badgeTextColor: '#E40000',
    ussdCode: '*150*60#',
    prefixes: ['078', '079', '068', '069', '78', '79', '68', '69'],
    sampleNumber: '+255 780 470 905',
    defaultPaybill: '553311',
    steps: [
      { step: 1, sw: 'Piga *150*60# kwenye simu yako', en: 'Dial *150*60# on your mobile phone' },
      { step: 2, sw: 'Chagua 5 (Lipa Bili / Lipa kwa Simu)', en: 'Select 5 (Pay Bill / Merchant)' },
      { step: 3, sw: 'Chagua 1 (Weka Namba ya Kampuni) -> Ingiza 553311', en: 'Enter Business No: 553311' },
      { step: 4, sw: 'Ingiza namba ya kumbukumbu na kiasi kisha weka PIN kuthibitisha', en: 'Enter your Reference code, amount and Airtel PIN' },
    ],
  },
  vodacom: {
    key: 'vodacom',
    name: 'Vodacom M-Pesa',
    brandName: 'Vodacom',
    swTitle: 'Weka pesa ukitumia Vodacom M-Pesa',
    enTitle: 'Deposit using Vodacom M-Pesa',
    brandColor: '#E60000',
    brandBg: '#FFF0F0',
    brandBorder: '#FFB8B8',
    badgeTextColor: '#E60000',
    ussdCode: '*150*00#',
    prefixes: ['074', '075', '076', '74', '75', '76'],
    sampleNumber: '+255 754 123 456',
    defaultPaybill: '553311',
    steps: [
      { step: 1, sw: 'Piga *150*00# kwenye simu yako ya Vodacom', en: 'Dial *150*00# on your phone' },
      { step: 2, sw: 'Chagua 4 (Lipa kwa M-Pesa)', en: 'Select 4 (Pay by M-Pesa)' },
      { step: 3, sw: 'Chagua 4 (Weka Namba ya Kampuni) -> Ingiza 553311', en: 'Enter Business No: 553311' },
      { step: 4, sw: 'Weka namba ya kumbukumbu, kiasi na PIN ya M-Pesa', en: 'Enter Reference code, amount and your M-Pesa PIN' },
    ],
  },
  tigo: {
    key: 'tigo',
    name: 'Tigo Pesa',
    brandName: 'Tigo',
    swTitle: 'Weka pesa ukitumia Tigo Pesa',
    enTitle: 'Deposit using Tigo Pesa',
    brandColor: '#00377B',
    brandBg: '#EEF4FF',
    brandBorder: '#A5C4F7',
    badgeTextColor: '#00377B',
    ussdCode: '*150*01#',
    prefixes: ['071', '065', '067', '077', '71', '65', '67', '77'],
    sampleNumber: '+255 715 889 900',
    defaultPaybill: '553311',
    steps: [
      { step: 1, sw: 'Piga *150*01# kwenye simu yako ya Tigo', en: 'Dial *150*01# on your mobile phone' },
      { step: 2, sw: 'Chagua 4 (Lipa Bili)', en: 'Select 4 (Pay Bill)' },
      { step: 3, sw: 'Chagua 3 (Ingiza Namba ya Kampuni) -> Ingiza 553311', en: 'Enter Business No: 553311' },
      { step: 4, sw: 'Ingiza namba ya kumbukumbu na thibitisha kwa PIN', en: 'Enter your Reference code and confirm with PIN' },
    ],
  },
  halotel: {
    key: 'halotel',
    name: 'Halopesa',
    brandName: 'Halotel',
    swTitle: 'Weka pesa ukitumia Halopesa',
    enTitle: 'Deposit using Halopesa',
    brandColor: '#FF6600',
    brandBg: '#FFF5EB',
    brandBorder: '#FFD1A4',
    badgeTextColor: '#D95200',
    ussdCode: '*150*88#',
    prefixes: ['062', '061', '62', '61'],
    sampleNumber: '+255 621 345 678',
    defaultPaybill: '553311',
    steps: [
      { step: 1, sw: 'Piga *150*88# kwenye simu yako ya Halotel', en: 'Dial *150*88# on your phone' },
      { step: 2, sw: 'Chagua 4 (Lipa Bili)', en: 'Select 4 (Pay Bill)' },
      { step: 3, sw: 'Weka namba ya kampuni: 553311', en: 'Enter Business No: 553311' },
      { step: 4, sw: 'Ingiza namba ya kumbukumbu, kiasi na thibitisha kwa PIN', en: 'Enter Reference code, amount and PIN' },
    ],
  },
  unknown: {
    key: 'unknown',
    name: 'Mtandao wa Simu',
    brandName: 'Mtandao',
    swTitle: 'Weka pesa ukitumia Simu',
    enTitle: 'Deposit via Mobile Money',
    brandColor: '#497B00',
    brandBg: '#F0FDF4',
    brandBorder: '#86EFAC',
    badgeTextColor: '#15803D',
    ussdCode: '*150*00#',
    prefixes: [],
    sampleNumber: '+255 700 000 000',
    defaultPaybill: '553311',
    steps: [
      { step: 1, sw: 'Piga menu ya pesa ya mtandao wako', en: 'Dial your network mobile money menu' },
      { step: 2, sw: 'Chagua Lipa Bili / Namba ya Kampuni (553311)', en: 'Select Pay Bill / Business No (553311)' },
      { step: 3, sw: 'Ingiza namba ya kumbukumbu', en: 'Enter Reference code' },
      { step: 4, sw: 'Weka kiasi na uthibitishe kwa PIN', en: 'Enter amount and confirm with PIN' },
    ],
  },
};

/**
 * Normalizes input digits to check Tanzanian phone operator
 */
export function normalizeTzPhone(raw: string): string {
  if (!raw) return '';
  return raw.replace(/[^0-9+]/g, '');
}

/**
 * Extracts pure local phone representation without country code
 * e.g. "+255 780470905" -> "780470905"
 * e.g. "0780470905" -> "780470905"
 */
export function getLocalTzDigits(raw: string): string {
  let cleaned = raw.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('255')) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.slice(1);
  }
  return cleaned;
}

/**
 * Formats phone nicely as +255 780 470 905
 */
export function formatTzDisplayNumber(raw: string): string {
  const digits = getLocalTzDigits(raw);
  if (!digits) return raw || '+255 ';
  const part1 = digits.slice(0, 3);
  const part2 = digits.slice(3, 6);
  const part3 = digits.slice(6, 9);
  const rest = digits.slice(9);

  let formatted = `+255 ${part1}`;
  if (part2) formatted += ` ${part2}`;
  if (part3) formatted += ` ${part3}`;
  if (rest) formatted += ` ${rest}`;
  return formatted;
}

/**
 * Auto-detects Tanzania telecom provider based on phone number digits
 */
export function detectTzProvider(phone: string): TzProviderInfo {
  const local = getLocalTzDigits(phone);
  if (!local || local.length < 2) {
    return TZ_PROVIDERS.unknown;
  }

  const prefix2 = local.slice(0, 2);

  // Check Airtel: 78, 79, 68, 69
  if (['78', '79', '68', '69'].includes(prefix2)) {
    return TZ_PROVIDERS.airtel;
  }

  // Check Vodacom: 74, 75, 76
  if (['74', '75', '76'].includes(prefix2)) {
    return TZ_PROVIDERS.vodacom;
  }

  // Check Tigo / Yas: 71, 65, 67, 77
  if (['71', '65', '67', '77'].includes(prefix2)) {
    return TZ_PROVIDERS.tigo;
  }

  // Check Halotel: 62, 61
  if (['62', '61'].includes(prefix2)) {
    return TZ_PROVIDERS.halotel;
  }

  return TZ_PROVIDERS.unknown;
}
