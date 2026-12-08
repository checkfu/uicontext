import type { Address, Cart, CartEdit, CartLine, Cents, Collection, DeliveryOption, Discount, Order, OrderLine, Product, ProductDetail, ReturnRequest, Review, Variant } from "./Store.ts"
import type { Review as SummaryReview } from "../../../domain/Review.ts"
import { formatNumber, pluralOf } from "../../../domain/Format.ts"
import { formatTime, isoDay } from "../../../domain/Time.ts"

// Pure rules over the shop's nouns, shared by the pages and the sample service: the palette the
// swatches and the art draw from, prices and totals, delivery by country, and what each country's
// address needs. Nothing here reads a clock or the page.

/** The shop's colors: a swatch's fill and the art's material. */
export const palette: Readonly<Record<string, string>> = {
	Ink: "#26282e",
	Bone: "#e8e1d3",
	Sage: "#9aa88d",
	Clay: "#bf7457",
	Ochre: "#c9993a",
	Fog: "#b8bfc6",
	Moss: "#5d6a45",
	Rose: "#d8a49d",
	Navy: "#2e3d5a",
	Rust: "#9b4a2e",
	Oat: "#d6c6a5",
	Charcoal: "#45474c",
	Sky: "#9dbdd4",
	Plum: "#6a3e56",
	Cream: "#f1ead9",
	Forest: "#2f4a3a",
}
export const swatch = (name: string | null) => (name === null ? "#c9c3b8" : palette[name] ?? "#c9c3b8")

/** The order sizes read in, so a picker never shows XL before S. */
export const sizeOrder = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "One size"]
export const bySize = (a: string, b: string) => {
	const x = sizeOrder.indexOf(a)
	const y = sizeOrder.indexOf(b)
	// sizes the list doesn't know ("8 oz", "14 oz") follow it, smallest number first
	return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || (Number.parseFloat(a) || 0) - (Number.parseFloat(b) || 0) || a.localeCompare(b)
}

const usd = (n: number, locale: string) => formatNumber(n, locale, { style: "currency", currency: "USD" })
const usdWhole = (n: number, locale: string) => formatNumber(n, locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 })

/** "$48", "$48.50": whole dollars drop their cents. */
export const money = (cents: Cents, locale = "en-US") => (cents % 100 === 0 ? usdWhole(cents / 100, locale) : usd(cents / 100, locale))
/** "$48.00": always with cents, for totals that add up in a column. */
export const moneyExact = (cents: Cents, locale = "en-US") => usd(cents / 100, locale)

/** Dollars as typed ("48", "48.5", "$1,200") to cents, or null when it isn't an amount. */
export const parseMoney = (text: string): Cents | null => {
	const clean = text.replaceAll(/[$,\s]/gu, "")
	if (clean === "" || !/^\d+(\.\d{0,2})?$/u.test(clean)) return null
	return Math.round(Number(clean) * 100)
}

export const onSale = (v: Pick<Variant, "price" | "compareAt">) => v.compareAt !== null && v.compareAt > v.price

/** The variants a shopper can pick: the ones the shop sells. */
export const offered = (product: Product) => product.variants.filter((v) => v.offered)

/** The lowest price, and whether the product has more than one, for a card: "From $38". */
export const priceRange = (product: Product) => {
	const prices = offered(product).map((v) => v.price)
	const min = prices.length === 0 ? 0 : Math.min(...prices)
	const max = prices.length === 0 ? 0 : Math.max(...prices)
	const sale = offered(product).find((v) => v.price === min && onSale(v))
	return { min, max, compareAt: sale?.compareAt ?? null }
}

export const stockOf = (product: Product) => offered(product).reduce((sum, v) => sum + v.stock, 0)
export const inStock = (product: Product) => offered(product).some((v) => v.stock > 0)
export const isOnSale = (product: Product) => offered(product).some(onSale)

/** The products of a collection, before any filter. */
export const inCollection = (products: ReadonlyArray<Product>, collection: Collection | undefined, id: string, now: string) => {
	if (id === "sale") return products.filter(isOnSale)
	if (id === "new") return products.filter((p) => Date.parse(now) - Date.parse(p.createdAt) <= 45 * 86_400_000)
	if (collection === undefined || collection.kinds.length === 0) return products
	return products.filter((p) => collection.kinds.includes(p.kind))
}

