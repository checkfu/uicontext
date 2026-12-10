import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { PersonaAvatar } from "../../../native/Persona.ts"
import { RowSeparator } from "../../../native/Separator.ts"
import { LARGE_TEXT, themed, themeOf, pressFeedback } from "../../../native/Theme.ts"
import { sentences } from "../../../domain/Format.ts"
import type { Bot } from "../domain/Bot.ts"

// One line of a list on a phone: a bot's face (its persona), a title, a line of state under it and a time at the
// end. The whole row opens where you act on it.

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + 12, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	line: { ...t.type.body, color: t.color.muted },
	when: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	end: { alignItems: "flex-end", gap: t.space.xs },
	unreadTitle: { fontWeight: t.weight.semibold },
	// unread is blue, as in the platform's own lists
	unreadDot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.info },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.sm },
	empty: { ...t.type.body, color: t.color.faint, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm },
} as const))

export interface RowOptions<M> {
	readonly key: string
	readonly bot: Bot | undefined
	readonly title: string
	readonly line: string
	readonly when?: string | undefined
	readonly onPress: M
	readonly testID?: string | undefined
	/** false when the row is about something the bot made (a page, a report): its face shows no state, so no dot says it needs you */
	readonly showState?: boolean | undefined
	/** something came in the person hasn't read: a dot at the end, and the title weighs more */
	readonly unread?: boolean | undefined
}

export const Row = <M>(h: Native.H<M>, o: RowOptions<M>) => {
	const t = themeOf(h)
	const s = styles(t)
	const state = o.bot === undefined || o.bot.paused || o.showState === false ? "idle" : o.bot.state
	// the dot is drawn, so the row also says it in words
	const dot = state === "waiting" ? "Needs you" : state === "blocked" ? "Can’t go on" : undefined
	// at the largest text sizes the time goes under the line, so the title keeps the row's width
	const stacked = t.textScale >= LARGE_TEXT
	const when = o.when !== undefined && h.text.style(s.when).prop("testID", "row-when").children(o.when)
	return Pressable(h, { onPress: o.onPress, props: { ...pressFeedback(s.pressed) } })
		.key(o.key)
		.style(s.row)
		.prop("role", "button")
		.prop("accessibilityLabel", sentences([o.title, o.unread === true ? "Unread" : undefined, o.line, dot, o.when]))
		.prop("testID", o.testID)
		.children(
			// the face says what the bot is doing: it bobs while it works, a dot when it needs you
			o.bot !== undefined && PersonaAvatar(h, { persona: o.bot.persona, size: "lg", state }),
			h.view.style(s.text).children(
				h.text.style(o.unread === true ? { ...s.title, ...s.unreadTitle } : s.title).prop("numberOfLines", stacked ? 2 : 1).children(o.title),
				o.line !== "" && h.text.style(s.line).prop("numberOfLines", 2).children(o.line),
				stacked && when,
			),
			((!stacked && o.when !== undefined) || o.unread === true) && h.view.style(s.end).children(
				!stacked && when,
				o.unread === true && h.view.style(s.unreadDot).prop("importantForAccessibility", "no"),
			),
			// from the text's edge: the face hangs in the margin
			RowSeparator(h, { inset: o.bot === undefined ? t.space.xl : t.space.xl + 44 + t.space.md }),
		)
}

/** A section's heading, with how many rows it holds. */
export const Heading = <M>(h: Native.H<M>, key: string, title: string, count?: number) =>
	h.text.key(key).style(styles(themeOf(h)).heading).prop("role", "heading").children(count !== undefined && count > 0 ? `${title} · ${count}` : title)

/** What a section says when it has no rows. */
export const Empty = <M>(h: Native.H<M>, key: string, text: string) => h.text.key(key).style(styles(themeOf(h)).empty).children(text)
