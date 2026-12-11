import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { type Item, View, ViewMark } from "../../../../domain/Record.ts"
import { Edit, filterItems, type Group, groupItems, pickForAll, picksMany } from "../../../../domain/RecordQuery.ts"
import { Menu } from "../../../../native/Menu.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Board } from "../../../../native/Board.ts"
import type { BoardProps } from "../../../../Board.core.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { ScreenActions } from "../../../../native/BarActions.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { boardFields, issueCard } from "../../components/board.ts"
import { scopeIssues, viewOrder } from "../../components/scope.ts"
import { AddLabelTo, ArchiveIssues, ChangeView, ConvertToProject, CopyIssue, DeleteIssues, EditIssue, FavoriteIssues } from "../../writes.ts"
import { undoToastId } from "./Issue.ts"
import { copiedToast, rowAction, rowMenu, withColumn } from "../../components/rowMenu.ts"
import { CopyText } from "../../../../Clipboard.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { issueFieldsFor, issueShortcuts, tabViews } from "../../domain/Issue.ts"
import { emptyWorkspace, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { IssueScope, IssueTrackerRoute, MINE, viewRoute } from "../../routes.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueRow, keyWidth } from "./rows.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { sampleNow } from "../../../shared/clock.ts"

// A list of issues on a phone: the scope's saved views as chips over a filter and Display, each view's issues in its groups
// (by status, most often), every row with its status ring, key, title, priority and assignee. A
// row opens its issue over the list. Only the rows on screen are drawn. A board view shows its columns
// side by side; a long press carries a card to another column. The title and the tabs head the list
// and scroll away with it. A changed filter or order shows until it's saved or another view is picked. A long press on a row starts picking rows: a bar at the foot changes the
// picked issues' status, assignee, labels, priority or estimate at once, as the browser's does.

const IssueListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	/** the filter, order or layout changed: shown until it's saved or another view is picked */
	ChangedView: { view: View },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View },
	SavedView: { id: Schema.String },
	RequestedDeleteView: { view: Schema.String },
	RequestedMarkView: { view: Schema.String, mark: ViewMark },
	PressedIssue: { id: Schema.String },
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	LongPressedIssue: { id: Schema.String },
	PressedDone: {},
	PressedField: { key: Schema.String },
	PickedValue: { value: Schema.NullOr(Schema.String) },
	ClosedPicker: {},
	/** a card's menu: one of `rowMenu`'s entries for these issues */
	RequestedRowAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	Copied: { copied: Schema.Boolean, what: Schema.String },
	RequestedNewLabel: { label: Schema.String, items: Schema.Array(Schema.String) },
	Refused: { reason: Schema.String },
	/** a copy made from a row's menu: open it */
	Opened: { id: Schema.String, toast: Schema.String },
	/** a project made from a row's menu: open it */
	OpenedProject: { id: Schema.String, toast: Schema.String },
	Settled: {},
	RequestedColumnVisibility: { group: Schema.String, hidden: Schema.Boolean },
})

const IssueListProps = Schema.Struct({
	scope: IssueScope,
	/** the saved view's id; null for the scope's first */
	view: Schema.NullOr(Schema.String),
	page: Schema.optional(PageProp),
})


// sizes before a row is measured: a heading, and a row
const GROUP = 36
const ROW = 52

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	tabs: { paddingBottom: t.space.sm },
	content: { paddingBottom: t.space.xxl },
	group: { flexDirection: "row", alignItems: "center", gap: t.space.sm, height: GROUP, paddingHorizontal: t.space.xl, paddingTop: t.space.md, backgroundColor: t.color.app },
	groupLabel: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	groupCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	loading: { padding: t.space.xl, gap: t.space.lg },
	// the picked rows' bar, over the list's foot
	// one pill: how many, and Actions; Done sits in the app's bar
	bar: {
		position: "absolute", alignSelf: "center", bottom: t.space.md, flexDirection: "row", alignItems: "center", gap: t.space.md, padding: t.space.xs, paddingStart: t.space.xl,
		backgroundColor: t.color.overlay, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.pill, borderCurve: "continuous", ...t.shadow.raised,
	},
	barCount: { ...t.type.control, color: t.color.fg, fontVariant: ["tabular-nums"] },
	picking: { paddingBottom: 88 },
	optionDot: { width: 10, height: 10, borderRadius: t.corner.pill },
} as const))