/** The variant for a size and a color, either of which may be absent from the product. */
export const variantFor = (product: Product, size: string | null, color: string | null): Variant | undefined =>
	product.variants.find((v) => v.offered && v.size === (product.sizes.length === 0 ? null : size) && v.color === (product.colors.length === 0 ? null : color))

/** Whether a size has stock in the chosen color (or any color, with none chosen). */
/** The first variant that's in stock, for a card's quick add and the page's starting pick. */
export const firstInStock = (product: Product) => offered(product).find((v) => v.stock > 0) ?? offered(product)[0]

export const lineTotal = (line: Pick<CartLine, "price" | "quantity">) => line.price * line.quantity
export const itemCount = (cart: Pick<Cart, "lines">) => cart.lines.reduce((n, l) => n + l.quantity, 0)
export const subtotalOf = (lines: ReadonlyArray<Pick<CartLine, "price" | "quantity">>) => lines.reduce((sum, l) => sum + lineTotal(l), 0)

/** Spend this much and shipping is free, where the shop offers it. */
export const FREE_SHIPPING = 10_000

/** Why a code can't apply to this cart, or null when it can. */
export const discountProblem = (discount: Discount | undefined, subtotal: Cents, today: string): string | null => {
	if (discount === undefined || !discount.active) return "That code isn’t valid. Check the spelling, or try another."
	if (discount.startsAt.slice(0, 10) > today) return "That code isn’t active yet."
	if (discount.endsAt !== null && discount.endsAt.slice(0, 10) < today) return "That code has expired."
	if (discount.usageLimit !== null && discount.used >= discount.usageLimit) return "That code has been used up."
	if (subtotal < discount.minSubtotal) return `That code needs a subtotal of ${money(discount.minSubtotal)} or more.`
	return null
}

export const discountLabel = (d: Pick<Discount, "kind" | "value">, locale = "en-US") =>
	d.kind === "percent" ? `${d.value}% off` : d.kind === "fixed" ? `${money(d.value, locale)} off` : "Free shipping"

/** What a discount takes off the subtotal; free shipping takes it off the shipping instead. */
export const discountAmount = (d: Pick<Discount, "kind" | "value">, subtotal: Cents) =>
	d.kind === "percent" ? Math.round((subtotal * d.value) / 100) : d.kind === "fixed" ? Math.min(subtotal, d.value) : 0

// ——— countries ———

export interface CountryRules {
	readonly code: string
	readonly name: string
	/** what the region is called, and its choices; null where addresses have none */
	readonly region: { readonly label: string; readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }> } | null
	readonly postal: { readonly label: string; readonly pattern: RegExp; readonly example: string } | null
	/** sales tax or VAT the sample estimates, as a fraction of the goods */
	readonly tax: number
	/** VAT is in the price, so the summary says "Includes" instead of adding it */
	readonly taxIncluded: boolean
}

