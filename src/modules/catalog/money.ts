/**
 * Money handling (ADR 0013): store currency is ISO-4217, prices are integer
 * minor units, never floating point.
 */

// Currencies with 0 minor units.
const ZERO_DECIMAL = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF',
  'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);

// Currencies with 3 minor units.
const THREE_DECIMAL = new Set(['BHD', 'JOD', 'KWD', 'OMR', 'TND']);

/** Broad list of Stripe-supported currencies selectable at store creation. */
export const SUPPORTED_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'INR', 'BRL',
  'MXN', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'NZD', 'SGD',
  'HKD', 'KRW', 'TWD', 'THB', 'MYR', 'IDR', 'PHP', 'VND', 'TRY', 'AED',
  'SAR', 'ILS', 'ZAR', 'ARS', 'CLP', 'COP', 'PEN', 'EGP', 'MAD', 'KES',
  'NGN', 'GHS', 'PKR', 'BDT', 'LKR', 'UAH', 'RUB', 'ISK', 'BGN', 'HRK',
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(code);
}

export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL.has(code)) return 0;
  if (THREE_DECIMAL.has(code)) return 3;
  return 2;
}

/**
 * Parse a decimal amount entered by a merchant ("19.99") into integer minor
 * units for the store currency. Returns null when malformed or negative.
 */
export function toMinorUnits(amount: string, currency: string): number | null {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;

  const exponent = currencyExponent(currency);
  const [whole, fraction = ''] = trimmed.split('.');
  if (fraction.length > exponent) return null; // too precise, e.g. 19.999 in USD

  const padded = fraction.padEnd(exponent, '0');
  const minor = Number(whole) * 10 ** exponent + Number(padded || '0');
  if (!Number.isSafeInteger(minor) || minor < 0) return null;
  return minor;
}

/** Format integer minor units back to a display string. */
export function fromMinorUnits(minor: number, currency: string): string {
  const exponent = currencyExponent(currency);
  if (exponent === 0) return String(minor);
  const factor = 10 ** exponent;
  const whole = Math.floor(minor / factor);
  const fraction = minor % factor;
  return `${whole}.${String(fraction).padStart(exponent, '0')}`;
}
