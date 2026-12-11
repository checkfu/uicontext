import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Item, Property } from "../../../../domain/Record.ts"
import { optionOf } from "../../../../domain/RecordQuery.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Icon } from "../../../../native/Icon.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, pressFeedback } from "../../../../native/Theme.ts"
import { people } from "../../domain/Workspace.ts"

// An issue as a row, the same on every list a phone shows, in the browser list's order: priority, key,
// status, title and assignee. A press opens it. A list that picks rows passes `selection`: a long press starts picking, and
// while it does a check leads the row and a press picks it or lets it go.

const styles = themed((t) => ({
	// two lines of text want room above and below, as a list's rows have
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	rowSelected: { backgroundColor: t.color.selected },
	check: { width: 22, height: 22, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	key: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, flex: 1, minWidth: 0, fontWeight: t.weight.medium, color: t.color.fg },
	glyphSlot: { width: 14 },
	avatarSlot: { width: 20 },
} as const))

/** The row's words for a screen reader: its key and title, then its status, priority and assignee. */
const spoken = (issue: Item, fields: ReadonlyArray<Property>) => {
	const label = (key: string) => {
		const field = fields.find((f) => f.key === key)
		const value = issue.values[key]
		return field === undefined || typeof value !== "string" ? undefined : optionOf(field, value)?.label
	}
	const assignee = people.find((p) => p.id === issue.values["assignee"])?.name
	return [`${issue.id} ${issue.title}`, label("status"), label("priority"), assignee ?? "Unassigned"].filter((x) => x !== undefined).join(". ")
}

export interface IssueRowSelection<M> {
	/** rows are being picked: the check shows */
	readonly picking: boolean
	readonly selected: boolean
	/** what a long press sends: start picking, with this row */
	readonly onLongPress: M
}

/** `issue` as a row that sends `onPress`. */
/** How wide a key column is for these issues, so every title starts at the same x. */
export const keyWidth = (issues: ReadonlyArray<Item>, fontSize: number) =>
	Math.ceil(issues.reduce((most, i) => Math.max(most, i.id.length), 0) * fontSize * 0.72)

/** `issue` as a row that sends `onPress`; `keyWidth` lines the titles up down a list. */
export const IssueRow = <M>(h: Native.H<M>, { issue, fields, onPress, selection, keyWidth }: { readonly issue: Item; readonly fields: ReadonlyArray<Property>; readonly onPress: M; readonly selection?: IssueRowSelection<M> | undefined; readonly keyWidth?: number | undefined }) => {
	const t = themeOf(h)
	const s = styles(t)
	const status = fields.find((f) => f.key === "status")
	const priority = fields.find((f) => f.key === "priority")
	const statusGlyph = status === undefined ? undefined : optionOf(status, String(issue.values["status"] ?? ""))?.glyph
	const priorityGlyph = priority === undefined ? undefined : optionOf(priority, String(issue.values["priority"] ?? ""))?.glyph
	const assignee = people.find((p) => p.id === issue.values["assignee"])
	const picking = selection?.picking === true
	const on = selection?.selected === true
	return Pressable(h, { onPress, ...(selection === undefined ? {} : { onLongPress: selection.onLongPress }), props: { ...pressFeedback(s.rowPressed) } })
		.style({ ...s.row, ...(on ? s.rowSelected : {}) })
		.prop("role", picking ? "checkbox" : "button")
		.prop("accessibilityLabel", spoken(issue, fields))
		.prop("accessibilityState", picking ? { checked: on } : undefined)
		.prop("testID", `issue-row-${issue.id}`)
		.children(
			picking && h.view.style({ ...s.check, ...(on ? s.checkOn : {}) }).children(on && Icon(h, "check", { size: 14, color: t.color.accentFg })),
			// an empty priority or assignee keeps its place, so the columns line up down the list
			priorityGlyph !== undefined ? GlyphView(h, priorityGlyph, 14) : h.view.style(s.glyphSlot),
			h.text.style(keyWidth === undefined ? s.key : { ...s.key, minWidth: keyWidth }).prop("numberOfLines", 1).children(issue.id),
			statusGlyph !== undefined ? GlyphView(h, statusGlyph, 14) : h.view.style(s.glyphSlot),
			h.text.style(s.title).prop("numberOfLines", 2).children(issue.title),
			assignee !== undefined ? Avatar(h, { id: assignee.id, name: assignee.name, size: "xs", decorative: true }) : h.view.style(s.avatarSlot),
			RowSeparator(h, { inset: t.space.xl }),
		)
}