const us = [["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["FL", "Florida"], ["GA", "Georgia"], ["IL", "Illinois"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["NY", "New York"], ["NC", "North Carolina"], ["OH", "Ohio"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["TX", "Texas"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"]] as const
const ca = [["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"], ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"]] as const
const au = [["ACT", "Australian Capital Territory"], ["NSW", "New South Wales"], ["NT", "Northern Territory"], ["QLD", "Queensland"], ["SA", "South Australia"], ["TAS", "Tasmania"], ["VIC", "Victoria"], ["WA", "Western Australia"]] as const
const jp = ["Hokkaido", "Aomori", "Miyagi", "Tokyo", "Kanagawa", "Saitama", "Chiba", "Aichi", "Kyoto", "Osaka", "Hyogo", "Hiroshima", "Fukuoka", "Okinawa"] as const
const pairs = (list: ReadonlyArray<readonly [string, string]>) => list.map(([value, label]) => ({ value, label }))

export const countries: ReadonlyArray<CountryRules> = [
	{ code: "US", name: "United States", region: { label: "State", options: pairs(us) }, postal: { label: "ZIP code", pattern: /^\d{5}(-\d{4})?$/u, example: "97214" }, tax: 0.0725, taxIncluded: false },
	{ code: "CA", name: "Canada", region: { label: "Province", options: pairs(ca) }, postal: { label: "Postal code", pattern: /^[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d$/u, example: "K1A 0B1" }, tax: 0.13, taxIncluded: false },
	{ code: "GB", name: "United Kingdom", region: null, postal: { label: "Postcode", pattern: /^[A-Za-z]{1,2}\d[A-Za-z\d]? ?\d[A-Za-z]{2}$/u, example: "SW1A 1AA" }, tax: 0.2, taxIncluded: true },
	{ code: "DE", name: "Germany", region: null, postal: { label: "Postleitzahl", pattern: /^\d{5}$/u, example: "10115" }, tax: 0.19, taxIncluded: true },
	{ code: "AU", name: "Australia", region: { label: "State or territory", options: pairs(au) }, postal: { label: "Postcode", pattern: /^\d{4}$/u, example: "2000" }, tax: 0.1, taxIncluded: true },
	{ code: "JP", name: "Japan", region: { label: "Prefecture", options: jp.map((p) => ({ value: p, label: p })) }, postal: { label: "Postal code", pattern: /^\d{3}-?\d{4}$/u, example: "100-0001" }, tax: 0.1, taxIncluded: true },
	{ code: "IE", name: "Ireland", region: null, postal: null, tax: 0.23, taxIncluded: true },
]
export const countryOf = (code: string) => countries.find((c) => c.code === code) ?? countries[0]!
export const countryName = (code: string) => countryOf(code).name

/** The ways an order can travel to a country, cheapest first; standard is free past `FREE_SHIPPING` at home. */
export const deliveryOptions = (country: string, subtotal: Cents): ReadonlyArray<DeliveryOption> => {
	if (country === "US") return [
		{ id: "standard", label: "Standard", price: subtotal >= FREE_SHIPPING ? 0 : 600, days: [3, 5] },
		{ id: "express", label: "Express", price: 1800, days: [1, 2] },
	]
	if (country === "CA") return [
		{ id: "standard", label: "Standard", price: 1200, days: [5, 8] },
		{ id: "express", label: "Express", price: 2800, days: [2, 4] },
	]
	return [
		{ id: "standard", label: "International", price: 2200, days: [7, 12] },
		{ id: "express", label: "International express", price: 4200, days: [3, 5] },
	]
}

/** Adds business days to an ISO date, skipping weekends. */
export const addBusinessDays = (date: string, days: number) => {
	const d = new Date(`${date.slice(0, 10)}T12:00:00Z`)
	let left = days
	while (left > 0) {
		d.setUTCDate(d.getUTCDate() + 1)
		const day = d.getUTCDay()
		if (day !== 0 && day !== 6) left--
	}
	return d.toISOString().slice(0, 10)
}

const shortDate = (value: string | number | Date, locale: string) => formatTime(value, { locale }, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
/** "Arrives Thu, Dec 10 – Mon, Dec 14", from today and an option's business days. */
export const arrival = (today: string, days: readonly [number, number], locale = "en-US") => {
	const from = shortDate(new Date(`${addBusinessDays(today, days[0])}T12:00:00Z`), locale)
	const to = shortDate(new Date(`${addBusinessDays(today, days[1])}T12:00:00Z`), locale)
	return from === to ? from : `${from} – ${to}`
}

export interface Totals {
	readonly subtotal: Cents
	readonly discount: Cents
	readonly shipping: Cents | null
	readonly tax: Cents | null
	readonly taxIncluded: boolean
	readonly total: Cents
}

/** The summary's lines: shipping and tax stay null until there's a country and a delivery. */
export const totalsOf = (lines: ReadonlyArray<Pick<CartLine, "price" | "quantity">>, discount: Pick<Discount, "kind" | "value"> | null, delivery: DeliveryOption | null, country: string | null): Totals => {
	const subtotal = subtotalOf(lines)
	const off = discount === null ? 0 : discountAmount(discount, subtotal)
	const shipping = delivery === null ? null : discount?.kind === "shipping" ? 0 : delivery.price
	const rules = country === null ? null : countryOf(country)
	const goods = subtotal - off
	const tax = rules === null ? null : rules.taxIncluded ? Math.round(goods - goods / (1 + rules.tax)) : Math.round(goods * rules.tax)
	const added = rules === null || rules.taxIncluded ? 0 : tax ?? 0
	return { subtotal, discount: off, shipping, tax, taxIncluded: rules?.taxIncluded ?? false, total: goods + (shipping ?? 0) + added }
}

// ——— checkout fields ———

export type ContactField = "email"
export type AddressField = "name" | "line1" | "city" | "region" | "postal" | "phone"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

export const emailProblem = (email: string): string | undefined =>
	email.trim() === "" ? "Enter your email, for the receipt and tracking." : EMAIL.test(email.trim()) ? undefined : "Enter an email like name@example.com."

/** What's wrong with an address for its country, by field. Empty when it can ship. */
export const addressProblems = (address: Address): Partial<Record<AddressField, string>> => {
	const rules = countryOf(address.country)
	const problems: Partial<Record<AddressField, string>> = {}
	if (address.name.trim() === "") problems.name = "Enter the name to deliver to."
	if (address.line1.trim() === "") problems.line1 = "Enter a street address."
	if (address.city.trim() === "") problems.city = "Enter a city."
	if (rules.region !== null && !rules.region.options.some((o) => o.value === address.region)) problems.region = `Choose a ${rules.region.label.toLowerCase()}.`
	if (rules.postal !== null) {
		const postal = address.postal.trim()
		if (postal === "") problems.postal = `Enter a ${rules.postal.label.toLowerCase()}.`
		else if (!rules.postal.pattern.test(postal)) problems.postal = `Enter a ${rules.postal.label.toLowerCase()} like ${rules.postal.example}.`
	}
	if (address.phone.trim() !== "" && address.phone.replaceAll(/\D/gu, "").length < 7) problems.phone = "Enter a phone number with its area code, or leave it empty."
	return problems
}

/** A postal code as the country writes it: "150-0001", "K1A 0B1", "SW1A 1AA". */
export const normalizePostal = (country: string, postal: string) => {
	const raw = postal.trim().toUpperCase().replaceAll(/\s+/gu, "")
	if (country === "JP" && /^\d{7}$/u.test(raw)) return `${raw.slice(0, 3)}-${raw.slice(3)}`
	if ((country === "CA" || country === "GB") && raw.length > 3) return `${raw.slice(0, -3)} ${raw.slice(-3)}`
	return postal.trim().toUpperCase()
}

/** The address as it reads on a label, one line each. */
export const addressLines = (a: Address): ReadonlyArray<string> => {
	const rules = countryOf(a.country)
	const region = rules.region?.options.find((o) => o.value === a.region)?.value ?? a.region
	const local = a.country === "US" || a.country === "CA" || a.country === "AU"
		? [a.city, [region, a.postal].filter(Boolean).join(" ")].filter(Boolean).join(", ")
		: a.country === "JP" ? [a.postal, region, a.city].filter(Boolean).join(" ")
		: [a.postal, a.city].filter(Boolean).join(" ")
	return [a.name, a.line1, a.line2, local, rules.name].filter((line) => line.trim() !== "")
}

export const emptyAddress = (country = "US"): Address => ({ name: "", line1: "", line2: "", city: "", region: "", postal: "", country, phone: "" })

// ——— days ———

/** The calendar day an instant falls on in a time zone: "2026-12-01" for 9:30 PM Pacific on Dec 1. */
export const localDay = (iso: string, zone: string) =>
	isoDay(iso, zone)

/** `days` calendar days ending on `today`'s, oldest first, with each day's sales and orders as the zone reads them. */
export const salesByDay = (orders: ReadonlyArray<Pick<Order, "placedAt" | "total" | "refunded" | "fulfillment">>, today: string, zone: string, days = 30) => {
	const end = Date.parse(`${today}T12:00:00Z`)
	const dates = Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10))
	const byDay = new Map(dates.map((d) => [d, { sales: 0, orders: 0 }]))
	for (const o of orders) {
		if (o.fulfillment === "canceled") continue
		const day = byDay.get(localDay(o.placedAt, zone))
		if (day === undefined) continue
		day.sales += o.total - o.refunded
		day.orders += 1
	}
	return dates.map((date) => ({ date, ...byDay.get(date)! }))
}

// ——— refunds ———

/** Whether the order's shipping has been refunded already. */
export const shippingRefunded = (order: Pick<Order, "events">) => order.events.some((e) => e.kind === "refunded" && e.text.includes("shipping"))

/**
 * What a refund of these units pays back: their price less their share of the discount, plus their
 * share of the tax where it was added on top, plus the shipping when asked and not yet refunded.
 */
export const refundAmount = (order: Order, lines: ReadonlyArray<{ readonly variant: string; readonly quantity: number }>, shipping: boolean) => {
	const goods = lines.reduce((sum, l) => sum + (order.lines.find((x) => x.variant === l.variant)?.price ?? 0) * l.quantity, 0)
	const share = order.subtotal === 0 ? 0 : goods / order.subtotal
	const tax = countryOf(order.address.country).taxIncluded ? 0 : order.tax * share
	return Math.round(goods - order.discount * share + tax) + (shipping && !shippingRefunded(order) ? order.shipping : 0)
}

/** Units of a line that can still go back: neither refunded nor already on a return. */
export const returnable = (line: Pick<OrderLine, "variant" | "quantity" | "refunded">, returns: ReadonlyArray<Pick<ReturnRequest, "lines">>) =>
	Math.max(0, line.quantity - line.refunded - returns.flatMap((r) => r.lines).filter((l) => l.variant === line.variant).reduce((n, l) => n + l.quantity, 0))

// ——— the bag, before the server answers ———

/**
 * The bag as the shopper expects it: the server's last answer with the edits still on their way laid
 * over it, so a tap shows at once. An edit the server refuses drops out, and the bag falls back.
 */
export const withEdits = (cart: Cart, edits: ReadonlyArray<CartEdit>, products: ReadonlyArray<Product>): Cart => {
	let lines = cart.lines
	for (const edit of edits) {
		const existing = lines.find((l) => l.variant === edit.variant)
		if (edit._tag === "Remove") {
			lines = lines.filter((l) => l.variant !== edit.variant)
			continue
		}
		const quantity = edit._tag === "Add" ? (existing?.quantity ?? 0) + edit.quantity : edit.quantity
		if (existing !== undefined) {
			lines = lines.map((l) => (l.variant === edit.variant ? { ...l, quantity } : l))
			continue
		}
		const product = products.find((p) => p.variants.some((v) => v.id === edit.variant))
		const variant = product?.variants.find((v) => v.id === edit.variant)
		if (product === undefined || variant === undefined) continue
		const line: CartLine = {
			variant: variant.id, product: product.id, handle: product.handle, title: product.title, kind: product.kind, size: variant.size, color: variant.color,
			price: variant.price, compareAt: variant.compareAt, quantity, stock: variant.stock,
		}
		lines = edit._tag === "Restore" ? [...lines.slice(0, edit.index), line, ...lines.slice(edit.index)] : [line, ...lines]
	}
	return lines === cart.lines ? cart : { ...cart, lines }
}

/** "Sage, M", or "" for a product with one look. */
export const variantLabel = (v: { readonly size: string | null; readonly color: string | null }) =>
	[v.color, v.size === "One size" ? null : v.size].filter(Boolean).join(", ")

/** "1 item", "3 items". */
export const count = (n: number, one: string, other = `${one}s`, locale = "en-US") => `${formatNumber(n, locale)} ${pluralOf(n, locale) === "one" ? one : other}`

/** "Nov 30, 2026". */
export const day = (iso: string, locale = "en-US") => formatTime(new Date(iso), { locale }, { month: "short", day: "numeric", year: "numeric" })

/** A shop review as ReviewSummary lists it: the size they bought shows beside the author. */
export const summaryReview = (r: Review): SummaryReview => ({
	id: r.id, author: r.author, rating: r.rating, title: r.title, body: r.body, date: r.date, verified: r.verified,
	...(r.size === null ? {} : { notes: [`Bought ${r.size}`] }),
})

/** How many gave each number of stars, 1 star first, as ReviewSummary counts them; the service counts 5 stars first. */
export const starCounts = (detail: ProductDetail): ReadonlyArray<number> => [...detail.histogram].reverse()