/** The scope's issues, kept until the issues or the scope change: a board takes them as they are. */
const scoped = (() => {
	let last: { readonly key: ReadonlyArray<unknown>; readonly issues: ReadonlyArray<Item> } | undefined
	return (all: ReadonlyArray<Item>, scope: IssueScope, workspace: Workspace) => {
		const key = [all, JSON.stringify(scope), workspace.states]
		if (last === undefined || !last.key.every((k, i) => k === key[i])) last = { key, issues: scopeIssues(all, scope, workspace.states) }
		return last.issues
	}
})()

/**
 * A view's issues in its order, and its groups: 10,000 issues take a filter, a sort and a grouping,
 * so the last result is kept until the issues, the view or the scope change, not built again for
 * each pick of a row.
 */
const ordered = (() => {
	let last: { readonly key: ReadonlyArray<unknown>; readonly issues: ReadonlyArray<Item>; readonly groups: ReadonlyArray<Group> } | undefined
	return (all: ReadonlyArray<Item>, scope: IssueScope, workspace: Workspace, view: View, fields: ReturnType<typeof issueFieldsFor>) => {
		const key = [all, JSON.stringify(scope), workspace.states, view, fields]
		if (last !== undefined && last.key.every((k, i) => k === key[i])) return last
		const issues = viewOrder(scoped(all, scope, workspace), view, fields)
		const by = fields.find((f) => f.key === (view.groupBy ?? "status"))
		const groups: ReadonlyArray<Group> = by === undefined ? [{ value: "all", label: "Issues", items: issues }] : groupItems(issues, by, {})
		last = { key, issues, groups }
		return last
	}
})()

