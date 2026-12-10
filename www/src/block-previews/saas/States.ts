import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { EmptyState, type EmptyStateProps } from "../../../../src/blocks/saas/EmptyState.ts"
import { PathIcon, userIcon } from "../../../../src/blocks/saas/Icons.ts"
import { type Notice, NotificationCenter } from "../../../../src/blocks/saas/NotificationCenter.ts"
import { Mark } from "../../../../src/Glyph.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family, tracking } from "../../../../src/tokens.stylex.ts"
import { previewState, worstCase } from "./sample.ts"

// ---------------------------------------------------------------------------
// Notification center, in a stand-in app header

const now = "2026-12-01T15:30:00Z"
const startingNotices: ReadonlyArray<Notice> = [
	{ id: "n1", actor: { id: "marcus", name: "Marcus Chen" }, action: "mentioned you in", target: "Spring campaign brief", excerpt: "@Ada can you check the launch date against the print deadline?", at: "2026-12-01T15:24:00Z", read: false, mention: true, href: "#n1" },
	{ id: "n2", actor: { id: "priya", name: "Priya Raman" }, action: "assigned you", target: "Homepage hero copy", at: "2026-12-01T13:05:00Z", read: false, href: "#n2" },
	{ id: "n3", actor: { id: "lena", name: "Lena Fischer" }, action: "commented on", target: "Q1 budget", excerpt: "Moved the contractor line to February.", at: "2026-12-01T09:12:00Z", read: false, href: "#n3" },
	{ id: "n4", actor: { id: "tomas", name: "Tomás Ibáñez" }, action: "accepted your invitation to", target: "Larkspur Studio", at: "2026-11-30T17:40:00Z", read: true, href: "#n4" },
	{ id: "n5", actor: { id: "marcus", name: "Marcus Chen" }, action: "completed", target: "Brand guidelines review", at: "2026-11-30T11:00:00Z", read: true, href: "#n5" },
	{ id: "n6", actor: { id: "priya", name: "Priya Raman" }, action: "mentioned you in", target: "Weekly sync notes", excerpt: "@Ada owns the vendor shortlist.", at: "2026-11-27T10:00:00Z", read: true, mention: true, href: "#n6" },
	{ id: "n7", actor: { id: "lena", name: "Lena Fischer" }, action: "shared", target: "Client portal: Northfield Bakery", at: "2026-11-18T08:30:00Z", read: true, href: "#n7" },
]
const worstNotices: ReadonlyArray<Notice> = Array.from({ length: 120 }, (_, i) => ({
	id: `w${i}`,
	actor: i % 3 === 0 ? { id: "max", name: "Maximiliana Oyelaran-Featherstonehaugh" } : { id: `p${i % 5}`, name: ["Marcus Chen", "王秀英", "Priya Raman", "Lena Fischer", "Ola"][i % 5]! },
	action: i % 4 === 0 ? "mentioned you in" : "commented on",
	target: i % 7 === 0 ? "Consolidated Logistics Holdings — North American Freight Operations quarterly planning document (final, revised)" : `Task ${1000 + i}`,
	...(i % 4 === 0 ? { excerpt: "A long note that goes on and on about the shipping schedule, the warehouse, and the many reasons the date moved again this week.", mention: true } : {}),
	at: new Date(Date.parse(now) - i * 3_700_000).toISOString(),
	read: i > 104,
	href: `#w${i}`,
}))

const app = stylex.create({
	frame: { containerType: "inline-size", minHeight: 620, color: color.fg, fontFamily: family.sans },
	bar: { display: "flex", alignItems: "center", gap: space.md, paddingInline: space.xl, height: 56, borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line, backgroundColor: color.panel },
	brand: { display: "flex", alignItems: "center", gap: space.sm, fontWeight: 600, fontSize: font.sm, marginInlineEnd: "auto" },
	page: { padding: space.xxl, display: "grid", gap: space.md, maxWidth: 640 },
	line: { height: 12, borderRadius: corner.tag, backgroundColor: color.hover },
	short: { width: "60%" },
	avatar: { display: "grid", placeItems: "center", width: 28, height: 28, borderRadius: corner.pill, backgroundColor: color.raised, color: color.muted },
})

const NoticeMessage = UiSchema.TaggedEnum({ RequestedRead: { ids: Schema.Array(Schema.String), read: Schema.Boolean } })

