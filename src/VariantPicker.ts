import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatMoney } from "./domain/Format.ts"
import { Select } from "./FormControls.ts"
import { isDark } from "./SwatchPicker.ts"
import { type Style, sx, liveRegion } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import type { ProductVariant, VariantSet } from "./VariantEditor.ts"
import { currencyOf, labels, localeOf } from "./Locale.ts"
import { variantPickerLabels } from "./locale/en/variantPicker.ts"

const { t } = labels(variantPickerLabels)

// VariantPicker: the shopper's side of a VariantEditor's options. One radio group per option, so
// Tab reaches each once and the arrow keys choose, in either reading direction. An option whose
// values all have a swatch shows swatches; a long one (a ring's sizes) is a native select; one with
// a single value is a line of text. A value that's sold out with the other picks stays pickable,
// struck through, so the shopper sees why Add is off. One that isn't made with them is dashed and
// says so; picking it clears the picks it doesn't go with. Below, the price (a range until every
// option is picked) and how many are left, read out as they change.
//
//   VariantPicker(h, { id: "tee", value: product.variants, picked: model.picked,
//     swatches: { Black: "#18181b", Sand: "#d6c7a1" }, onChange: (picked) => Msg.Picked({ picked }) })
//
// `pickValue`, `valueState`, `variantOf` and `firstAvailable` work on a value alone, on a server too.

/** A pick per option, in the options' order: null where nothing is picked yet. */
export type Picks = ReadonlyArray<string | null>

export type ValueState = "available" | "soldOut" | "unmade"

const inStock = (v: ProductVariant) => v.stock === null || v.stock > 0

/** Whether a variant has every pick, leaving out option `skip`. */
const fits = (v: ProductVariant, picked: Picks, skip = -1) => picked.every((p, i) => i === skip || p === null || v.values[i] === p)

/** Whether a value can be bought alongside the other picks, is made but sold out, or isn't made with them at all. */
export const valueState = (set: VariantSet, picked: Picks, option: number, value: string): ValueState => {
	const made = set.variants.filter((v) => v.offered && v.values[option] === value && fits(v, picked, option))
	if (made.length === 0) return "unmade"
	return made.some(inStock) ? "available" : "soldOut"
}

/** The variant every pick names, once there's a pick for each option and it's offered. */
export const variantOf = (set: VariantSet, picked: Picks): ProductVariant | undefined =>
	picked.length < set.options.length || picked.some((p) => p === null) ? undefined : set.variants.find((v) => v.offered && fits(v, picked))

/** Options with one value need no pick: fills them in. */
export const withFixed = (set: VariantSet, picked: Picks): Picks =>
	set.options.map((o, i) => (o.values.length === 1 ? o.values[0]! : picked[i] ?? null))

/** The picks after choosing `value` for `option`: other picks stay while some offered variant has them all, in the options' order. */
export const pickValue = (set: VariantSet, picked: Picks, option: number, value: string): Picks => {
	const next: Array<string | null> = set.options.map(() => null)
	next[option] = value
	set.options.forEach((_, i) => {
		const p = picked[i] ?? null
		if (i === option || p === null) return
		const trial = next.map((x, j) => (j === i ? p : x))
		if (set.variants.some((v) => v.offered && fits(v, trial))) next[i] = p
	})
	return withFixed(set, next)
}

