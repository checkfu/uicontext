import { Html } from "effect/ui/html"
import { DirectionProvider } from "effect/ui/kit"
import type { View } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { countLabels } from "./locale/en/count.ts"
import { localeLabels } from "./locale/en/locale.ts"
import { LocaleKey, localeSource, LocaleValue } from "./locale/key.ts"
import { labels, localeRead, markProvided } from "./locale/labels.ts"

// One locale for the app: its language and formats, its reading direction, and the words pieces say
// to screen readers. Wrap the app, or one region, in `LocaleProvider`; each piece reads the nearest one.
// A piece's own `locale` prop still wins for its formats.
//
//   LocaleProvider(h, { props: { locale: "de-DE", labels: de }, view: (l) => h.main.attrs({ lang: l.locale, dir: l.direction }).children(...) })

export { LocaleKey, labels, localeRead, localeSource, LocaleValue }


const rtlLanguages = new Set(["ar", "dv", "fa", "he", "ku", "ps", "sd", "ug", "ur", "yi"])

/** The reading direction a language is written in. */
export const directionOf = (locale: string): "ltr" | "rtl" => (rtlLanguages.has(locale.split("-")[0]!.toLowerCase()) ? "rtl" : "ltr")

export const LocaleProviderProps = /* @__PURE__ */ Schema.Struct({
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

const LocaleOwner = /* @__PURE__ */ Html.component({
	name: "Locale",
	props: LocaleProviderProps,
	model: Schema.Struct({}),
	message: Schema.Never,
	shares: { key: LocaleKey, value: ({ props }) => valueOf(props), schema: LocaleValue },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	parts: (p) => {
		markProvided(import.meta.env?.DEV === true)
		return valueOf(p.props)
	},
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

const { t } = labels(localeLabels)

/** The nouns `countLabel(h, n, noun)` knows: each has `count.<noun>.one` and `count.<noun>.other`. */
export type CountNoun = keyof typeof countLabels extends infer K ? K extends `count.${infer N}.other` ? N : never : never

/**
 * A name with the notes that apply to it, for an accessible label: `withNotes(h, "Ada", [muted && t(h,
 * "call.muted")])` is "Ada, muted". Each note is a whole word or phrase; the translation says how one joins.
 */
export const withNotes = (from: object, label: string, notes: ReadonlyArray<string | false | undefined>): string =>
	notes.reduce<string>((text, note) => (note === false || note === undefined || note === "" ? text : t(from, "locale.withNote", { label: text, note })), label)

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
		?? countLabels[`count.${noun}.${n === 1 ? "one" : "other"}` as keyof typeof countLabels]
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
