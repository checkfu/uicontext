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

// An issue as a row, the same on every list a phone shows: its status ring, key, title, priority and
// assignee. A press opens it. A list that picks rows passes `selection`: a long press starts picking, and
// while it does a check leads the row and a press picks it or lets it go.

const styles = themed((t) => ({
	// two lines of text want room above and below, as a list's rows have
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	rowSelected: { backgroundColor: t.color.selected },
	check: { width: 22, height: 22, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	key: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	glyphSlot: { width: 16 },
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
export const IssueRow = <M>(h: Native.H<M>, { issue, fields, onPress, selection }: { readonly issue: Item; readonly fields: ReadonlyArray<Property>; readonly onPress: M; readonly selection?: IssueRowSelection<M> | undefined }) => {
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
			statusGlyph !== undefined && GlyphView(h, statusGlyph, 16),
			h.view.style(s.text).children(
				h.text.style(s.key).children(issue.id),
				h.text.style(s.title).prop("numberOfLines", 2).children(issue.title),
			),
			// an empty priority or assignee keeps its place, so the column lines up down the list
			priorityGlyph !== undefined ? GlyphView(h, priorityGlyph, 16) : h.view.style(s.glyphSlot),
			assignee !== undefined ? Avatar(h, { id: assignee.id, name: assignee.name, size: "xs", decorative: true }) : h.view.style(s.avatarSlot),
			// from the text's edge: the status ring hangs in the margin
			RowSeparator(h, { inset: statusGlyph === undefined ? t.space.xl : t.space.xl + 16 + t.space.md }),
		)
}
