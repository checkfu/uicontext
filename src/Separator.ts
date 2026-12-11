import type { Html } from "effect/ui/html"
import { Separator as KitSeparator } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, font, space, stroke, tracking, weight } from "./tokens.stylex.ts"

// Separator: a thin line between things: sections of a settings page, groups in a sidebar, links in
// a footer row. With words it says how the two sides relate: "or" between Continue with email and
// Continue with a passkey, "Today" in a message list, "New" above unread replies.
//
//   Separator(h)
//   Separator(h, { label: "or" })
//   Separator(h, { orientation: "vertical" })
//
// It's the kit's Separator: role="separator" for a screen reader, or no role when `decorative`, for a
// line that only draws a border. Words on it are read as they are.

const styles = stylex.create({
	line: { flexShrink: 0, borderWidth: 0, backgroundColor: color.line },
	horizontal: { blockSize: stroke.hairline, inlineSize: "100%" },
	vertical: { inlineSize: stroke.hairline, alignSelf: "stretch", minBlockSize: "1em" },
	spaced: { marginBlock: space.lg },
	spacedVertical: { marginInline: space.md },
	labelled: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		letterSpacing: tracking.label,
		"::before": { content: "''", flexGrow: 1, blockSize: stroke.hairline, backgroundColor: color.line },
		"::after": { content: "''", flexGrow: 1, blockSize: stroke.hairline, backgroundColor: color.line },
	},
	start: { "::before": { flexGrow: 0, inlineSize: space.lg } },
	accent: { color: color.danger, "::before": { backgroundColor: color.danger }, "::after": { backgroundColor: color.danger } },
	words: { flexShrink: 0, whiteSpace: "nowrap" },
})

export interface SeparatorOptions {
	readonly orientation?: "horizontal" | "vertical" | undefined
	/** Words on the line: "or", "Today", "New". */
	readonly label?: string | undefined
	/** Where the words sit; `center` by default. */
	readonly align?: "center" | "start" | undefined
	/** The line in the danger color, for "New" above unread messages. */
	readonly tone?: "accent" | undefined
	/** Room above and below (or beside, when vertical). */
	readonly spaced?: boolean | undefined
	/** Only draws a line: no role for a screen reader. */
	readonly decorative?: boolean | undefined
	readonly style?: Style | undefined
}

/** A thin line between things, with optional words on it. */
export const Separator = <M>(h: Html.H<M>, options: SeparatorOptions = {}) => {
	const orientation = options.orientation ?? "horizontal"
	const vertical = orientation === "vertical"
	const element = KitSeparator(h, { props: { orientation } }).attrs(options.decorative === true ? { role: "none" } : {})
	if (options.label !== undefined && !vertical)
		return element
			.attrs(sx(styles.labelled, options.align === "start" && styles.start, options.tone === "accent" && styles.accent, options.spaced && styles.spaced, options.style))
			.children(h.span.attrs(sx(styles.words)).children(options.label))
	return element.attrs(
		sx(styles.line, vertical ? styles.vertical : styles.horizontal, options.spaced === true && (vertical ? styles.spacedVertical : styles.spaced), options.style),
	)
}
