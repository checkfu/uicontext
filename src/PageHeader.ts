import { Component, Mount } from "@effect/ui"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, space } from "./tokens.stylex.ts"

const styles = stylex.create({
	header: { display: "grid", gap: space.lg },
	row: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: space.xl },
	body: { display: "grid", gap: space.xs, flexGrow: 1, flexShrink: 1, flexBasis: "18rem", minInlineSize: 0 },
	titleRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	title: {
		margin: 0,
		fontSize: "clamp(1.25rem, 4vw, 1.5rem)",
		lineHeight: 1.2,
		letterSpacing: "-0.02em",
		fontWeight: 600,
		overflowWrap: "anywhere",
		textWrap: "balance",
	},
	description: { color: color.muted, margin: 0, lineHeight: 1.5, overflowWrap: "anywhere" },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
})

const FocusTitle = Mount.make("uicontext/FocusPageTitle", {}, (heading: HTMLHeadingElement) =>
	Effect.sync(() => {
		heading.focus({ preventScroll: true })
		return Component.noop
	}),
)

export const PageHeader = <
	M,
	A extends View.Input<M, unknown> = readonly [],
	B extends View.Input<M, unknown> = readonly [],
	D extends View.Input<M, unknown> = readonly [],
	E extends View.Input<M, unknown> = readonly [],
>(
	h: Pick<Html.H<M>, "header" | "div" | "h1" | "h2" | "h3" | "p" | "nav">,
	options: {
		readonly title: string
		readonly headingLevel?: 1 | 2 | 3
		readonly titleId?: string
		readonly titleStyle?: Style
		readonly focus?: boolean
		readonly description?: string
		readonly actions?: A
		readonly breadcrumb?: B
		readonly accessory?: D
		readonly metadata?: E
	},
) => {
	const title = (options.headingLevel === 3 ? h.h3 : options.headingLevel === 2 ? h.h2 : h.h1)
		.attrs({ id: options.titleId, ...sx(styles.title, options.titleStyle) })
	const focusedTitle = options.focus ? title.attr("tabindex", "-1").onMount(FocusTitle()) : title
	return h.header.attrs(sx(styles.header)).children(
		options.breadcrumb === undefined ? null : h.nav.attr("aria-label", "Breadcrumb").children(options.breadcrumb),
		h.div.attrs(sx(styles.row)).children(
			h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.titleRow)).children(focusedTitle.children(options.title), options.accessory),
				options.metadata,
				options.description === undefined
					? null
					: h.p.attrs(sx(styles.description)).children(options.description),
			),
			options.actions === undefined ? null : h.div.attrs(sx(styles.actions)).children(options.actions),
		),
	)
}
