import { type Style, sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"

// K-SETTINGS: a settings page's body, a scrolling column of titled sections, each a heading, a
// sentence about it, an optional control beside the heading, and a card that holds the controls.
// Use SettingList for rows of switches and choices.

export const settingsStyles = stylex.create({
	body: { flexGrow: 1, minHeight: 0, overflowY: "auto" },
	column: {
		display: "flex",
		flexDirection: "column",
		gap: 40,
		maxWidth: 880,
		marginInline: "auto",
		paddingInline: space.xxl,
		paddingTop: 32,
		paddingBottom: 64,
	},
	wide: { maxWidth: 1120 },
	intro: { display: "flex", flexDirection: "column", gap: space.sm },
	title: { margin: 0, fontSize: font.xxl, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	lead: { margin: 0, maxWidth: "68ch", fontSize: font.base, lineHeight: 1.6, color: color.muted },
	section: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	head: { display: "flex", alignItems: "flex-end", gap: space.lg, flexWrap: "wrap" },
	headText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	heading: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	description: { margin: 0, maxWidth: "68ch", fontSize: font.sm, lineHeight: 1.55, color: color.muted },
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		paddingInline: space.xl,
		paddingBlock: space.xs,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	flush: { paddingInline: 0, paddingBlock: 0, overflow: "hidden" },
	padded: { paddingBlock: space.xl, gap: space.xl },
})

/** The page's scrolling body with its title and a sentence about the page. */
export const SettingsBody = <M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly title: string; readonly lead?: string; readonly wide?: boolean; readonly children: C },
) =>
	h.div
		.attrs(sx(settingsStyles.body))
		.children(
			h.div
				.attrs(sx(settingsStyles.column, options.wide === true && settingsStyles.wide))
				.children(
					h.div
						.attrs(sx(settingsStyles.intro))
						.children(
							h.h1.attrs(sx(settingsStyles.title)).children(options.title),
							options.lead !== undefined && h.p.attrs(sx(settingsStyles.lead)).children(options.lead),
						),
					options.children,
				),
		)

/** One titled section; `card` false leaves the children unframed (a table brings its own frame). */
export const SettingsSection = <M, C extends View.Children<M>, A extends View.Children<M> = never>(
	h: Html.H<M>,
	options: {
		readonly title: string
		readonly description?: string
		readonly aside?: A
		readonly card?: "plain" | "padded" | "flush" | false
		readonly style?: Style
		readonly children: C
	},
) => {
	const id = `settings-${options.title.replaceAll(/[^A-Za-z0-9]+/g, "-").toLowerCase()}`
	const card = options.card ?? "plain"
	return h.section
		.attrs({ "aria-labelledby": id, ...sx(settingsStyles.section, options.style) })
		.children(
			h.div
				.attrs(sx(settingsStyles.head))
				.children(
					h.div
						.attrs(sx(settingsStyles.headText))
						.children(
							h.h2.attrs({ id, ...sx(settingsStyles.heading) }).children(options.title),
							options.description !== undefined && h.p.attrs(sx(settingsStyles.description)).children(options.description),
						),
					options.aside,
				),
			card === false
				? options.children
				: h.div
						.attrs(sx(settingsStyles.card, card === "flush" && settingsStyles.flush, card === "padded" && settingsStyles.padded))
						.children(options.children),
		)
}
