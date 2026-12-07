import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item, Property } from "../../../../domain/Record.ts"
import { type Group, groupItems, optionOf } from "../../../../domain/RecordQuery.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { Tabs } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { scopeIssues, viewOrder } from "../../components/scope.ts"
import { issueFieldsFor } from "../../domain/Issue.ts"
import { people, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { IssueScope, IssueTrackerRoute, MINE, viewRoute } from "../../routes.ts"

// A list of issues on a phone: the scope's saved views as tabs, each view's issues in its groups
// (by status, most often), every row with its status ring, key, title, priority and assignee. A
// row opens its issue over the list. Only the rows on screen are drawn.

const IssueListMessage = UiSchema.TaggedEnum({
	PickedView: { view: Schema.String },
	PressedIssue: { id: Schema.String },
})

const IssueListProps = Schema.Struct({
	scope: IssueScope,
	/** the saved view's id; null for the scope's first */
	view: Schema.NullOr(Schema.String),
})

const emptyWorkspace: Workspace = { cycles: [], projects: [] }

// sizes before a row is measured: a heading, and a row
const GROUP = 36
const ROW = 64

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	group: { flexDirection: "row", alignItems: "center", gap: t.space.sm, height: GROUP, paddingHorizontal: t.space.xl, paddingTop: t.space.md, backgroundColor: t.color.app },
	groupLabel: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	groupCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	key: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	loading: { padding: t.space.xl, gap: t.space.lg },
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

export const IssueList = Native.component({
	name: "IssueList",
	props: IssueListProps,
	model: Schema.Struct({}),
	message: IssueListMessage,
	reads: { theme: themeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		// the tabs swap the view in place, so Back leaves the list rather than walking its tabs
		PickedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			return $.run(Router.replace(IssueTrackerRoute, viewRoute($.props.scope, view, views[0]?.id)).pipe(Command.asNoop))
		},
		PressedIssue: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { scope } = h.props
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => (scope._tag === "Mine") === v.id.startsWith(MINE))
		const fields = issueFieldsFor(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace), all)
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const loading = AsyncResult.isInitial(h.queries.issues) || saved === undefined

		const row = (issue: Item) => {
			const status = fields.find((f) => f.key === "status")
			const priority = fields.find((f) => f.key === "priority")
			const statusGlyph = status === undefined ? undefined : optionOf(status, String(issue.values["status"] ?? ""))?.glyph
			const priorityGlyph = priority === undefined ? undefined : optionOf(priority, String(issue.values["priority"] ?? ""))?.glyph
			const assignee = people.find((p) => p.id === issue.values["assignee"])
			return Pressable(h, { onPress: IssueListMessage.PressedIssue({ id: issue.id }), props: { pressedStyle: s.rowPressed } })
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
					priorityGlyph !== undefined && GlyphView(h, priorityGlyph, 16),
					assignee !== undefined && Avatar(h, { id: assignee.id, name: assignee.name, size: "xs", decorative: true }),
				)
		}

		const list = () => {
			if (loading || saved === undefined) return h.view.style(s.loading).children([0, 1, 2, 3, 4].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 }))))
			const issues = viewOrder(scopeIssues(all, scope), saved.view, fields)
			if (issues.length === 0) return EmptyState(h, { title: "No issues here", hint: "Issues that match this view show here." })
			const by = fields.find((f) => f.key === (saved.view.groupBy ?? "status"))
			const groups: ReadonlyArray<Group> = by === undefined ? [{ value: "all", label: "Issues", items: issues }] : groupItems(issues, by, {})
			// the headings and rows in one list, each heading pinned while its rows pass under it
			const entries = groups.flatMap((g) => [{ key: `g-${g.value}`, group: g } as const, ...g.items.map((issue) => ({ key: issue.id, issue }) as const)])
			return VirtualList(h, {
				key: `${saved.id}:${JSON.stringify(scope)}`,
				props: {
					keys: entries.map((e) => e.key),
					itemSize: ROW,
					sizes: entries.map((e) => ("group" in e ? GROUP : ROW)),
					sticky: entries.flatMap((e, i) => ("group" in e ? [i] : [])),
					initialCount: 20,
				},
				view: (vl) =>
					vl.list(h.scroll.style(s.list).contentContainerStyle(s.content)).children(
						vl.items.map((index) => {
							const entry = entries[index]!
							if (!("group" in entry)) return vl.item({ element: h.view.key(entry.key), index }).children(row(entry.issue))
							const g = entry.group
							return vl.item({ element: h.view.key(entry.key), index }).children(
								h.view.style(s.group).prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", `${g.label}, ${g.items.length}`).children(
									g.glyph !== undefined && GlyphView(h, g.glyph, 14),
									h.text.style(s.groupLabel).children(g.label),
									h.text.style(s.groupCount).children(String(g.items.length)),
								),
							)
						}),
					),
			})
		}

		return h.view.style(s.screen).children(
			views.length > 1 && saved !== undefined
				? Tabs(h, {
					label: "Views",
					value: saved.id,
					items: views.map((v) => ({ value: v.id, label: v.label })),
					onChange: (view) => IssueListMessage.PickedView({ view }),
					panelMode: "shared",
					panel: list,
				})
				: list(),
		)
	},
})
