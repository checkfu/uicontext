import { Html } from "effect/ui/html"
import { DirectionProvider } from "effect/ui/kit"
import type { View } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { type CountNoun, en, type LabelKey } from "./locale/en.ts"
import { LocaleKey, localeSource, LocaleValue } from "./locale/key.ts"

// One locale for the app: its language and formats, its reading direction, and the words pieces say
// to screen readers. Wrap the app, or one region, in `LocaleProvider`; each piece reads the nearest one.
// A piece's own `locale` prop still wins for its formats.
//
//   LocaleProvider(h, { props: { locale: "de-DE", labels: de }, view: (l) => h.main.attrs({ lang: l.locale, dir: l.direction }).children(...) })

export { LocaleKey, localeSource, LocaleValue }
export type { LabelKey }


const rtlLanguages = new Set(["ar", "dv", "fa", "he", "ku", "ps", "sd", "ug", "ur", "yi"])

/** The reading direction a language is written in. */
export const directionOf = (locale: string): "ltr" | "rtl" => (rtlLanguages.has(locale.split("-")[0]!.toLowerCase()) ? "rtl" : "ltr")

export const LocaleProviderProps = Schema.Struct({
	/** the BCP 47 tag: "de-DE", "ar-EG" */
	locale: Schema.String,
	/** the reading direction; the language's own by default */
	direction: Schema.optional(Schema.Literals(["ltr", "rtl"])),
	currency: Schema.optional(Schema.String),
	timeZone: Schema.optional(Schema.String),
	/** a translation such as `de`; English where it has no key */
	labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})
export type LocaleProviderProps = typeof LocaleProviderProps.Type

const valueOf = (props: LocaleProviderProps): LocaleValue => ({
	locale: props.locale,
	direction: props.direction ?? directionOf(props.locale),
	...(props.currency === undefined ? {} : { currency: props.currency }),
	...(props.timeZone === undefined ? {} : { timeZone: props.timeZone }),
	labels: props.labels ?? {},
})

const LocaleOwner = Html.component({
	name: "Locale",
	props: LocaleProviderProps,
	model: Schema.Struct({}),
	message: Schema.Never,
	shares: { key: LocaleKey, value: ({ props }) => valueOf(props), schema: LocaleValue },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	parts: (p) => valueOf(p.props),
})

/**
 * Gives the pieces inside it a language, formats, a reading direction and labels. It draws nothing:
 * set `lang` and `dir` on the element `view` returns. It also provides the direction to
 * `DirectionProvider` readers, so arrow keys follow it.
 */
export const LocaleProvider = <M, R = never>(h: Html.H<M>, options: {
	readonly key?: string
	/** the locale, and optionally the direction, currency, time zone and labels: `{ locale: "de-DE", labels: de }` */
	readonly props: LocaleProviderProps
	/** what it wraps, given the resolved locale; set `lang` and `dir` from it on the element it returns */
	readonly view: (locale: LocaleValue) => View.Content<M, R>
}): View.Content<M, R> =>
	// what the pieces inside read is optional, so the provider asks nothing of the page around it
	LocaleOwner(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: options.props,
		view: (locale) => DirectionProvider(h, { props: { direction: locale.direction }, view: () => options.view(locale) }),
	}) as View.Content<M, R>

type Vars<S extends string> = S extends `${string}{${infer V}}${infer Rest}` ? (V extends "" ? never : V) | Vars<Rest> : never
type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never
type Value = string | number | null | undefined
// a literal key names its placeholders; a key picked from a table (a union) can't, so its vars are optional
type VarsArg<K extends LabelKey> = true extends IsUnion<K> ? [vars?: Readonly<Record<string, Value>>]
	: [Vars<(typeof en)[K]>] extends [never] ? [] : [vars: { readonly [V in Vars<(typeof en)[K]>]: Value }]

/** The locale a piece's `h` or `$` reads, if its component lists `localeSource` in `reads`. */
export const localeRead = (from: object): LocaleValue | undefined => {
	const reads = (from as { readonly reads?: { readonly locale?: LocaleValue } }).reads
	return reads?.locale
}