export const NotificationCenterPreview = Html.component({
	name: "NotificationCenterPreview",
	model: Schema.Struct({ read: Schema.Record(Schema.String, Schema.Boolean) }),
	message: NoticeMessage,
}).make({
	init: () => ({ read: {} }),
	update: { RequestedRead: ($, { ids, read }) => $.evolve({ read: (r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, read])) }) }) },
	view: (h, model) => {
		const state = previewState("")
		const base = state === "empty" ? [] : worstCase ? worstNotices : startingNotices
		return h.div.attrs(sx(app.frame)).children(
			h.header.attrs(sx(app.bar)).children(
				h.div.attrs(sx(app.brand)).children(Mark(h, "T", 22), "Tidewater"),
				NotificationCenter(h, {
					props: { notices: base.map((n) => ({ ...n, read: model.read[n.id] ?? n.read })), now, timeZone: "UTC", settingsHref: "#settings", initialOpen: true },
					onEmit: { RequestedRead: ({ ids, read }) => NoticeMessage.RequestedRead({ ids, read }) },
				}),
				h.span.attrs({ "aria-hidden": "true", ...sx(app.avatar) }).children(PathIcon(h, userIcon, 16)),
			),
			h.div.attrs({ "aria-hidden": "true", ...sx(app.page) }).children(h.div.attrs(sx(app.line)), h.div.attrs(sx(app.line, app.short)), h.div.attrs(sx(app.line))),
		)
	},
})

// ---------------------------------------------------------------------------
// Empty states, four at once

const grid = stylex.create({
	root: { containerType: "inline-size", padding: space.xl },
	grid: { display: "grid", gap: space.xl, gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 760px)": "repeat(2, minmax(0, 1fr))" } },
	cell: { display: "grid", gap: space.sm, minWidth: 0 },
	caption: { margin: 0, fontSize: font.xs, fontWeight: 600, color: color.muted, letterSpacing: tracking.caps, textTransform: "uppercase" },
	panel: { borderRadius: corner.modal, backgroundColor: color.panel, borderWidth: 1, borderStyle: "solid", borderColor: color.line, padding: space.lg },
})

const EmptyMessage = UiSchema.TaggedEnum({ RequestedAction: { id: Schema.String }, RequestedSuggestion: { query: Schema.String } })

export const EmptyStatesPreview = Html.component({ name: "EmptyStatesPreview", model: Schema.Struct({ last: Schema.NullOr(Schema.String) }), message: EmptyMessage }).make({
	init: () => ({ last: null }),
	update: {
		RequestedAction: ($, { id }) => $.evolve({ last: id }),
		RequestedSuggestion: ($, { query }) => $.evolve({ last: `search:${query}` }),
	},
	view: (h) => {
		const onEmit = { RequestedAction: ({ id }: { readonly id: string }) => EmptyMessage.RequestedAction({ id }), RequestedSuggestion: ({ query }: { readonly query: string }) => EmptyMessage.RequestedSuggestion({ query }) }
		const cell = (caption: string, key: string, props: EmptyStateProps) =>
			h.section.key(caption).attrs({ "aria-label": caption, ...sx(grid.cell) }).children(h.p.attrs(sx(grid.caption)).children(caption), h.div.attrs(sx(grid.panel)).children(EmptyState(h, { key, props, onEmit })))
		return h.div.attrs(sx(grid.root)).children(
			h.div.attrs(sx(grid.grid)).children(
				cell("First run", "first", { kind: "first-run", title: "No projects yet", hint: "Projects hold the tasks, files and decisions for one piece of work.", actions: [{ id: "create", label: "Create project", primary: true, icon: "plus" }, { id: "import", label: "Import", icon: "folder" }] }),
				cell("No results", "results", { kind: "no-results", title: worstCase ? "No results for “quartely-planning-consolidated-logistics-north-america-freight”" : "No results for “quartely”", hint: "Check the spelling, or search all projects instead of this one.", suggestion: "quarterly", actions: [{ id: "clear-search", label: "Clear search", icon: "x" }] }),
				cell("Filtered out", "filtered", { kind: "filtered", icon: "search", title: "No tasks match these filters", hint: "3 filters are on: Assignee is Ada, Due this week, Status is Blocked.", actions: [{ id: "clear-filters", label: "Clear filters", primary: true }] }),
				cell("Done", "done", { kind: "done", icon: "check", title: "You’re all caught up", hint: "Nothing assigned to you is due. New work shows up here." }),
			),
		)
	},
})