export const IssueList = Native.component({
	name: "IssueList",
	props: IssueListProps,
	model: Schema.Struct({
		outcomes: Schema.Array(Outcome),
		/** the picked issues; picking while any are */
		selected: Schema.Array(Schema.String),
		/** the field whose choices are open for the picked issues */
		field: Schema.NullOr(Schema.String),
		seq: Schema.Number,
		/** the board columns put away, by the field the board groups by */
		hiddenColumns: Schema.Record(Schema.String, Schema.Array(Schema.String)),
		/** the shown view changed and not saved yet, for the saved view it started from */
		draft: Schema.NullOr(Schema.Struct({ view: Schema.String, value: View })),
	}),
	message: IssueListMessage,
	reads: {
		theme: themeSource,
		// while issues are picked, Done ends it from the bar
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (model) => (model.selected.length > 0 ? [{ id: "done", label: "Done", tone: "primary" as const }] : []),
			onChange: ({ pressed }) => (pressed?.action === "done" ? IssueListMessage.PressedDone() : undefined),
		},
	},
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [], selected: [], field: null, seq: 0, hiddenColumns: {}, draft: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		// the tabs swap the view in place, so Back leaves the list rather than walking its tabs
		PickedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			return $.evolve({ draft: null }).run(Router.replace(IssueTrackerRoute, viewRoute($.props.scope, view, views[0]?.id)).pipe(Command.asNoop))
		},
		ChangedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			const saved = views.find((v) => v.id === $.props.view) ?? views[0]
			return saved === undefined ? $.model : $.evolve({ draft: { view: saved.id, value: view } })
		},
		RequestedSaveView: ($, { view, label, config }) =>
			$.run(ChangeView.make({ change: { _tag: "Save", id: view, label, view: config } }).pipe(Command.match({
				onSuccess: (id) => IssueListMessage.SavedView({ id }),
				onFailure: () => IssueListMessage.Refused({ reason: "Couldn't save the view." }),
			}))),
		// a new view opens; the one saved over shows as saved
		SavedView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			return id === (views.find((v) => v.id === $.props.view) ?? views[0])?.id
				? $.evolve({ draft: null })
				: $.evolve({ draft: null }).run(Router.replace(IssueTrackerRoute, viewRoute($.props.scope, id, undefined)).pipe(Command.asNoop))
		},
		RequestedDeleteView: ($, { view }) =>
			$.evolve({ draft: null }).run(ChangeView.make({ change: { _tag: "Delete", id: view } }).pipe(Command.match({
				onSuccess: () => IssueListMessage.Settled(),
				onFailure: () => IssueListMessage.Refused({ reason: "Couldn't delete the view." }),
			}))),
		RequestedMarkView: ($, { view, mark }) =>
			$.run(ChangeView.make({ change: { _tag: "Mark", id: view, mark } }).pipe(Command.match({
				onSuccess: () => IssueListMessage.Settled(),
				onFailure: () => IssueListMessage.Refused({ reason: "Couldn't change the view." }),
			}))),
		// while picking, a press picks a row or lets it go
		PressedIssue: ($, { id }) => $.model.selected.length > 0
			? $.evolve({ selected: (all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]) })
			: $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		LongPressedIssue: ($, { id }) => ($.model.selected.includes(id) ? $.model : $.evolve({ selected: (all) => [...all, id] })),
		PressedDone: ($) => $.evolve({ selected: [], field: null }),
		PressedField: ($, { key }) => $.evolve({ field: key }),
		ClosedPicker: ($) => $.evolve({ field: null }),
		PickedValue: ($, { value }) => {
			const key = $.model.field
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const property = issueFieldsFor(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), all).find((f) => f.key === key)
			if (key === null || property === undefined) return $.evolve({ field: null })
			const picked = all.filter((i) => $.model.selected.includes(i.id))
			const edits = pickForAll(picked, property, value).map((e, i) => ({ ...e, request: `bulk.${$.model.seq}.${i}` }))
			// a field that holds several stays open for more picks
			return $.evolve({ field: picksMany(property) ? key : null, seq: (n) => n + 1, outcomes: (o) => [...o.slice(-40), ...edits.map((e) => pending(e.request))] }).run(
				...edits.map((e) => EditIssue.make({ id: e.item, key, value: e.value }).pipe(Command.match({
					onSuccess: () => IssueListMessage.SucceededEdit({ request: e.request }),
					onFailure: (err) => IssueListMessage.FailedEdit({ request: e.request, reason: err._tag === "IssueRefused" ? err.reason : "This issue is gone." }),
				}))),
			)
		},
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditIssue.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => IssueListMessage.SucceededEdit({ request }),
					onFailure: (e) => IssueListMessage.FailedEdit({ request, reason: e._tag === "IssueRefused" ? e.reason : "This issue is gone." }),
				})),
			),
		RequestedRowAction: ($, { action, items }) => {
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const picked = rowAction(action, items.flatMap((id) => all.filter((i) => i.id === id)), AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), "")
			switch (picked?._tag) {
				case "Copy": return $.run(CopyText.make({ text: picked.text }).pipe(Command.map((ok) => IssueListMessage.Copied({ copied: ok, what: picked.what }))))
				case "Favorite": return $.run(FavoriteIssues.make({ issues: picked.issues })).send(ToastProvider, showToast({ id: "favorited", title: picked.toast }))
				case "Archive": return $.run(ArchiveIssues.make({ ids: picked.ids })).send(ToastProvider, showToast({ id: "archived", title: picked.toast }))
				// one issue's toast offers Undo
				case "Delete": return $.run(DeleteIssues.make({ ids: picked.ids })).send(ToastProvider, showToast({ id: picked.ids.length === 1 ? undoToastId({ item: picked.ids[0]!, key: "deletedAt", value: null }) : "deleted", title: picked.toast }))
				case "Duplicate": return $.run(CopyIssue.make({ id: picked.id }).pipe(Command.match({
					onSuccess: (copy) => IssueListMessage.Opened({ id: copy.id, toast: `Made a copy: ${copy.id}` }),
					onFailure: (e) => IssueListMessage.Refused({ reason: e._tag === "IssueRefused" ? e.reason : "This issue no longer exists." }),
				})))
				case "Convert": return $.run(ConvertToProject.make({ id: picked.id }).pipe(Command.match({
					onSuccess: (project) => IssueListMessage.OpenedProject({ id: project.id, toast: `${picked.id} is now the project ${project.name}` }),
					onFailure: (e) => IssueListMessage.Refused({ reason: e._tag === "IssueRefused" ? e.reason : "This issue no longer exists." }),
				})))
				case "Refuse": return $.send(ToastProvider, showToast({ id: "archived", title: picked.toast }))
				default: return $.model
			}
		},
		Copied: ($, { copied, what }) => $.send(ToastProvider, showToast({ id: "copied", title: copiedToast(copied, what) })),
		RequestedNewLabel: ($, { label, items }) => $.run(AddLabelTo.make({ name: label, items }).pipe(Command.match({
			onSuccess: () => IssueListMessage.Settled(),
			onFailure: ({ reason }) => IssueListMessage.Refused({ reason }),
		}))),
		Refused: ($, { reason }) => $.send(ToastProvider, showToast({ id: "refused", title: reason, variant: "danger" })),
		Opened: ($, { id, toast }) => $.send(ToastProvider, showToast({ id: `opened:${id}`, title: toast }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		OpenedProject: ($, { id, toast }) => $.send(ToastProvider, showToast({ id: `opened:${id}`, title: toast }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		Settled: ($) => $.model,
		RequestedColumnVisibility: ($, { group, hidden }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => []).filter((v) => ($.props.scope._tag === "Mine") === v.id.startsWith(MINE))
			const saved = views.find((v) => v.id === $.props.view) ?? views[0]
			const by = ($.model.draft !== null && $.model.draft.view === saved?.id ? $.model.draft.value : saved?.view)?.groupBy
			return by == null ? $.model : $.evolve({ hiddenColumns: (all) => withColumn(all, by, group, hidden) })
		},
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
		// the view as shown: the saved one, or its unsaved change
		const shown: View | undefined = model.draft !== null && model.draft.view === saved?.id ? model.draft.value : saved?.view

		const picked = new Set(model.selected)
		// every key as wide as the longest, so the titles start in one line
		const keys = keyWidth(all, theme.type.meta.fontSize)
		const row = (issue: Item) => IssueRow(h, {
			issue, fields, keyWidth: keys, onPress: IssueListMessage.PressedIssue({ id: issue.id }),
			selection: { picking: picked.size > 0, selected: picked.has(issue.id), onLongPress: IssueListMessage.LongPressedIssue({ id: issue.id }) },
		})
		const page = h.props.page
		// a board filters and sorts its cards itself, so it gets the scope's issues unsorted: sorting
		// them here too cost 300 ms a view on an Android phone
		const board: BoardProps | undefined = saved === undefined || shown === undefined || loading || shown.layout !== "board" ? undefined : {
			label: "Issues", records: scoped(all, scope, workspace), fields: boardFields(fields, shown, workspace.states), view: shown, card: issueCard, outcomes: model.outcomes, columnWidth: "narrow",
			shortcuts: issueShortcuts, menu: rowMenu, hiddenColumns: shown.groupBy == null ? [] : (model.hiddenColumns[shown.groupBy] ?? []), noun: { one: "issue", other: "issues" },
		}
		// the title and the views, over the list and scrolling with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			saved !== undefined && shown !== undefined && h.view.style(s.tabs).prop("testID", "views-row").children(ViewToolbar(h, {
				key: "views",
				props: {
					label: "Issues", fields, view: shown, views: tabViews(views, saved.id), active: saved.id, layouts: ["list", "board"],
					// the issues the filter picks from: each choice counts its issues, dates offer quick picks
					items: scoped(all, scope, workspace), today: sampleNow.slice(0, 10),
					count: loading ? undefined : { shown: shown.layout === "board" ? filterItems(scoped(all, scope, workspace), shown.filter, fields).length : ordered(all, scope, workspace, shown, fields).issues.length, total: scoped(all, scope, workspace).length, noun: { one: "issue", other: "issues" } },
				},
				onEmit: only({
					RequestedView: ({ view }) => IssueListMessage.ChangedView({ view }),
					RequestedSelectView: ({ view }) => IssueListMessage.PickedView({ view }),
					RequestedSaveView: ({ view, label, config }) => IssueListMessage.RequestedSaveView({ view, label, config }),
					RequestedDeleteView: ({ view }) => IssueListMessage.RequestedDeleteView({ view }),
					RequestedMarkView: ({ view, mark }) => IssueListMessage.RequestedMarkView({ view, mark }),
				}),
			})),
		)

		const list = () => {
			if (AsyncResult.isFailure(h.queries.issues)) return h.view.style(s.screen).children(header, QueryView(h, h.queries.issues, { label: "Loading issues", fill: true, retry: IssueListMessage.PressedRetry(), ready: () => null }))
			if (loading || saved === undefined) return h.view.children(header, h.view.style(s.loading).children([0, 1, 2, 3, 4].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))))
			if (board !== undefined) {
				return h.view.style(s.screen).children(header, Board(h, {
					key: `board:${saved.id}:${JSON.stringify(scope)}`,
					props: board,
					onEmit: only({
						RequestedEdit: (e) => IssueListMessage.RequestedEdit(e),
						RequestedOpen: ({ item }) => IssueListMessage.PressedIssue({ id: item }),
						RequestedAction: ({ action, items }) => IssueListMessage.RequestedRowAction({ action, items }),
						RequestedNewChoice: ({ key, label, items }) => (key === "labels" ? IssueListMessage.RequestedNewLabel({ label, items }) : undefined),
						RequestedColumnVisibility: ({ group, hidden }) => IssueListMessage.RequestedColumnVisibility({ group, hidden }),
						RequestedView: ({ view }) => IssueListMessage.ChangedView({ view }),
					}),
				}))
			}
			const { issues, groups } = ordered(all, scope, workspace, shown ?? saved.view, fields)
			if (issues.length === 0) return h.view.style(s.screen).children(header, EmptyState(h, { art: "views", title: "No issues here", hint: "Issues that match this view show here." }))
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
					vl.list(h.scroll.style(s.list).contentContainerStyle({ ...s.content, ...(picked.size > 0 ? s.picking : {}) }).pipe(pageScroll(h, page))).children(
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

		// the picked issues' bar: how many, and one Actions menu of the fields to set; Done sits in the app's bar
		const bar = () => {
			const shown = new Set(all.map((i) => i.id))
			const count = model.selected.filter((id) => shown.has(id)).length
			return h.view.style(s.bar).prop("role", "toolbar").prop("accessibilityLabel", "Picked issues").prop("testID", "issue-bulk-bar").children(
				h.text.style(s.barCount).prop("accessibilityLiveRegion", "polite").children(`${count} selected`),
				Menu(h, {
					key: "actions",
					props: {
						label: "Actions", size: "sm", emphasis: "ghost", disabled: count === 0,
						entries: issueShortcuts.filter((sc) => fields.some((f) => f.key === sc.field)).map((sc) => ({ _tag: "Item" as const, value: sc.field, label: sc.label })),
					},
					onEmit: only({ RequestedPick: ({ value }) => IssueListMessage.PressedField({ key: value }) }),
				}),
			)
		}
		// the open field's choices for the picked issues; a pick sets them all
		const picker = () => {
			const property = fields.find((f) => f.key === model.field)
			const items = all.filter((i) => picked.has(i.id))
			const many = property !== undefined && picksMany(property)
			const holds = (value: string | null) => property !== undefined && items.length > 0 && items.every((i) => {
				const v = i.values[property.key] ?? null
				return many ? (value !== null && Array.isArray(v) && v.includes(value)) : v === value
			})
			const choices = property === undefined ? [] : [...(property.options ?? []), ...(many ? [] : [{ value: null, label: property.empty ?? `No ${property.label.toLowerCase()}` }])]
			return Sheet(h, {
				key: "bulk-picker",
				open: property !== undefined,
				title: property?.label ?? "",
				description: formatCount(items.length, "issue"),
				onOpenChange: (open) => (open ? undefined : IssueListMessage.ClosedPicker()),
				// the choices as one inset group, as the system's pickers are; a check marks what they all hold
				ground: "grouped",
				children: [h.view.prop("role", many ? "list" : "radiogroup").prop("accessibilityLabel", property?.label).children(GroupedSection(h, {
					key: "choices",
					icons: true,
					rows: choices.map((o) => GroupedRow(h, {
						key: o.value ?? ":none",
						label: o.label,
						// each choice leads with its glyph or its tone's dot, as on the issue; "No priority" keeps the room, so the names line up
						lead: "glyph" in o && o.glyph !== undefined
							? GlyphView(h, o.glyph)
							: "tone" in o && o.tone !== undefined ? h.view.style({ ...s.optionDot, backgroundColor: theme.choice[o.tone] }) : h.view,
						checked: holds(o.value),
						role: many ? "checkbox" : "radio",
						onPress: IssueListMessage.PickedValue({ value: o.value }),
					})),
				}))],
			})
		}

		return h.view.style(s.screen).children(list(), picked.size > 0 && bar(), picker())
	},
})
