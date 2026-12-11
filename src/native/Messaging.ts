import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { splitMentions } from "../Mention.ts"
import { PathIcon } from "./Icon.ts"
import { mix, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"

// Messaging on a phone: the pieces of a one-to-one conversation with an agent.
//
//   Bubble       one message: yours on the end side in ink (or a tint), the agent's on the start side
//   BubbleGroup  bubbles in a row from one side, close together
//   ThreadEvent  a quiet centered line for what happened: "Created routine · Morning briefing"
//   TimeDivider  when the conversation picked up again: "Today, 2:41 PM"

const icons = {
	routine: "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 1.5",
	handoff: "M5 12h13m-5-5 5 5-5 5",
	message: "M4 5h16v11H9l-5 4V5Z",
	check: "m5 12 4 4L19 6",
	pause: "M9 6v12m6-12v12",
	memory: "M12 3v18M5 7l7-4 7 4v10l-7 4-7-4Z",
} as const
export type ThreadEventIcon = keyof typeof icons

const styles = themed((t) => ({
	group: { gap: 3, minWidth: 0 },
	mineGroup: { alignItems: "flex-end" },
	theirsGroup: { alignItems: "flex-start" },
	bubble: { maxWidth: "80%", paddingVertical: 9, paddingHorizontal: 14, borderRadius: t.corner.card + 6, borderCurve: "continuous" },
	wide: { maxWidth: "100%", alignSelf: "stretch" },
	ink: { backgroundColor: t.color.fg },
	tint: { backgroundColor: mix(t.color.info, t.color.panel, 0.14) },
	theirs: { backgroundColor: t.color.selected },
	text: { ...t.type.body, fontSize: t.font.lg, lineHeight: lineOf(t, "label", t.font.lg), color: t.color.fg },
	inkText: { color: t.color.panel },
	mention: { fontWeight: t.weight.semibold, color: t.color.info },
	mentionInk: { color: t.color.panel, textDecorationLine: "underline" },
	event: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: t.space.sm, marginVertical: t.space.sm, paddingHorizontal: t.space.xl },
	eventText: { ...t.type.meta, color: t.color.faint, textAlign: "center" },
	subject: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: 28 },
	subjectText: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	pressed: { opacity: t.state.pressed },
	divider: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.faint, textAlign: "center", marginVertical: t.space.lg, fontVariant: ["tabular-nums"] },
} as const))

export interface BubbleOptions<M, R = never> {
	/** the reader's own message: on the end side */
	readonly mine?: boolean | undefined
	/** how your own bubbles look: ink (dark on light) or a soft tint; ink by default */
	readonly tone?: "ink" | "tint" | undefined
	/** plain text, line breaks kept, with `mentions` picked out */
	readonly text?: string | undefined
	/** agents' names to pick out when the text says "@Name" */
	readonly mentions?: ReadonlyArray<string> | undefined
	/** rich content instead of `text`: a card */
	readonly children?: Native.NoTextInput<M, R> | undefined
	/** take the full width the group allows: a bubble holding a card */
	readonly wide?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** One message as a bubble. */
export const Bubble = <M, R = never>(h: Native.H<M>, options: BubbleOptions<M, R>) => {
	const s = styles(themeOf(h))
	const tone = options.mine === true ? (options.tone ?? "ink") : "theirs"
	const ink = tone === "ink"
	const parts = options.text === undefined ? [] : splitMentions(options.text, options.mentions ?? [])
	return h.view
		.style({ ...s.bubble, ...s[tone], ...(options.wide === true ? s.wide : {}) })
		.prop("testID", options.testID)
		.children(
			parts.length > 0 &&
				h.text.style({ ...s.text, ...(ink ? s.inkText : {}) }).children(
					...parts.map((part, index) =>
						part.mention ? h.text.key(`m${index}`).style({ ...s.mention, ...(ink ? s.mentionInk : {}) }).children(part.text) : part.text,
					),
				),
			options.children,
		)
}

/** Bubbles in a row from one side, close together. */
export const BubbleGroup = <M, R = never>(h: Native.H<M>, options: { readonly mine?: boolean; readonly children: Native.NoTextInput<M, R> }) => {
	const s = styles(themeOf(h))
	return h.view.style({ ...s.group, ...(options.mine === true ? s.mineGroup : s.theirsGroup) }).children(options.children)
}

export interface ThreadEventOptions<M> {
	/** what happened, as a short phrase: "Created routine", "Asked", "Handed to" */
	readonly text: string
	/** what it happened to: a routine's name, an agent's name */
	readonly subject?: string | undefined
	readonly icon?: ThreadEventIcon | undefined
	/** opens the subject: the routine, the other agent's conversation */
	readonly onSelect?: M | undefined
}

/** A quiet line in the conversation for something that happened, not something said. */
export const ThreadEvent = <M>(h: Native.H<M>, options: ThreadEventOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const icon = options.icon !== undefined && PathIcon(h, icons[options.icon], { viewBox: 24, size: 13, color: theme.color.faint })
	const words = options.subject === undefined ? options.text : `${options.text} ${options.subject}`
	const subject =
		options.subject === undefined
			? undefined
			: options.onSelect !== undefined
				? Pressable(h, { onPress: options.onSelect, props: { ...pressFeedback(s.pressed), hitSlop: 8 } })
						.style(s.subject)
						.prop("role", "link")
						.prop("accessibilityLabel", options.subject)
						.children(icon, h.text.style(s.subjectText).children(options.subject))
				: h.view.style(s.subject).children(icon, h.text.style(s.subjectText).children(options.subject))
	return h.view
		.style(s.event)
		.prop("accessible", options.onSelect === undefined)
		.prop("accessibilityLabel", options.onSelect === undefined ? words : undefined)
		.children(options.subject === undefined && icon, h.text.style(s.eventText).children(options.text), subject)
}

/** When the conversation picked up again: "Today, 2:41 PM", "Yesterday". */
export const TimeDivider = <M>(h: Native.H<M>, label: string) => h.text.style(styles(themeOf(h)).divider).prop("role", "heading").children(label)
