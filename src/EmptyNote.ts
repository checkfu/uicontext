import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"

// EmptyNote: the quiet line a panel shows when it has nothing to list: "No related deals", "No
// unread messages", with one optional action to fix it ("Add a deal"). For a whole page with
// nothing on it, the kit's Empty state is the bigger fit; this is for a section of a page.
//
//   EmptyNote(h, { text: "No open tickets for this customer." })
//   EmptyNote(h, { text: "No tasks due this week.", action: { label: "Add a task", onPress: Msg.AddedTask() } })

const styles = stylex.create({
	root: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.sm,
		rowGap: space.xs,
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.md,
		fontSize: font.sm,
		lineHeight: leading.body,
		color: color.muted,
		textWrap: "pretty",
	},
	framed: {
		justifyContent: "center",
		textAlign: "center",
		paddingBlock: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		borderRadius: corner.card,
	},
	icon: { display: "inline-flex", flexShrink: 0, color: color.faint },
	action: {
		position: "relative",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: weight.medium,
		textDecorationLine: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textUnderlineOffset: 3,
		cursor: "pointer",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "text-decoration-color, transform",
		transitionDuration: motion.fast,
		// a finger gets 44px around the words
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
})

/** A message to send, or a link to follow. */
export type EmptyNoteAction<M> = { readonly label: string; readonly onPress: M } | { readonly label: string; readonly href: string }

export interface EmptyNoteOptions<M> {
	/** What isn't there, as a sentence: "No open tickets for this customer." */
	readonly text: string
	/** The one thing to do about it. */
	readonly action?: EmptyNoteAction<M> | undefined
	/** A small icon before the text. */
	readonly icon?: View.Content<M> | undefined
	/** A dashed outline around it, centered: for a slot that's waiting to be filled. */
	readonly framed?: boolean | undefined
	readonly style?: Style | undefined
}

/** A one-line note that a section has nothing to show, with an optional action. */
export const EmptyNote = <M>(h: Html.H<M>, options: EmptyNoteOptions<M>): View.Content<M> => {
	const { action } = options
	return h.p.attrs(sx(styles.root, options.framed && styles.framed, options.style)).children(
		options.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(options.icon),
		h.span.attrs({ dir: "auto" }).children(options.text),
		action === undefined
			? null
			: "href" in action
			? h.a.attrs({ href: action.href, ...sx(styles.action) }).children(action.label)
			: h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", action.onPress).children(action.label),
	)
}
