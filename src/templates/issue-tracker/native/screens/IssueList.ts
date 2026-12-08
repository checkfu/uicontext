import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item } from "../../../../domain/Record.ts"
import { Edit, type Group, groupItems } from "../../../../domain/RecordQuery.ts"
import { Board } from "../../../../native/Board.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { TabRow } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { boardFields, issueCard } from "../../components/board.ts"
import { scopeIssues, viewOrder } from "../../components/scope.ts"
import { EditIssue } from "../../writes.ts"
import { issueFieldsFor } from "../../domain/Issue.ts"
import { emptyWorkspace, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { IssueScope, IssueTrackerRoute, MINE, viewRoute } from "../../routes.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueRow } from "./rows.ts"

// A list of issues on a phone: the scope's saved views as tabs, each view's issues in its groups
// (by status, most often), every row with its status ring, key, title, priority and assignee. A
// row opens its issue over the list. Only the rows on screen are drawn. A board view shows its columns
// side by side; a long press carries a card to another column. The title and the tabs head the list
// and scroll away with it.

const IssueListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	PressedIssue: { id: Schema.String },
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
})

const IssueListProps = Schema.Struct({
	scope: IssueScope,
	/** the saved view's id; null for the scope's first */
	view: Schema.NullOr(Schema.String),
	page: Schema.optional(PageProp),
})


// sizes before a row is measured: a heading, and a row
const GROUP = 36
const ROW = 64

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	tabs: { paddingHorizontal: t.space.xl, paddingBottom: t.space.sm },
	content: { paddingBottom: t.space.xxl },
	group: { flexDirection: "row", alignItems: "center", gap: t.space.sm, height: GROUP, paddingHorizontal: t.space.xl, paddingTop: t.space.md, backgroundColor: t.color.app },
	groupLabel: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	groupCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const IssueList = Native.component({
	name: "IssueList",
	props: IssueListProps,
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: IssueListMessage,
	reads: { theme: themeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		// the tabs swap the view in place, so Back leaves the list rather than walking its tabs
		PickedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			return $.run(Router.replace(IssueTrackerRoute, viewRoute($.props.scope, view, views[0]?.id)).pipe(Command.asNoop))
		},
		PressedIssue: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditIssue.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => IssueListMessage.SucceededEdit({ request }),
					onFailure: (e) => IssueListMessage.FailedEdit({ request, reason: e._tag === "IssueRefused" ? e.reason : "This issue is gone." }),
				})),
			),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { scope } = h.props
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => (scope._tag === "Mine") === v.id.startsWith(MINE))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const fields = issueFieldsFor(workspace, all)
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const loading = AsyncResult.isInitial(h.queries.issues) || saved === undefined

		const row = (issue: Item) => IssueRow(h, { issue, fields, onPress: IssueListMessage.PressedIssue({ id: issue.id }) })
		const page = h.props.page
		// the title and the views, over the list and scrolling with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			views.length > 1 && saved !== undefined && h.view.style(s.tabs).children(
				TabRow(h, {
					label: "Views",
					value: saved.id,
					items: views.map((v) => ({ value: v.id, label: v.label })),
					onChange: (view) => IssueListMessage.PickedView({ view }),
				}),
			),
		)

		const list = () => {
			if (AsyncResult.isFailure(h.queries.issues)) return h.view.style(s.screen).children(header, QueryView(h, h.queries.issues, { label: "Loading issues", fill: true, retry: IssueListMessage.PressedRetry(), ready: () => null }))
			if (loading || saved === undefined) return h.view.children(header, h.view.style(s.loading).children([0, 1, 2, 3, 4].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))))
			const issues = viewOrder(scopeIssues(all, scope, workspace.states), saved.view, fields)
			if (saved.view.layout === "board") {
				return h.view.style(s.screen).children(header, Board(h, {
					key: `board:${saved.id}:${JSON.stringify(scope)}`,
					props: { label: "Issues", records: issues, fields: boardFields(fields, saved.view, workspace.states), view: saved.view, card: issueCard, outcomes: model.outcomes, columnWidth: "narrow" },
					onEmit: only({
						RequestedEdit: (e) => IssueListMessage.RequestedEdit(e),
						RequestedOpen: ({ item }) => IssueListMessage.PressedIssue({ id: item }),
					}),
				}))
			}
			if (issues.length === 0) return h.view.style(s.screen).children(header, EmptyState(h, { title: "No issues here", hint: "Issues that match this view show here." }))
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
					vl.list(h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page))).children(
						header,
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

		return h.view.style(s.screen).children(list())
	},
})
