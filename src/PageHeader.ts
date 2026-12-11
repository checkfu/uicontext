import { Component, Mount } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, font, leading, space, typography } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { pageHeaderLabels } from "./locale/en/pageHeader.ts"

const { t } = labels(pageHeaderLabels)

const styles = stylex.create({
	header: { display: "grid", gap: space.lg },
	row: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: space.xl },
	body: { display: "grid", gap: space.xs, flexGrow: 1, flexShrink: 1, flexBasis: "18rem", minInlineSize: 0 },
	titleRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	title: {
		margin: 0,
		fontSize: "clamp(1.25rem, 4vw, 1.5rem)",
		lineHeight: leading.title,
		fontFamily: typography.pageTitleFamily,
		fontWeight: typography.pageTitleWeight,
		letterSpacing: typography.pageTitleTracking,
		overflowWrap: "anywhere",
		textWrap: "balance",
	},
	description: { color: color.muted, margin: 0, lineHeight: leading.body, overflowWrap: "anywhere" },
	// an admin screen or a panel: a smaller title and tighter gaps, so the content starts sooner
	compactHeader: { gap: space.sm },
	compactRow: { gap: space.lg },
	compactTitle: { fontSize: font.lg, letterSpacing: typography.sectionTracking },
	compactDescription: { fontSize: font.sm },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
})

const FocusTitle = /* @__PURE__ */ Mount.make("uicontext/FocusPageTitle", {}, (heading: HTMLHeadingElement) =>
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
		/** The page's name, as its heading. */
		readonly title: string
		/** The title's heading level: 1 for a page, 2 or 3 for a section inside one; 1 by default. */
		readonly headingLevel?: 1 | 2 | 3 | undefined
		/** The heading's id, so a region can name itself by it. */
		readonly titleId?: string | undefined
		/** StyleX styles for the heading, applied after its own. */
		readonly titleStyle?: Style | undefined
		/** Moves focus to the heading once it appears, as after a route change, so screen readers start there. */
		readonly focus?: boolean | undefined
		/** A sentence under the title on what the page is for. */
		readonly description?: string | undefined
		/** Buttons at the end of the title row, such as New or Share. */
		readonly actions?: A | undefined
		/** Where the page sits, above the title, in a Breadcrumb landmark. */
		readonly breadcrumb?: B | undefined
		/** Something right after the title, such as a status badge or a favorite button. */
		readonly accessory?: D | undefined
		/** A line of facts under the title: an owner, a date, a count. */
		readonly metadata?: E | undefined
		/** `compact` for dense admin screens and panels: a smaller title and tighter gaps; `comfortable` by default. */
		readonly density?: "comfortable" | "compact" | undefined
	},
) => {
	const compact = options.density === "compact"
	const title = (options.headingLevel === 3 ? h.h3 : options.headingLevel === 2 ? h.h2 : h.h1)
		.attrs({ id: options.titleId, ...sx(styles.title, compact && styles.compactTitle, options.titleStyle) })
	const focusedTitle = options.focus ? title.attr("tabindex", "-1").onMount(FocusTitle()) : title
	return h.header.attrs(sx(styles.header, compact && styles.compactHeader)).children(
		options.breadcrumb === undefined ? null : h.nav.attr("aria-label", t(h, "pageHeader.breadcrumb")).children(options.breadcrumb),
		h.div.attrs(sx(styles.row, compact && styles.compactRow)).children(
			h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.titleRow)).children(focusedTitle.children(options.title), options.accessory),
				options.metadata,
				options.description === undefined
					? null
					: h.p.attrs(sx(styles.description, compact && styles.compactDescription)).children(options.description),
			),
			options.actions === undefined ? null : h.div.attrs(sx(styles.actions)).children(options.actions),
		),
	)
}
