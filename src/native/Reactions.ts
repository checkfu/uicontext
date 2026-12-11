import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { compactCount, REACTION_CHOICES } from "../domain/Comment.ts"
import type { Reaction } from "../domain/Comment.ts"
import { labels } from "../locale/labels.ts"
import { reactionsLabels } from "../locale/en/reactions.ts"
import { PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { mix, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export type { Reaction } from "../domain/Comment.ts"

const { t } = labels(reactionsLabels)

// Reactions on a phone: the emoji chips under a message ("👍 3") and a button that opens a sheet of
// emoji to add one. The reader's own reaction is tinted and pressed; a tap on a chip asks to add or
// take back theirs. The app owns the counts and whether the sheet is open; it hears `onToggle`.
//
//   Reactions(h, { reactions: message.reactions, onToggle: (emoji, on) => Msg.Reacted({ emoji, on }),
//     picker: { id: `react-${message.id}`, open, onOpenChange: (open) => Msg.ToggledPicker({ open }) } })

const ADD = "M13.5 7.6A5.6 5.6 0 1 1 8.4 2.4M5.7 9.4a2.8 2.8 0 0 0 4.6 0M6 6.4h.01M10 6.4h.01M12.5 1.5v4M10.5 3.5h4"

const listOf = (names: ReadonlyArray<string>) =>
	names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

const styles = themed((t) => ({
	bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: 5,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.pill,
		backgroundColor: t.color.raised,
	},
	mine: { borderColor: mix(t.color.info, t.color.line, 0.45), backgroundColor: mix(t.color.info, t.color.panel, 0.1) },
	chipPressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	disabled: { opacity: t.state.disabled },
	// fixed shape: an emoji drawn at one size
	emoji: { fontSize: 14, lineHeight: lineOf(t, "label", 14) },
	count: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, fontVariant: ["tabular-nums"] },
	countMine: { color: t.color.info },
	add: { width: t.density.control, height: t.density.control, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center" },
	addPressed: { backgroundColor: t.color.hover },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xxs, justifyContent: "center" },
	choice: { width: 52, height: 52, borderRadius: t.corner.control, alignItems: "center", justifyContent: "center" },
	chosen: { backgroundColor: t.color.selected },
	choicePressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	choiceText: { fontSize: 26, lineHeight: lineOf(t, "title", 26) },
} as const))

export interface ReactionPickerOptions<M> {
	/** unique on the screen: names the sheet */
	readonly id: string
	/** whether the sheet shows */
	readonly open: boolean
	/** the button, Back or a press outside asked to open or close it */
	readonly onOpenChange: (open: boolean) => M
	/** the reader picked an emoji: add theirs, or take it back if it's already theirs */
	readonly onToggle: (emoji: string, on: boolean) => M
	/** what the reader has already reacted with, shown chosen */
	readonly mine?: ReadonlyArray<string> | undefined
	/** the emoji to offer; a common set by default */
	readonly choices?: ReadonlyArray<string> | undefined
}

/** A round button that opens a sheet of emoji; picking one asks to add it (or take it back). */
export const ReactionPicker = <M>(h: Native.H<M>, options: ReactionPickerOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const mine = new Set(options.mine ?? [])
	return [
		Pressable(h, { onPress: options.onOpenChange(!options.open), props: { ...pressFeedback(s.addPressed), hitSlop: 4 } })
			.key(`${options.id}-add`)
			.style(s.add)
			.prop("role", "button")
			.prop("accessibilityLabel", t(h, "reactions.addAReaction"))
			.children(PathIcon(h, ADD, { viewBox: 16, size: 18, color: theme.color.faint })),
		Sheet(h, {
			key: options.id,
			open: options.open,
			title: t(h, "reactions.pickAReaction"),
			onOpenChange: options.onOpenChange,
			children: h.view.style(s.grid).prop("role", "group").prop("accessibilityLabel", t(h, "reactions.pickAReaction")).children(
				...(options.choices ?? REACTION_CHOICES).map((emoji) => {
					const chosen = mine.has(emoji)
					return Pressable(h, { onPress: options.onToggle(emoji, !chosen), props: { ...pressFeedback(s.choicePressed) } })
						.key(emoji)
						.style({ ...s.choice, ...(chosen ? s.chosen : {}) })
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "reactions.reactWithEmoji", { emoji }))
						.prop("accessibilityState", a11yState({ selected: chosen }))
						.children(h.text.style(s.choiceText).prop("importantForAccessibility", "no").children(emoji))
				}),
			),
		}),
	]
}

export interface ReactionsOptions<M> {
	/** each emoji with its count, who reacted, and whether the reader did */
	readonly reactions: ReadonlyArray<Reaction>
	/** the reader pressed a chip: `on` adds theirs, false takes it back */
	readonly onToggle: (emoji: string, on: boolean) => M
	/** a picker after the chips, to add a new one */
	readonly picker?: Omit<ReactionPickerOptions<M>, "onToggle" | "mine"> | undefined
	/** "react" when the reader may react; read-only chips without it */
	readonly can?: ReadonlyArray<"react"> | undefined
}

/** The chips under a message, and the picker to add one. */
export const Reactions = <M>(h: Native.H<M>, options: ReactionsOptions<M>) => {
	const canReact = options.can === undefined || options.can.includes("react")
	if (options.reactions.length === 0 && (options.picker === undefined || !canReact)) return null
	const s = styles(themeOf(h))
	return h.view.style(s.bar).prop("role", "group").prop("accessibilityLabel", t(h, "reactions.reactions")).children(
		...options.reactions.map((r) => {
			const who = r.names === undefined || r.names.length === 0 ? `${r.count}` : listOf(r.names)
			return Pressable(h, { ...(canReact ? { onPress: options.onToggle(r.emoji, !r.mine) } : {}), props: { disabled: !canReact, ...pressFeedback(s.chipPressed) } })
				.key(r.emoji)
				.style({ ...s.chip, ...(r.mine ? s.mine : {}), ...(canReact ? {} : s.disabled) })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "reactions.emojiCountWhoReacted", { emoji: r.emoji, count: r.count, who, value: r.mine ? t(h, "reactions.includingYou") : "" }))
				.prop("accessibilityState", a11yState({ selected: r.mine, disabled: !canReact }))
				.children(
					h.text.style(s.emoji).prop("importantForAccessibility", "no").children(r.emoji),
					h.text.style({ ...s.count, ...(r.mine ? s.countMine : {}) }).prop("importantForAccessibility", "no").children(compactCount(r.count)),
				)
		}),
		...(options.picker !== undefined && canReact
			? ReactionPicker(h, { ...options.picker, onToggle: options.onToggle, mine: options.reactions.filter((r) => r.mine).map((r) => r.emoji) })
			: []),
	)
}
