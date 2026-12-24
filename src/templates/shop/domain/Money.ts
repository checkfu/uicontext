import { formatMoney } from "../../../domain/Format.ts"

// Prices are whole numbers of the currency's smallest unit, so sums never pick up a rounding error.
// They become a decimal only here, on their way to the page.

/** What the shop charges in. `minor` is how many of its smallest units make one: 100 cents to a dollar, 1 for yen. */
export const currency = { code: "USD", minor: 100 } as const

/** A price as the reader's locale writes it: `priceText(3400, "en-US")` reads "$34.00". */
export const priceText = (price: number, locale?: string): string => formatMoney(price / currency.minor, currency.code, {}, locale)