/** The picks for the first offered variant in stock (the first offered one when all are sold out), for a page's starting choice. */
export const firstAvailable = (set: VariantSet): Picks => {
	const offered = set.variants.filter((v) => v.offered)
	const first = offered.find(inStock) ?? offered[0]
	return first === undefined ? set.options.map(() => null) : set.options.map((_, i) => first.values[i] ?? null)
}

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minInlineSize: 0 },
	group: { borderWidth: 0, margin: 0, padding: 0, minInlineSize: 0, display: "grid", gap: space.sm },
	legend: { padding: 0, marginBlockEnd: space.sm, display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "baseline", fontSize: font.sm, color: color.muted },
	legendValue: { color: color.fg, fontWeight: weight.medium },
	fixed: { margin: 0, display: "flex", gap: space.sm, alignItems: "baseline", fontSize: font.sm, color: color.muted },
	options: { display: "flex", flexWrap: "wrap", gap: space.sm },
	input: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	swatch: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		inlineSize: 40,
		blockSize: 40,
		borderRadius: corner.pill,
		cursor: "pointer",
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		outlineWidth: 2,
		outlineStyle: "solid",
		outlineOffset: stroke.focusGap,
		outlineColor: { default: "transparent", ":has(input:focus-visible)": color.focusRing },
		transitionProperty: "transform, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	swatchOn: { boxShadow: `0 0 0 2px ${color.app}, 0 0 0 4px ${color.fg}` },
	swatchUnmade: { opacity: 0.45 },
	fill: { inlineSize: 30, blockSize: 30, borderRadius: corner.pill, pointerEvents: "none", boxShadow: `inset 0 0 0 1px ${tint.fgSoft}` },
	// a diagonal line through what can't be bought
	slash: { position: "absolute", inlineSize: 34, blockSize: 2, pointerEvents: "none", transform: "rotate(-45deg)", borderRadius: corner.pill, boxShadow: `0 0 0 ${stroke.hairline} ${color.app}` },
	button: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minInlineSize: 52,
		minBlockSize: `calc(${density.control} + 12px)`,
		paddingInline: space.lg,
		boxSizing: "border-box",
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: color.panel,
		color: color.fg,
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		fontVariantNumeric: "tabular-nums",
		outlineWidth: 2,
		outlineStyle: "solid",
		outlineOffset: stroke.focusGap,
		outlineColor: { default: "transparent", ":has(input:focus-visible)": color.focusRing },
		transitionProperty: "border-color, background-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
	},
	buttonOn: { borderColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: color.fg, color: color.panel },
	buttonOut: { color: color.muted, textDecorationLine: "line-through", backgroundColor: color.raised },
	buttonUnmade: { color: color.faint, borderStyle: "dashed", backgroundColor: "transparent" },
	buttonOutOn: { color: color.panel, backgroundColor: color.muted, borderStyle: "solid", borderColor: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.muted } } },
	select: { maxInlineSize: "20rem", minBlockSize: density.control },
	summary: { margin: 0, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.sm, fontSize: font.sm, color: color.muted },
	price: { fontSize: font.lg, fontWeight: weight.semibold, color: color.fg, fontVariantNumeric: "tabular-nums" },
	stockLow: { color: color.warning, fontWeight: weight.medium },
	stockOut: { color: color.danger, fontWeight: weight.medium },
	note: { margin: 0, fontSize: font.sm, color: color.danger },
})

const paint = stylex.create({
	fill: (fill: string) => ({ backgroundColor: fill }),
	slash: (ink: string) => ({ backgroundColor: ink }),
})

export interface VariantPickerOptions<M> {
	/** Names the radio groups and ids inside; unique on the page. */
	readonly id: string
	/** The options and variants, as VariantEditor keeps them. */
	readonly value: VariantSet
	/** A pick per option, in order; null where nothing is picked. `firstAvailable` gives a starting set. */
	readonly picked: Picks
	/** Called with the picks after a choice, conflicting picks cleared (`pickValue`). */
	readonly onChange: (picked: Picks) => M
	/** A CSS color per value: an option whose values all have one shows swatches. */
	readonly swatches?: Readonly<Record<string, string>>
	/** ISO 4217: "USD" by default. */
	readonly currency?: string
	readonly locale?: string
	/** At or below this many left, says "Only 3 left". 5 by default; 0 never says it. */
	readonly lowStock?: number
	/** The shopper pressed Add with an option unpicked: the first such option says "Choose a size." */
	readonly missing?: boolean
	/** Leaves out values not made with the other picks, rather than showing them dashed. */
	readonly hideUnmade?: boolean
	/** Leaves out the price and stock line, for a page that shows them elsewhere. */
	readonly hideSummary?: boolean
	/** Options with more values than this are a select. 10 by default. */
	readonly selectAbove?: number
	readonly style?: Style
}

const priceText = (set: VariantSet, picked: Picks, currency: string, locale: string | undefined): string | null => {
	const one = variantOf(set, picked)
	if (one !== undefined) return one.price === null ? null : formatMoney(one.price, currency, {}, locale)
	const prices = set.variants.filter((v) => v.offered && v.price !== null && fits(v, picked)).map((v) => v.price!)
	if (prices.length === 0) return null
	const lo = Math.min(...prices)
	const hi = Math.max(...prices)
	return lo === hi ? formatMoney(lo, currency, {}, locale) : `${formatMoney(lo, currency, {}, locale)}–${formatMoney(hi, currency, {}, locale)}`
}

