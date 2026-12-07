import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatTime, type TimeFormat } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { messagingLabels } from "./locale/en/messaging.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

const { t } = labels(messagingLabels)

// Messaging: the pieces of a one-to-one conversation with an agent, as a messaging app draws it.
//
//   Bubble       one message: yours on the end side in ink (or a tint), the agent's on the start
//                side in a quiet gray; @mentions of other agents stand out
//   ThreadEvent  a line for what happened, centered and quiet: "Created routine · Morning briefing",
//                "Asked Inbox", "Handed to Calendar"
//   TimeDivider  when the conversation picked up again: "Today, 2:41 PM"
//   Receipt      under your last message: Sending…, Sent, Delivered, Read 2:41 PM, or Not sent with Retry
//   SeenBy       under the last message people have read: their faces and "Seen by Maya and Tom"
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
	receipt: {
		display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.xs, marginBlockStart: 2,
		color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums",
	},
	receiptStart: { justifyContent: "flex-start" },
	readTone: { color: color.info },
	failedTone: { color: color.danger },
	retry: {
		position: "relative", padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: "inherit", fontWeight: 600,
		color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.info } }, cursor: "pointer", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	faces: { display: "inline-flex", flexShrink: 0 },
	face: { display: "inline-flex", marginInlineStart: { default: -4, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	seenText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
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

/** Where one of your messages has got to. */
export const DeliveryStatus = Schema.Literals(["sending", "sent", "delivered", "read", "failed"])
export type DeliveryStatus = typeof DeliveryStatus.Type

const receiptIcons: Record<DeliveryStatus, string> = {
	sending: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l2.5 1.5",
	sent: "m5 12.5 4 4L19 7",
	delivered: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	read: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	failed: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3.5v.01",
}

export interface ReceiptOptions<M> extends TimeFormat {
	readonly status: DeliveryStatus
	/** when it was read (ISO): "Read 2:41 PM" */
	readonly at?: string
	/** sends a failed message again */
	readonly onRetry?: M
	/** on the start side, under someone else's message; the end side by default */
	readonly start?: boolean
}

/**
 * Where your message has got to, in words with a mark beside them: one check sent, two delivered,
 * two in color read. Put it under your last message; a failed one says so and offers Retry.
 */
export const Receipt = <M>(h: Html.H<M>, options: ReceiptOptions<M>) => {
	const { status } = options
	const words = status === "read" && options.at !== undefined
		? t(h, "messaging.readAt", { time: formatTime(options.at, { locale: localeOf(h, options.locale), timeZone: options.timeZone }, { timeStyle: "short" }) })
		: t(h, `messaging.${status}`)
	return h.p.attrs({
		// a change of status is read out once, politely; a failure as soon as it happens
		role: status === "failed" ? "alert" : "status",
		...sx(styles.receipt, options.start && styles.receiptStart, status === "read" && styles.readTone, status === "failed" && styles.failedTone),
	}).children(
		h.svg.attrs({
			width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round",
			"stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon),
		}).children(h.path.attr("d", receiptIcons[status])),
		h.span.children(words),
		status === "failed" && options.onRetry !== undefined &&
			h.button.attrs({ type: "button", ...sx(styles.retry) }).on("click", options.onRetry).children(t(h, "messaging.retry")),
	)
}

export interface SeenByOptions {
	/** who has read up to here, most recent first */
	readonly people: ReadonlyArray<{ readonly id: string; readonly name: string; readonly kind?: string }>
	/** names to spell out before "and 3 others"; two by default */
	readonly names?: number
	/** faces to show; four by default */
	readonly faces?: number
	/** a conversation of two: "Seen", without the name */
	readonly direct?: boolean
	/** on the start side; the end side by default */
	readonly start?: boolean
	readonly locale?: string
}

/** "Maya, Tom and 3 others": names spelled out, the rest counted. */
export const seenNames = (from: object, names: ReadonlyArray<string>, shown = 2, locale?: string): string => {
	const list = new Intl.ListFormat(locale, { type: "conjunction" })
	// one name left over reads better spelled out than as "1 other"
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	return list.format(rest === 0 ? spelled : [...spelled, countLabel(from, rest, "other", locale)])
}

/** Who has read up to this message: their faces, and "Seen by Maya and Tom". */
export const SeenBy = <M>(h: Html.H<M>, options: SeenByOptions) => {
	const people = options.people
	if (people.length === 0) return null
	const locale = localeOf(h, options.locale)
	const words = options.direct === true ? t(h, "messaging.seen") : t(h, "messaging.seenBy", { names: seenNames(h, people.map((p) => p.name), options.names ?? 2, locale) })
	return h.p.attrs({ title: options.direct === true ? undefined : people.map((p) => p.name).join(", "), ...sx(styles.receipt, options.start && styles.receiptStart) }).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
			...people.slice(0, options.faces ?? 4).map((p) =>
				h.span.key(p.id).attrs(sx(styles.face)).children(Avatar(h, { id: p.id, name: p.name, agent: p.kind === "agent", app: p.kind !== undefined && p.kind !== "person" && p.kind !== "agent" }, 16))),
		),
		h.span.attrs(sx(styles.seenText)).children(words),
	)
}
