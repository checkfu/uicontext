import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { chatFindLabels } from "../locale/en/chatFind.ts"
import { Button } from "./Button.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export * from "../ChatFind.core.ts"

const { t } = labels(chatFindLabels)

// Find in Chat on a phone, as in the browser's ChatFind.ts: a search field over the conversation, "3 of
// 12", Previous and Next, and Done. The keyboard's Search key goes to the previous (older) match. The
// screen keeps the query and the match shown, scrolls its list to the match's row and marks that row.
//
//   FindBar(h, { query, index, total: matches.length, edited: (query) => Msg.EditedFind({ query }),
//     stepped: (by) => Msg.SteppedFind({ by }), closed: () => Msg.ClosedFind() })

export interface FindBarOptions<M> {
	readonly query: string
	/** the match shown, in reading order from 0 */
	readonly index: number
	readonly total: number
	readonly edited: (query: string) => M
	/** -1 goes to the previous (older) match, 1 to the next */
	readonly stepped: (by: 1 | -1) => M
	readonly closed: () => M
}

const styles = themed((t) => ({
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	field: { flex: 1, minWidth: 0 },
	count: { ...t.type.meta, minWidth: 56, textAlign: "right", color: t.color.muted, fontVariant: ["tabular-nums"] },
	none: { ...t.type.meta, minWidth: 56, textAlign: "right", color: t.color.faint },
} as const))

/** The strip over a conversation that finds words in it. */
export const FindBar = <M>(h: Native.H<M>, o: FindBarOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const searching = o.query.trim() !== ""
	const arrow = (by: 1 | -1) => Button(h, {
		label: by === -1 ? t(h, "chatFind.previous") : t(h, "chatFind.next"),
		iconOnly: true, emphasis: "ghost", size: "sm", disabled: o.total === 0,
		icon: by === -1 ? PathIcon(h, "m6 15 6-6 6 6", { size: 16, color: theme.color.fg }) : Icon(h, "chevronDown", { size: 16, color: theme.color.fg }),
		onPress: o.stepped(by),
	})
	return h.view.style(s.bar).prop("accessibilityLabel", t(h, "chatFind.label")).children(
		h.view.style(s.field).children(TextField(h, {
			key: "chat-find", label: t(h, "chatFind.label"), hideLabel: true, placeholder: t(h, "chatFind.label"), value: o.query, size: "sm",
			autoFocus: true, autoCapitalize: "none", returnKey: "search", onChange: o.edited, onSubmit: o.stepped(-1), testID: "chat-find",
		})),
		h.text.style(o.total === 0 ? s.none : s.count).prop("accessibilityLiveRegion", "polite").children(
			!searching ? "" : o.total === 0 ? t(h, "chatFind.none") : t(h, "chatFind.count", { index: String(o.index + 1), total: String(o.total) }),
		),
		arrow(-1),
		arrow(1),
		Button(h, { label: t(h, "chatFind.close"), iconOnly: true, emphasis: "ghost", size: "sm", icon: Icon(h, "close", { size: 16, color: theme.color.fg }), onPress: o.closed() }),
	)
}