/** Radio groups for a product's options, with the chosen variant's price and stock below. */
export const VariantPicker = <M>(h: Html.H<M>, options: VariantPickerOptions<M>): View.Content<M> => {
	const set = options.value
	const picked = withFixed(set, options.picked)
	const currency = currencyOf(h, options.currency) ?? "USD"
	const low = options.lowStock ?? 5
	const swatches = options.swatches ?? {}
	const missingAt = options.missing === true ? set.options.findIndex((_, i) => picked[i] === null) : -1
	// "not in Red": the other picks, by value, for the label of a value that isn't made with them
	const others = (option: number) => picked.filter((p, i) => i !== option && p !== null && set.options[i]!.values.length > 1).join(", ")
	const said = (value: string, state: ValueState, option: number) =>
		state === "soldOut" ? `${value}, sold out` : state === "unmade" ? `${value}, not made in ${others(option)}` : value

	const group = (option: number) => {
		const o = set.options[option]!
		const name = `${options.id}-${option}`
		const current = picked[option] ?? null
		if (o.values.length === 0) return null
		if (o.values.length === 1)
			return h.p.key(name).attrs(sx(styles.fixed)).children(`${o.name}:`, h.span.attrs(sx(styles.legendValue)).children(o.values[0]!))
		const currentState = current === null ? null : valueState(set, picked, option, current)
		const legend = h.legend.attrs(sx(styles.legend)).children(
			o.name,
			current !== null && h.span.attrs(sx(styles.legendValue)).children(currentState === "soldOut" ? t(h, "variantPicker.currentSoldOut", { current }) : current),
		)
		const noteId = `${name}-note`
		const note = missingAt === option && h.p.attrs({ id: noteId, role: "alert", ...sx(styles.note) }).children(t(h, "variantPicker.chooseAName", { name: o.name.toLocaleLowerCase() }))
		const pick = (value: string) => options.onChange(pickValue(set, picked, option, value))

		if (o.values.length > (options.selectAbove ?? 10)) {
			const id = `${name}-select`
			return h.div.key(name).attrs(sx(styles.group)).children(
				h.label.attrs({ for: id, ...sx(styles.legend) }).children(o.name),
				Select(h, { invalid: missingAt === option, style: styles.select })
					.attrs({ id, name, "aria-describedby": missingAt === option ? noteId : undefined })
					.value(current ?? "")
					.on("change", ({ value }) => (value === "" ? undefined : pick(value)))
					.children(
						h.option.attrs({ value: "", disabled: "" }).children(t(h, "variantPicker.chooseAName2", { name: o.name.toLocaleLowerCase() })),
						o.values.map((v) => {
							const state = valueState(set, picked, option, v)
							return options.hideUnmade === true && state === "unmade" && v !== current
								? null
								: h.option.key(v).attrs({ value: v }).children(said(v, state, option))
						}),
					),
				note,
			)
		}

		const asSwatches = o.values.every((v) => swatches[v] !== undefined)
		return h.fieldset.key(name).attrs({
			"aria-invalid": missingAt === option ? "true" : undefined,
			"aria-describedby": missingAt === option ? noteId : undefined,
			...sx(styles.group),
		}).children(
			legend,
			h.div.attrs(sx(styles.options)).children(o.values.map((v) => {
				const state = valueState(set, picked, option, v)
				if (options.hideUnmade === true && state === "unmade" && v !== current) return null
				const on = v === current
				const input = h.input.attrs({ type: "radio", name, value: v, "aria-label": said(v, state, option), ...sx(styles.input) }).checked(on).on("change", pick(v))
				if (asSwatches) {
					const fill = swatches[v]!
					return h.label.key(v).attrs({ title: said(v, state, option), ...sx(styles.swatch, on && styles.swatchOn, state === "unmade" && styles.swatchUnmade) }).children(
						input,
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.fill, paint.fill(fill)) }),
						state !== "available" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.slash, paint.slash(isDark(fill) ? "#ffffff" : "#18181b")) }),
					)
				}
				return h.label.key(v).attrs({
					title: state === "available" ? undefined : said(v, state, option),
					...sx(styles.button, state === "soldOut" && styles.buttonOut, state === "unmade" && styles.buttonUnmade, on && (state === "available" ? styles.buttonOn : styles.buttonOutOn)),
				}).children(input, h.span.attrs({ "aria-hidden": "true" }).children(v))
			})),
			note,
		)
	}

	const variant = variantOf(set, picked)
	const price = priceText(set, picked, currency, localeOf(h, options.locale))
	const stock =
		variant === undefined ? null
		: variant.stock === 0 ? h.span.attrs(sx(styles.stockOut)).children(t(h, "variantPicker.soldOut"))
		: variant.stock !== null && low > 0 && variant.stock <= low ? h.span.attrs(sx(styles.stockLow)).children(t(h, "variantPicker.onlyStockLeft", { stock: variant.stock }))
		: h.span.children(t(h, "variantPicker.inStock"))
	return h.div.attrs({ "data-variant-picker": options.id, ...sx(styles.root, options.style) }).children(
		set.options.map((_, i) => group(i)),
		h.p.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.summary) }).children(
			options.hideSummary !== true ? [price !== null && h.span.attrs(sx(styles.price)).children(price),
			stock] : null,
		),
	)
}
