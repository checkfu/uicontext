import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Item, Property } from "../../../../domain/Record.ts"
import { optionOf } from "../../../../domain/RecordQuery.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, pressFeedback } from "../../../../native/Theme.ts"
import { people } from "../../domain/Workspace.ts"

// An issue as a row, the same on every list a phone shows: its status ring, key, title, priority and
// assignee. A press opens it.

const styles = themed((t) => ({
	// two lines of text want room above and below, as a list's rows have
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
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

/** `issue` as a row that sends `onPress`. */
export const IssueRow = <M>(h: Native.H<M>, { issue, fields, onPress }: { readonly issue: Item; readonly fields: ReadonlyArray<Property>; readonly onPress: M }) => {
	const t = themeOf(h)
	const s = styles(t)
	const status = fields.find((f) => f.key === "status")
	const priority = fields.find((f) => f.key === "priority")
	const statusGlyph = status === undefined ? undefined : optionOf(status, String(issue.values["status"] ?? ""))?.glyph
	const priorityGlyph = priority === undefined ? undefined : optionOf(priority, String(issue.values["priority"] ?? ""))?.glyph
	const assignee = people.find((p) => p.id === issue.values["assignee"])
	return Pressable(h, { onPress, props: { ...pressFeedback(s.rowPressed) } })
		.style(s.row)
		.prop("role", "button")
		.prop("accessibilityLabel", spoken(issue, fields))
		.prop("testID", `issue-row-${issue.id}`)
		.children(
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
