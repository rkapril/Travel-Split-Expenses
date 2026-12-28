/** Bump when deploying so clients refresh cached JS (crew sync fixes, etc.). */
export const ROAMLEDGER_BUILD = 47;

export const DB_NAME = 'roamledger-local';
export const DB_VERSION = 1;
export const STORAGE_ACTIVE_TRIP = 'roamledger-active-trip';

export const currencies = [
  'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CAD', 'AUD', 'NZD', 'CHF', 'SGD', 'INR', 'KRW',
  'MXN', 'BRL', 'THB', 'IDR', 'TWD', 'HKD', 'MOP', 'MYR', 'PHP', 'VND', 'AED', 'ZAR',
  'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'TRY', 'ARS', 'KHR', 'LAK', 'EGP',
];

export const catIcon = {
  Food: '🍽',
  Transport: '🚆',
  Stay: '🛏',
  Activities: '🎟',
  Shopping: '🛍',
  Other: '🧾',
};

/** @type {[string, string[]][]} */
export const destinationCurrencyMap = [
  ['CNY', ['beijing', 'shanghai', 'shenzhen', 'chengdu']],
  ['JPY', ['japan', 'tokyo', 'kyoto', 'osaka', 'hokkaido']],
  ['KRW', ['south korea', 'korea', 'seoul', 'busan']],
  ['TWD', ['taiwan', 'taipei']],
  ['THB', ['thailand', 'bangkok', 'phuket', 'chiang mai']],
  ['SGD', ['singapore']],
  ['MYR', ['malaysia', 'kuala lumpur', 'penang']],
  ['IDR', ['indonesia', 'bali', 'jakarta']],
  ['PHP', ['philippines', 'manila', 'cebu']],
  ['INR', ['india', 'new delhi', 'mumbai', 'delhi']],
  ['VND', ['vietnam', 'hanoi', 'ho chi minh city', 'saigon']],
  ['HKD', ['hong kong']],
  ['MOP', ['macau', 'macao']],
  ['AUD', ['australia', 'sydney', 'melbourne', 'brisbane']],
  ['NZD', ['new zealand', 'auckland', 'wellington']],
  ['USD', ['united states', 'usa', 'u s a', 'new york', 'los angeles', 'san francisco']],
  ['CAD', ['canada', 'toronto', 'vancouver', 'montreal']],
  ['MXN', ['mexico', 'mexico city', 'cancun']],
  ['GBP', ['united kingdom', 'uk', 'britain', 'england', 'scotland', 'wales', 'london', 'edinburgh']],
  ['EUR', ['france', 'paris', 'germany', 'berlin', 'italy', 'rome', 'spain', 'madrid', 'portugal', 'lisbon', 'netherlands', 'amsterdam', 'ireland', 'dublin', 'belgium', 'brussels', 'austria', 'vienna', 'finland', 'helsinki', 'greece', 'athens', 'croatia', 'zagreb', 'bulgaria', 'sofia', 'cyprus', 'estonia', 'latvia', 'lithuania', 'luxembourg', 'malta', 'slovakia', 'slovenia']],
  ['CHF', ['switzerland', 'zurich', 'geneva']],
  ['SEK', ['sweden', 'stockholm']],
  ['NOK', ['norway', 'oslo']],
  ['DKK', ['denmark', 'copenhagen']],
  ['PLN', ['poland', 'warsaw', 'krakow']],
  ['CZK', ['czechia', 'czech republic', 'prague']],
  ['HUF', ['hungary', 'budapest']],
  ['RON', ['romania', 'bucharest']],
  ['TRY', ['turkey', 'türkiye', 'istanbul', 'ankara']],
  ['AED', ['united arab emirates', 'uae', 'dubai', 'abu dhabi']],
  ['ZAR', ['south africa', 'cape town', 'johannesburg']],
  ['BRL', ['brazil', 'rio de janeiro', 'sao paulo']],
  ['ARS', ['argentina', 'buenos aires']],
  ['KHR', ['cambodia', 'phnom penh']],
  ['LAK', ['laos', 'vientiane']],
  ['EGP', ['egypt', 'cairo']],
];

export const TESSERACT_VERSION = '5';
export const VENDOR_TESSERACT_BASE = '/vendor/tesseract';