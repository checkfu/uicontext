import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

// Messaging: the pieces of a one-to-one conversation with an agent, as a messaging app draws it.
//
//   Bubble       one message: yours on the end side in ink (or a tint), the agent's on the start
//                side in a quiet gray; @mentions of other agents stand out
//   ThreadEvent  a line for what happened, centered and quiet: "Created routine · Morning briefing",
//                "Asked Inbox", "Handed to Calendar"
//   TimeDivider  when the conversation picked up again: "Today, 2:41 PM"
//
// Bubbles in a row from one side sit close; put a `BubbleGroup` around them. Long words and
// addresses wrap; your line breaks are kept.

const enter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(4px)" }, to: { opacity: 1, transform: "none" } })
const fade = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })

const styles = stylex.create({
	group: { display: "flex", flexDirection: "column", gap: 3, minWidth: 0 },
	mineGroup: { alignItems: "flex-end" },
	theirsGroup: { alignItems: "flex-start" },
	bubble: {
		boxSizing: "border-box",
		// as wide as its words, up to three quarters of the thread
		width: "fit-content",
		maxWidth: "min(75%, 34rem)",
		paddingBlock: 9,
		paddingInline: 14,
		borderRadius: `calc(${corner.card} + 6px)`,
		fontSize: 15,
		lineHeight: 1.45,
		// break-word, not anywhere: anywhere shrinks a short bubble to one letter per line
		overflowWrap: "break-word",
		minWidth: 0,
		animationName: { default: enter, "@media (prefers-reduced-motion: reduce)": fade },
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	wide: { maxWidth: "100%", width: "min(100%, 34rem)" },
	text: { whiteSpace: "pre-wrap" },
	ink: { backgroundColor: color.fg, color: color.panel },
	tint: { backgroundColor: `color-mix(in srgb, ${color.info} 14%, ${color.panel})`, color: color.fg },
	theirs: { backgroundColor: color.selected, color: color.fg },
	mention: { fontWeight: 600, color: color.info },
	mentionInk: { color: "inherit", textDecorationLine: "underline", textDecorationThickness: 1, textUnderlineOffset: 3 },
	event: {
		display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: space.sm, rowGap: 2,
		marginBlock: space.sm, paddingInline: space.xl, color: color.faint, fontSize: font.sm, textAlign: "center",
		animationName: fade, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	subject: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0, color: color.muted, fontWeight: 500,
		textDecoration: "none", borderRadius: corner.tag, overflowWrap: "anywhere" },
	subjectLink: { padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer",
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	icon: { flexShrink: 0 },
	divider: { display: "block", marginBlock: space.lg, color: color.faint, fontSize: font.xs, fontWeight: 500, textAlign: "center", fontVariantNumeric: "tabular-nums" },
})

const icons = {
	routine: "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 1.5",
	handoff: "M5 12h13m-5-5 5 5-5 5",
	message: "M4 5h16v11H9l-5 4V5Z",
	check: "m5 12 4 4L19 6",
	pause: "M9 6v12m6-12v12",
	memory: "M12 3v18M5 7l7-4 7 4v10l-7 4-7-4Z",
} as const
export type ThreadEventIcon = keyof typeof icons

/** Splits text at "@Name" for each of `names`, longest first, so "@Inbox Triage" wins over "@Inbox". */
export const splitMentions = (text: string, names: ReadonlyArray<string>): ReadonlyArray<{ readonly text: string; readonly mention: boolean }> => {
	const sorted = [...names].filter((n) => n.trim() !== "").sort((a, b) => b.length - a.length)
	if (sorted.length === 0) return [{ text, mention: false }]
	const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
	const pattern = new RegExp(`@(?:${sorted.map(escape).join("|")})`, "gu")
	const parts: Array<{ text: string; mention: boolean }> = []
	let last = 0
	for (const match of text.matchAll(pattern)) {
		if (match.index > last) parts.push({ text: text.slice(last, match.index), mention: false })
		parts.push({ text: match[0], mention: true })
		last = match.index + match[0].length
	}
	if (last < text.length) parts.push({ text: text.slice(last), mention: false })
	return parts
}

export interface BubbleOptions<M, C extends View.Children<M>> {
	/** the reader's own message: on the end side */
	readonly mine?: boolean
	/** how your own bubbles look: ink (dark on light) or a soft tint; ink by default */
	readonly tone?: "ink" | "tint"
	/** plain text, line breaks kept, with `mentions` picked out */
	readonly text?: string
	/** agents' names to pick out when the text says "@Name" */
	readonly mentions?: ReadonlyArray<string>
	/** rich content instead of `text`: a reply's Markdown */
	readonly children?: C
	/** take the full width the group allows: a bubble holding a card */
	readonly wide?: boolean
	readonly style?: Style
}

/** One message as a bubble. */
export const Bubble = <M, C extends View.Children<M> = []>(h: Html.H<M>, options: BubbleOptions<M, C>) => {
	const mine = options.mine === true
	const tone = mine ? (options.tone ?? "ink") : "theirs"
	const parts = options.text === undefined ? [] : splitMentions(options.text, options.mentions ?? [])
	return h.div.attrs(sx(styles.bubble, styles[tone], options.wide && styles.wide, options.text !== undefined && styles.text, options.style)).children(
		parts.map((part, index) => part.mention
			? h.strong.key(`m${index}`).attrs(sx(styles.mention, tone === "ink" && styles.mentionInk)).children(part.text)
			: part.text),
		options.children,
	)
}

/** Bubbles in a row from one side, close together. */
export const BubbleGroup = <M, C extends View.Children<M>>(h: Html.H<M>, options: { readonly mine?: boolean; readonly children: C }) =>
	h.div.attrs(sx(styles.group, options.mine === true ? styles.mineGroup : styles.theirsGroup)).children(options.children)

export interface ThreadEventOptions<M> {
	/** what happened, as a short phrase: "Created routine", "Asked", "Handed to" */
	readonly text: string
	/** what it happened to: a routine's name, an agent's name */
	readonly subject?: string
	readonly icon?: ThreadEventIcon
	/** opens the subject: the routine, the other agent's conversation */
	readonly href?: string
	readonly onSelect?: M
}

/** A quiet line in the conversation for something that happened, not something said. */
export const ThreadEvent = <M>(h: Html.H<M>, options: ThreadEventOptions<M>) => {
	const icon = options.icon !== undefined && h.svg.attrs({
		width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round",
		"stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon),
	}).children(h.path.attr("d", icons[options.icon]))
	const subject = options.subject === undefined
		? undefined
		: options.href !== undefined
			? h.a.attrs({ href: options.href, ...sx(styles.subject, styles.subjectLink) }).children(icon, options.subject)
			: options.onSelect !== undefined
				? h.button.attrs({ type: "button", ...sx(styles.subject, styles.subjectLink) }).on("click", options.onSelect).children(icon, options.subject)
				: h.span.attrs(sx(styles.subject)).children(icon, options.subject)
	return h.p.attrs({ role: "note", ...sx(styles.event) }).children(
		options.subject === undefined && icon,
		h.span.children(options.text),
		subject,
	)
}

/** When the conversation picked up again: "Today, 2:41 PM", "Yesterday". */
export const TimeDivider = <M>(h: Html.H<M>, label: string, at?: string) =>
	h.time.attrs({ datetime: at, ...sx(styles.divider) }).children(label)
