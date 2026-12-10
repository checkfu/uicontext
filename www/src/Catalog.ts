import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { multiHost, nativeOnly } from "../../scripts/hosts.ts"
import { categories, componentHref, componentIndex, itemGuides } from "./components.ts"
import { NativeMark } from "./Phone.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { prose } from "./prose.ts"
import * as stylex from "@stylexjs/stylex"
import { sx, visuallyHidden } from "../../src/Sx.ts"
import { color, leading, motion, tracking, weight } from "../../src/tokens.stylex.ts"

// The components index: every item with a page of its own, by group, filtered by a search. Items
// documented in a guide (setup, locale, themes) stay out: they aren't components.

const listed = categories
	.map((group) => ({ ...group, items: group.items.filter(({ slug }) => itemGuides[slug] === undefined) }))
	.filter(({ items }) => items.length > 0)
const total = listed.reduce((sum, { items }) => sum + items.length, 0)
const hasNative = (slug: string) => multiHost[slug]?.views.native !== undefined || slug in nativeOnly

const HOVER = "@media (hover: hover) and (pointer: fine)"
// 16px text keeps phones from zooming into a focused field
const NARROW = "@media (max-width: 48rem)"

const styles = stylex.create({
	page: { gap: "2rem" },
	child: { minWidth: 0 },
	// the search stays in reach while the list scrolls under it
	tools: { position: "sticky", top: "var(--header-offset)", zIndex: 2, paddingBlock: "0.75rem", marginBlock: "-0.75rem", backgroundColor: color.panel },
	search: {
		display: "flex",
		alignItems: "center",
		gap: "0.5rem",
		flexGrow: 1,
		minWidth: 0,
		maxWidth: { default: "20rem", [NARROW]: "none" },
		paddingInline: "0.75rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus-within": color.lineStrong },
		borderRadius: "0.625rem",
		backgroundColor: color.panel,
		color: color.muted,
		outlineWidth: { default: null, ":focus-within": "2px" },
		outlineStyle: { default: null, ":focus-within": "solid" },
		outlineColor: { default: null, ":focus-within": color.focusRing },
		outlineOffset: { default: null, ":focus-within": "1px" },
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	input: { width: "100%", minWidth: 0, height: "2.25rem", borderWidth: 0, backgroundColor: "transparent", color: color.fg, outline: "none", fontSize: { default: "0.875rem", [NARROW]: "1rem", "@media (pointer: coarse)": "1rem" } },
	empty: { color: color.muted, borderWidth: 1, borderStyle: "dashed", borderColor: color.line, borderRadius: "0.75rem", padding: "1.5rem" },
	group: { display: "grid", gap: "0.5rem", paddingTop: "1.5rem", borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line, scrollMarginTop: "8rem" },
	title: { display: "flex", alignItems: "baseline", gap: "0.5rem", fontSize: "0.9375rem", fontWeight: weight.semibold, letterSpacing: tracking.title },
	count: { color: color.faint, fontSize: "0.8125rem", fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 16rem), 1fr))", columnGap: "1.5rem", marginBlock: 0, marginInline: "-0.75rem", padding: 0, listStyle: "none" },
	card: {
		display: "grid",
		alignContent: "start",
		gap: "0.125rem",
		height: "100%",
		paddingBlock: "0.625rem",
		paddingInline: "0.75rem",
		borderRadius: "0.5rem",
		textDecoration: "none",
		backgroundColor: { default: null, [HOVER]: { default: null, ":hover": color.hover } },
		outlineOffset: { default: null, ":focus-visible": "-2px" },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	name: { display: "flex", alignItems: "center", gap: "0.5rem", color: color.fg, fontSize: "0.875rem", fontWeight: weight.medium },
	toolsRow: { display: "flex", alignItems: "center", gap: "0.75rem" },
	native: {
		flexShrink: 0,
		height: "2.25rem",
		paddingInline: "0.75rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.625rem",
		backgroundColor: { default: color.panel, [HOVER]: { default: color.panel, ":hover": color.hover } },
		color: color.muted,
		fontSize: "0.875rem",
		fontWeight: weight.medium,
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	nativeOn: { borderColor: color.lineStrong, backgroundColor: { default: color.selected, [HOVER]: { default: color.selected, ":hover": color.selected } }, color: color.fg },
	description: { maxWidth: "65ch", color: color.muted, fontSize: "0.8125rem", lineHeight: leading.body, textWrap: "pretty" },
})

const Message = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	ToggledNative: {},
})

export const Catalog = Html.component({
	name: "Catalog",
	model: Schema.Struct({ query: Schema.String, native: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ query: "", native: false }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
		ToggledNative: ($) => $.evolve({ native: (native) => !native }),
	},
	view: (h, { query, native }): View.Content<typeof Message.Type> => {
		const terms = query.toLowerCase().trim()
		const visible = listed
			.map((group) => ({
				...group,
				items: group.items.filter(({ slug, title, description }) => (!native || hasNative(slug)) && `${title} ${slug} ${description} ${group.title}`.toLowerCase().includes(terms)),
			}))
			.filter(({ items }) => items.length > 0)
		const count = visible.reduce((total, { items }) => total + items.length, 0)
		return h.article.attrs({ "data-copy-page": "", ...sx(prose.page, prose.widePage, styles.page) }).children(
			h.header.attrs(sx(prose.heading, styles.child)).children(
				h.div.attrs(sx(prose.titleRow)).children(h.h1.attrs(sx(prose.title)).children("Components"), PageActions(h, componentIndex)),
				h.p.attrs(sx(prose.lede)).children(`${total} components, from buttons to data grids.`),
			),
			h.div.attrs({ "data-copy-skip": "", ...sx(styles.tools, styles.child, styles.toolsRow) }).children(
				h.label.attrs(sx(styles.search)).children(
					Icon(h, "search", 16),
					h.span.attrs(sx(visuallyHidden)).children("Search components"),
					h.input.attrs({ id: "component-search", type: "search", placeholder: "Filter components…", autocomplete: "off", ...sx(styles.input) })
						.value(query).on("input", ({ value }) => Message.Searched({ query: value })),
				),
				// only the pieces that also have an Effect UI Native view
				h.button.attrs({ type: "button", "aria-pressed": `${native}`, title: "Only pieces with an Effect UI Native view", ...sx(styles.native, native && styles.nativeOn) })
					.on("click", Message.ToggledNative()).children("Native"),
			),
			h.p.attrs({ role: "status", ...sx(visuallyHidden) }).children(`${count} of ${total} components`),
			count === 0 ? h.p.attrs(sx(styles.empty, styles.child)).children(native ? "No components with a native view match that search." : "No components match that search.") : null,
			visible.map(({ id, title, items }) =>
				h.section.key(id).attrs({ id, "aria-labelledby": `${id}-title`, ...sx(styles.group, styles.child) }).children(
					h.h2.attrs({ id: `${id}-title`, ...sx(styles.title) }).children(title, h.span.attrs(sx(styles.count)).children(String(items.length))),
					h.ul.attrs(sx(styles.grid)).children(
						items.map((item) => h.li.key(item.slug).children(
							h.a.attrs({ href: componentHref(item.slug), ...sx(styles.card) }).children(
								h.strong.attrs(sx(styles.name)).children(item.title, hasNative(item.slug) && NativeMark(h)),
								h.span.attrs(sx(styles.description)).children(item.description),
							),
						)),
					),
				),
			),
		)
	},
})