/**
 * A label in the reader's language: `t(h, "table.selectRow", { title })`. `h` (or `$`) is the
 * component's; its `reads` must list `locale: localeSource`, or the label stays English.
 */
export const t = <K extends LabelKey>(from: object, key: K, ...vars: VarsArg<K>): string => {
	const text: string = localeRead(from)?.labels[key] ?? en[key]
	const values = vars[0] as Readonly<Record<string, string | number | null | undefined>> | undefined
	return values === undefined ? text : text.replaceAll(/\{(\w+)\}/gu, (whole, name: string) => (name in values ? String(values[name]) : whole))
}

/** A piece's own value, else the provider's: a string when the piece always has one. */
interface Fallback {
	(from: object, own: string): string
	(from: object, own: string | undefined): string | undefined
}

const pluralRules = new Map<string, Intl.PluralRules>()
const pluralOf = (locale: string | undefined, n: number): Intl.LDMLPluralRule => {
	let rules = pluralRules.get(locale ?? "")
	if (rules === undefined) {
		rules = new Intl.PluralRules(locale)
		pluralRules.set(locale ?? "", rules)
	}
	return rules.select(n)
}

/**
 * A count with its noun in the reader's language and plural form: `countLabel(h, 5, "item")` is "5 items",
 * or "5 Einträge" under German labels. A translation gives `count.<noun>.<form>` for each form its
 * language has ("one", "few", "many", "other"); a form it lacks falls back to its "other".
 */
export const countLabel = (from: object, n: number, noun: CountNoun, own?: string): string => {
	const shared = localeRead(from)
	const locale = own ?? shared?.locale
	const labels = shared?.labels ?? {}
	const text = labels[`count.${noun}.${pluralOf(locale, n)}`] ?? labels[`count.${noun}.other`]
		?? en[`count.${noun}.${n === 1 ? "one" : "other"}` as LabelKey]
	return text.replaceAll("{n}", formatNumber(n, locale))
}

/** The language formats follow: the piece's own `locale` prop, else the provider's, else the reader's browser's. */
export const localeOf = ((from: object, own: string | undefined) => own ?? localeRead(from)?.locale) as Fallback

/** The time zone dates show in: the piece's own, else the provider's, else the reader's. */
export const timeZoneOf = ((from: object, own: string | undefined) => own ?? localeRead(from)?.timeZone) as Fallback

/** The currency amounts show in: the piece's own, else the provider's. */
export const currencyOf = ((from: object, own: string | undefined) => own ?? localeRead(from)?.currency) as Fallback

const filled = new WeakMap<object, { readonly key: string; readonly props: object }>()

/**
 * A piece's props with `locale`, `timeZone` and `currency` taken from the provider where the piece
 * sets none, for helpers that read props without `h`. The same props give the same object back.
 */
export const withLocale = <P extends { readonly locale?: string | undefined; readonly timeZone?: string | undefined; readonly currency?: string | undefined }>(from: object, props: P): P => {
	const shared = localeRead(from)
	if (shared === undefined) return props
	const fill = {
		...(props.locale === undefined ? { locale: shared.locale } : {}),
		...(props.timeZone === undefined && shared.timeZone !== undefined ? { timeZone: shared.timeZone } : {}),
		...(props.currency === undefined && shared.currency !== undefined ? { currency: shared.currency } : {}),
	}
	const key = JSON.stringify(fill)
	if (key === "{}") return props
	const cached = filled.get(props)
	if (cached?.key === key) return cached.props as P
	const out = { ...props, ...fill }
	filled.set(props, { key, props: out })
	return out
}

/** `{ [key]: value }`, or nothing when there's no value: `...given("locale", localeOf(h, props.locale))`. */
export const given = <K extends string, V>(key: K, value: V | undefined): { readonly [P in K]?: V } =>
	(value === undefined ? {} : { [key]: value }) as { readonly [P in K]?: V }
