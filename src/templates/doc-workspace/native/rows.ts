import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { RowSeparator } from "../../../native/Separator.ts"
import { themed, themeOf, pressFeedback } from "../../../native/Theme.ts"

// A row that opens a page, shared by the phone's lists: its icon, title, a line under it, and the
// time at the end.

export interface PageRowOptions<M> {
	readonly key: string
	readonly icon: string
	readonly title: string
	readonly detail?: string | undefined
	readonly when?: string | undefined
	readonly onPress: M
	/** a long press: the row's actions */
	readonly onLongPress?: M | undefined
	/** after the text: a Restore button */
	readonly end?: Native.NoTextInput<M>
	readonly testID?: string | undefined
	/** not read yet: its title in bold and a dot at the end */
	readonly unread?: boolean | undefined
}

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	icon: { fontSize: t.font.lg, width: 28, textAlign: "center" },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	when: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	detail: { ...t.type.body, color: t.color.muted },
	unread: { fontWeight: t.weight.semibold },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
} as const))

export const PageRow = <M>(h: Native.H<M>, options: PageRowOptions<M>) => {
	const t = themeOf(h)
	const s = styles(t)
	return Pressable(h, { onPress: options.onPress, ...(options.onLongPress === undefined ? {} : { onLongPress: options.onLongPress }), props: { ...pressFeedback(s.pressed) } })
		.key(options.key)
		.style(s.row)
		.prop("role", "link")
		.prop("accessibilityLabel", [options.unread === true ? `Unread: ${options.title}` : options.title, options.detail, options.when].filter((x) => x !== undefined && x !== "").join(". "))
		.prop("testID", options.testID ?? options.key)
		.children(
			h.text.style(s.icon).prop("importantForAccessibility", "no").children(options.icon),
			h.view.style(s.text).children(
				h.view.style(s.top).children(
					h.text.style({ ...s.title, ...(options.unread === true ? s.unread : {}) }).prop("numberOfLines", 1).children(options.title || "Untitled"),
					options.when !== undefined && h.text.style(s.when).children(options.when),
				),
				options.detail !== undefined && options.detail !== "" && h.text.style(s.detail).prop("numberOfLines", 2).children(options.detail),
			),
			options.unread === true && h.view.style(s.dot).prop("importantForAccessibility", "no"),
			options.end,
			// from the title's edge: the icon hangs in the margin
			RowSeparator(h, { inset: t.space.xl + 28 + t.space.md }),
		)
}

export const listStyles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))
