import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { countLabel, labels } from "../locale/labels.ts"
import { trashListLabels } from "../locale/en/trashList.ts"
import { daysLeft, KEEP_DAYS, restorable, type TrashEntry } from "../domain/Trash.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { RowSeparator } from "./Separator.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export type { TrashEntry } from "../domain/Trash.ts"

const { t: say } = labels(trashListLabels)

// Trash List on a phone: deleted records, the most recent first, as rows in a card, each with
// Restore and how many days it has left. With `keepDays` null it lists archived records. The rules
// are src/domain/Trash.ts; the app keeps the records.
//
//   TrashList(h, { label: "Deleted issues", entries, now, onRestore: (id) => Msg.Restored({ id }) })

export interface TrashListOptions<M> {
	readonly label: string
	readonly entries: ReadonlyArray<TrashEntry>
	readonly now: string
	readonly keepDays?: number | null | undefined
	readonly onRestore: (id: string) => M
	readonly restoreLabel?: string | undefined
	readonly onOpen?: ((id: string) => M) | undefined
	readonly onDelete?: ((id: string) => M) | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.lg, paddingEnd: t.space.sm },
	main: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: t.density.listRow, paddingVertical: t.space.md },
	glyph: { paddingTop: 3 },
	text: { flex: 1, gap: t.space.xxs },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	untitled: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	soon: { color: t.color.danger },
	pressed: { backgroundColor: t.color.hover },
} as const))

export const TrashList = <M>(h: Native.H<M>, options: TrashListOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const keep = options.keepDays === undefined ? KEEP_DAYS : options.keepDays
	const entries = restorable(options.entries, options.now, keep)
	return h.view.style(s.list).prop("accessibilityLabel", options.label).prop("testID", options.testID).children(...entries.map((entry, i) => {
		const name = entry.heading ?? say(h, "trashList.untitled")
		const left = keep === null ? null : daysLeft(entry.at, options.now, keep)
		const meta = [entry.meta, left === null ? undefined : say(h, "trashList.left", { days: countLabel(h, left, "day") })].filter((m) => m !== undefined && m !== "").join(" · ")
		const body = [
			entry.glyph !== undefined && h.view.key("glyph").style(s.glyph).children(GlyphView(h, entry.glyph, 14)),
			h.view.key("text").style(s.text).children(
				h.text.style(entry.heading === null ? { ...s.heading, ...s.untitled } : s.heading).prop("numberOfLines", 2).children(name),
				meta !== "" && h.text.style(left === 1 ? { ...s.meta, ...s.soon } : s.meta).prop("numberOfLines", 1).children(meta),
			),
		]
		return h.view.key(entry.id).children(
			h.view.style(s.row).children(
				options.onOpen === undefined
					? h.view.style(s.main).prop("accessible", true).prop("accessibilityLabel", meta === "" ? name : `${name}, ${meta}`).children(...body)
					: Pressable(h, { onPress: options.onOpen(entry.id), props: { ...pressFeedback(s.pressed) } })
						.style(s.main).prop("role", "button").prop("testID", `trash-${entry.id}`)
						.prop("accessibilityLabel", meta === "" ? say(h, "trashList.open", { name }) : `${say(h, "trashList.open", { name })}, ${meta}`)
						.children(...body),
				Button(h, {
					label: options.restoreLabel ?? say(h, "trashList.restore"), size: "sm",
					accessibilityLabel: options.restoreLabel === undefined ? say(h, "trashList.restoreNamed", { name }) : `${options.restoreLabel} ${name}`,
					onPress: options.onRestore(entry.id), testID: `trash-restore-${entry.id}`,
				}),
				options.onDelete !== undefined && Button(h, { label: say(h, "trashList.deleteNamed", { name }), iconOnly: true, emphasis: "ghost", icon: Icon(h, "trash", 18), onPress: options.onDelete(entry.id), testID: `trash-delete-${entry.id}` }),
			),
			i < entries.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
		)
	}))
}
