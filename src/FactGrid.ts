import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "./tokens.stylex.ts"

// FactGrid: a few numbers about one thing, as small tiles in a grid: a customer's plan, seats and
// lifetime value; a user's sessions and last seen; an agent's runs and cost. Smaller than a
// dashboard's KPI, it sits in a side panel or above a table. The tiles are a description list, so a
// screen reader hears each label with its value; as many columns fit as `minWidth` allows, up to
// `columns`.
//
//   FactGrid(h, { label: "Account", facts: [{ label: "Plan", value: "Business" }, { label: "Seats", value: "48 of 50", tone: "warning" }] })

const layout = stylex.create({
	// as many columns as fit, up to `count`, each at least `min` wide
	columns: (template: string, gap: string) => ({ gridTemplateColumns: template, gap }),
})

const columns = (count: number, min: number, gap: number) =>
	layout.columns(`repeat(auto-fit, minmax(min(100%, max(${min}px, calc((100% - ${count - 1} * ${gap}px) / ${count}))), 1fr))`, `${gap}px`)

const styles = stylex.create({
	grid: {
		display: "grid",
		margin: 0,
		minInlineSize: 0,
	},
	tile: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		minInlineSize: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: color.panel,
	},
	plain: { paddingInline: 0, paddingBlock: 0, borderWidth: 0, backgroundColor: "transparent" },
	label: { margin: 0, fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	value: {
		margin: 0,
		fontSize: font.base,
		fontWeight: weight.semibold,
		lineHeight: leading.label,
		color: color.fg,
		fontVariantNumeric: "tabular-nums",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	large: { fontSize: font.lg },
	hint: { display: "block", fontSize: font.xs, fontWeight: weight.regular, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	success: { color: color.success },
	warning: { color: color.warning },
	danger: { color: color.danger },
})

export interface Fact<M> {
	readonly label: string
	/** The value as people read it: "$48,200", "48 of 50", "2 hours ago". */
	readonly value: string | View.Content<M>
	/** A quieter line under the value: "+12% this month", "Renews 1 March". */
	readonly hint?: string | undefined
	/** Colors the value: `success`, `warning` or `danger`. */
	readonly tone?: "success" | "warning" | "danger" | undefined
}

export interface FactGridOptions<M> {
	/** What the facts are about: "Account", "This agent". */
	readonly label?: string | undefined
	/** The tiles, in order. */
	readonly facts: ReadonlyArray<Fact<M>>
	/** The most tiles in a row; 3 by default. */
	readonly columns?: number | undefined
	/** A tile's narrowest width, in px, before the row wraps; 120 by default. */
	readonly minWidth?: number | undefined
	/** `tiles` (the default) on a bordered surface, or `plain` with no border, for inside a card. */
	readonly variant?: "tiles" | "plain" | undefined
	/** A larger value, for the facts at the top of a page. */
	readonly size?: "md" | "lg" | undefined
	readonly style?: Style | undefined
}

/** Label and value tiles in a grid that wraps, as a description list. */
export const FactGrid = <M>(h: Html.H<M>, options: FactGridOptions<M>): View.Content<M> => {
	const plain = options.variant === "plain"
	return h.dl
		.attrs({ ...(options.label === undefined ? {} : { "aria-label": options.label }), ...sx(styles.grid, columns(options.columns ?? 3, options.minWidth ?? 120, plain ? 16 : 8), options.style) })
		.children(
			options.facts.map((fact) =>
				h.div.key(fact.label).attrs(sx(styles.tile, plain && styles.plain)).children(
					h.dt.attrs({ dir: "auto", ...sx(styles.label) }).children(fact.label),
					h.dd.attrs(sx(styles.value, options.size === "lg" && styles.large, fact.tone !== undefined && styles[fact.tone])).children(
						typeof fact.value === "string" ? h.span.attrs({ dir: "auto" }).children(fact.value) : fact.value,
						fact.hint === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.hint) }).children(fact.hint),
					),
				)),
		)
}
