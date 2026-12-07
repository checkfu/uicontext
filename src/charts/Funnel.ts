import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, corner, font, motion, space, weight } from "../tokens.stylex.ts"
import { chart, series } from "./chart.stylex.ts"
import type { ChartColor, ChartDatum, ChartFormat } from "./Data.ts"
import { formatValue } from "./Format.ts"
import { funnelRates } from "./Shapes.ts"
import { slotOf } from "./Frame.ts"
import { labels, localeOf } from "../Locale.ts"
import { funnelLabels } from "../locale/en/funnel.ts"

const { t } = labels(funnelLabels)

export { funnelRates } from "./Shapes.ts"

// Funnel: how many reach each step, as bars against the first step, with the share that made it
// and the drop from the step before. Every number is written out, so the list reads the same to
// everyone; `select` makes each step a button, to filter a report by it.
//
//   Funnel(h, { label: "Trial to paid, last 30 days", steps, select: (id) => Message.PickedStep({ id }) })

export interface FunnelOptions<M> {
	readonly label: string
	readonly steps: ReadonlyArray<ChartDatum>
	readonly format?: ChartFormat | undefined
	readonly color?: ChartColor | undefined
	/** the step that's picked, drawn as pressed */
	readonly selected?: string | undefined
	/** makes each step a button that sends this */
	readonly select?: ((id: string) => M) | undefined
	readonly locale?: string | undefined
	readonly style?: Style
}

const grow = stylex.keyframes({ from: { transform: "scaleX(0)" } })

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", display: "grid", gap: 0, margin: 0, padding: 0, listStyle: "none", minWidth: 0, fontFamily: font.sans, color: color.fg },
	step: { display: "block", minWidth: 0 },
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) auto", "@container (min-width: 520px)": "minmax(120px, 30%) minmax(0, 1fr) 9rem" },
		gridTemplateAreas: { default: "'name figures' 'bar bar'", "@container (min-width: 520px)": "'name bar figures'" },
		alignItems: "center",
		columnGap: space.lg,
		rowGap: space.xs,
		inlineSize: "100%",
		boxSizing: "border-box",
		paddingBlock: space.sm,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: "inherit",
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
	},
	button: {
		cursor: "pointer",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	pressed: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	name: { gridArea: "name", minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.35 },
	track: { gridArea: "bar", position: "relative", blockSize: 20, borderRadius: `calc(${corner.tag} - 2px)`, backgroundColor: chart.grid, overflow: "hidden" },
	bar: {
		position: "absolute",
		insetBlock: 0,
		insetInlineStart: 0,
		minInlineSize: 2,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: series.color,
		// grows from the start of the line
		transformOrigin: { default: "left center", ":dir(rtl)": "right center" },
		animationName: { default: grow, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	width: (width: string) => ({ inlineSize: width }),
	figures: { gridArea: "figures", display: "flex", alignItems: "baseline", justifyContent: "flex-end", gap: space.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	value: { fontWeight: weight.semibold },
	share: { color: color.muted, minInlineSize: "4ch", textAlign: "end" },
	drop: { display: "block", paddingInlineStart: space.sm, paddingBlock: 2, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	srOnly: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})


/** Steps toward a goal as bars against the first, with the share that made it and the drop between. */
export const Funnel = <M>(h: Html.H<M>, options: FunnelOptions<M>) => {
	const locale = localeOf(h, options.locale)
	const percent = (v: number) => formatValue(v, { style: "percent", digits: v > 0 && v < 0.1 ? 1 : 0 }, locale)
	const rates = funnelRates(options.steps)
	return h.ol.attrs({ "aria-label": options.label, ...sx(slotOf(options.color, 0), styles.root, options.style) }).children(
		...rates.map((step, i) => {
			const content = [
				h.span.key("name").attrs(sx(styles.name)).children(step.label),
				h.span.key("track").attrs({ "aria-hidden": "true", ...sx(styles.track) }).children(
					h.span.attrs(sx(styles.bar, styles.width(`${Math.max(0, Math.min(1, step.ofFirst)) * 100}%`))),
				),
				h.span.key("figures").attrs(sx(styles.figures)).children(
					h.span.attrs(sx(styles.value)).children(formatValue(step.value, options.format, locale)),
					i > 0 && h.span.attrs(sx(styles.share)).children(percent(step.ofFirst)),
					i > 0 && h.span.attrs(sx(styles.srOnly)).children(t(h, "funnel.ofValue", { value: (rates[0]?.label ?? t(h, "funnel.theFirstStep")) })),
				),
			]
			const select = options.select
			const row = select === undefined
				? h.div.attrs(sx(styles.row)).children(...content)
				: h.button.attrs({ type: "button", "aria-pressed": `${options.selected === step.id}`, ...sx(styles.row, styles.button, options.selected === step.id && styles.pressed) }).on("click", select(step.id)).children(...content)
			return h.li.key(step.id).attrs(sx(styles.step)).children(
				i > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.drop) }).children(
					t(h, "funnel.percentContinuedFormatvalueDropped", { percent: percent(step.fromBefore), formatValue: formatValue(Math.max(0, (rates[i - 1]?.value ?? 0) - step.value), options.format, locale) }),
				),
				row,
				i > 0 && h.span.attrs(sx(styles.srOnly)).children(t(h, "funnel.percentOfTheStep", { percent: percent(step.fromBefore) })),
			)
		}),
	)
}
