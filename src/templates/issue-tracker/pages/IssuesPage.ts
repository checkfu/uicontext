import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Queue, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { type Item, type SavedView, Value, View, ViewMark } from "../../../domain/Record.ts"
import { CopyText } from "../../../Clipboard.ts"
import { Kbd } from "../../../Kbd.ts"
import { Board } from "../../../Board.ts"
import { filterItems, ViewToolbar } from "../../../Filter.ts"
import { RecordList } from "../../../RecordList.ts"
import { Edit } from "../../../Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../RecordKeys.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { Timeline } from "../../../Timeline.ts"
import { sx } from "../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../Toast.ts"
import { Change, changeOf, describeChange } from "../../../domain/EditHistory.ts"
import { color, density, font, motion, space, stroke } from "../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../AppFrame.ts"
import { commandId, commandOf, joinCommands, navigationCommands } from "../commands.ts"
import { isFavorite } from "../../../domain/Favorites.ts"
import { ListFavorites } from "../queries/Favorites.ts"
import type { CommandItem } from "../../../CommandMenu.core.ts"
import { changeToast, PageEvents, scopeIssues } from "../components/scope.ts"
import { boardFields, issueCard as card } from "../components/board.ts"
import { TrackerCommands } from "../components/TrackerCommands.ts"
import { issueFieldsFor, IssuesTag, issueShortcuts, ViewsTag } from "../domain/Issue.ts"
import { addDays, emptyWorkspace, teamIn } from "../domain/Workspace.ts"
import { AddLabelTo, ArchiveIssues, ChangeFavorites, ChangeView, ConvertToProject, CopyIssue, DeleteIssues, FavoriteIssues } from "../writes.ts"
import { copiedToast, rowAction, rowMenu, withColumn } from "../components/rowMenu.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { ListViews } from "../queries/ListViews.ts"
import { ReloadIssues } from "../queries/ReloadIssues.ts"
import { IssueScope, IssueTrackerRoute, MINE, SIDEBAR, viewRoute } from "../routes.ts"
import { Issues, IssuesLive } from "../services/Issues.ts"
import { pageKeys } from "../../../PageKeys.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`, `/views/:view`, `/teams/:team` and `/my-issues`: one saved view of the issues, as a list, a
// board or a timeline. Keyboard triage (j/k to move, x to select, Space to peek, s/a/l/p/e to change
// a field), inline property pickers, a filter row with a Display panel (layout, grouping and
// sub-grouping, ordering, which properties show) whose changes can be saved as a new view. Every
// write is a Command below; the list shows each change at once and settles from the outcome, so a
// refusal from the backend puts the old value back and posts a toast. New issues are the root's:
// a group's + asks it for one, with the group's value.

export const IssuesPageMessage = UiSchema.TaggedEnum({
	RequestedView: { view: View },
	SelectedView: { view: Schema.String },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View, request: Schema.optional(Schema.String) },
	RequestedDeleteView: { view: Schema.String },
	RequestedShareView: { view: Schema.String, shared: Schema.Boolean },
	RequestedMarkView: { view: Schema.String, mark: ViewMark },
	SearchedIssues: { query: Schema.String },
	RequestedEdit: Edit.fields,
	RequestedReorder: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedOpen: { item: Schema.String },
	RequestedCreate: { group: Schema.optional(Schema.String), values: Schema.optional(Schema.Record(Schema.String, Value)) },
	Resized: { compact: Schema.Boolean },
	SucceededUpdateIssue: { request: Schema.String },
	FailedUpdateIssue: { request: Schema.String, reason: Schema.String },
	SucceededSaveView: { id: Schema.String },
	SucceededDeleteView: { id: Schema.String },
	RequestedCommand: { id: Schema.String },
	RequestedTimelineRange: { from: Schema.String, to: Schema.String },
	RequestedTimelineScale: { scale: Schema.Literals(["day", "week", "month"]) },
	/** j or k with focus outside the issues: move into them */
	PressedMoveKey: {},
	ClickedRetry: {},
	/** the edits one gesture asked for have all arrived */
	GatheredChange: {},
	/** a row's or card's menu, or the selection's "…": one of `rowMenu`'s entries for these issues */
	RequestedRowAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	Copied: { copied: Schema.Boolean, what: Schema.String },
	/** a name typed into the labels picker that no label has */
	RequestedNewLabel: { label: Schema.String, items: Schema.Array(Schema.String) },
	Refused: { reason: Schema.String },
	/** a copy made from a row's menu: open it */
	Opened: { id: Schema.String, toast: Schema.String },
	/** a project made from a row's menu: open it */
	OpenedProject: { id: Schema.String, toast: Schema.String },
	Settled: {},
	/** a board column's menu hid it, or the hidden-columns rail showed it again */
	RequestedColumnVisibility: { group: Schema.String, hidden: Schema.Boolean },
})
type IssuesPageMessage = typeof IssuesPageMessage.Type

export class UpdateIssue extends Command.Service<UpdateIssue>()("issue-tracker/UpdateIssue", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: IssuesPageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, id, key, value }) =>
		issues.update({ id, key, value }).pipe(Effect.match({
			onSuccess: () => IssuesPageMessage.SucceededUpdateIssue({ request }),
			onFailure: (error) => IssuesPageMessage.FailedUpdateIssue({
				request, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists.",
			}),
		}))))
}

export class ReorderIssue extends Command.Service<ReorderIssue>()("issue-tracker/ReorderIssue", {
	args: { id: Schema.String, before: Schema.NullOr(Schema.String) },
	success: Schema.Void,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, before }) => Effect.ignore(issues.reorder(id, before))))
}

/** Waits for the rest of one gesture's edits (a drop asks for a status and a priority), which arrive in the same turn. */
const GatherChange = Command.make("IssuesPage/GatherChange", {}, () => Effect.as(Effect.yieldNow, IssuesPageMessage.GatheredChange()))

export class SaveView extends Command.Service<SaveView>()("issue-tracker/SaveView", {
	args: { id: Schema.NullOr(Schema.String), label: Schema.String, view: View },
	success: IssuesPageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (draft) =>
		Effect.map(issues.saveView(draft), ({ id }) => IssuesPageMessage.SucceededSaveView({ id }))))
}

export class ShareView extends Command.Service<ShareView>()("issue-tracker/ShareView", {
	args: { id: Schema.String, shared: Schema.Boolean },
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, shared }) => Effect.as(issues.shareView(id, shared), Component.noop)))
}

export class DeleteView extends Command.Service<DeleteView>()("issue-tracker/DeleteView", {
	args: { id: Schema.String },
	success: IssuesPageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) =>
		Effect.as(issues.deleteView(id), IssuesPageMessage.SucceededDeleteView({ id }))))
}

/** Focuses the issues' current row or card each time `asked` changes, unless focus is already among them. */
const FocusIssues = Mount.makeStream("IssuesPage/FocusIssues", { args: { asked: Schema.Number } }, (stage: HTMLElement, _args, changes) =>
	Stream.drop(changes, 1).pipe(
		Stream.tap(() => Effect.sync(() => {
			if (stage.contains(document.activeElement)) return
			// a list's current cell (its scroller takes Tab too, but keys go to the cells), else a card or a
			// bar; a group's heading isn't an issue, so the first j lands on the first issue under it
			const current = stage.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
			const heading = current?.closest('[role="row"]')?.getAttribute("data-key")?.startsWith("g:") === true
			const target = (heading ? stage.querySelector<HTMLElement>('[role="row"][data-key^="r:"] [data-title-cell]') : current) ?? stage.querySelector<HTMLElement>('[tabindex="0"]')
			target?.focus()
		})),
		Stream.drain,
	))

const ObserveLayout = Mount.makeStream("IssuesPage/ObserveLayout", {}, (node: HTMLElement) =>
	Stream.callback<IssuesPageMessage>((queue) => Effect.acquireRelease(Effect.sync(() => {
		let compact = false
		const observer = new ResizeObserver(([entry]) => {
			const next = (entry?.contentRect.width ?? node.clientWidth) < 600
			if (next === compact) return
			compact = next
			Queue.offerUnsafe(queue, IssuesPageMessage.Resized({ compact }))
		})
		observer.observe(node)
		return observer
	}), (observer) => Effect.sync(() => observer.disconnect()))),
)

const styles = stylex.create({
	bar: { paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingTop: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
	loading: { padding: space.xl },
	// a container, so the hints hide on a narrow page from the first paint, before ObserveLayout reports
	// keys mean nothing to a finger: a touch screen gets no shortcuts footer
	footer: { display: { default: "block", "@media (hover: none) and (pointer: coarse)": "none" }, flexShrink: 0, containerType: "inline-size", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.muted, fontSize: font.sm },
	summary: {
		display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, minHeight: { default: 36, "@media (pointer: coarse)": density.row }, paddingInline: space.xl, cursor: "pointer",
		listStyle: "none", userSelect: "none", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		transitionProperty: "color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	hints: { display: { default: "flex", "@container (max-width: 534.98px)": "none" }, alignItems: "center", flexWrap: "wrap", gap: space.md, marginInlineStart: "auto", color: color.faint, fontSize: font.xs },
	hint: { display: "inline-flex", alignItems: "center", gap: space.xs },
	legend: { paddingInline: space.xl, paddingBottom: space.lg, paddingTop: space.xs, maxWidth: 560 },
	newLabel: { display: { default: "inline", "@container (max-width: 480px)": "none" } },
	timeline: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, padding: space.md },
})

// priority bars, the key, the status ring, then the title; chips on the end side
const listColumns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "status", at: "start", iconOnly: true },
	// the chips a compact list leaves out are also wide-only, so a phone's first paint already has
	// the compact rows' height instead of shrinking once ObserveLayout reports
	{ key: "labels", wide: true },
	{ key: "project", wide: true },
	{ key: "milestone", wide: true },
	{ key: "cycle", wide: true },
	{ key: "estimate", wide: true },
	{ key: "team", wide: true },
	{ key: "due", wide: true },
	{ key: "start", wide: true },
	{ key: "created", wide: true },
	{ key: "creator", iconOnly: true, wide: true },
	{ key: "assignee", iconOnly: true },
] as const
const compactHidden: ReadonlyArray<string> = ["labels", "project", "milestone", "cycle", "estimate", "due", "start", "created", "creator", "team"]


const IssuesPageProps = Schema.Struct({
	scope: IssueScope,
	/** the saved view's id; null for the scope's first */
	view: Schema.NullOr(Schema.String),
	now: Schema.String,
	/** an issue just created, tinted for a moment */
	fresh: Schema.NullOr(Schema.String),
})
type IssuesPageProps = typeof IssuesPageProps.Type

const IssuesPageModel = Schema.Struct({
	/** the view as changed in the toolbar and not saved yet, and the saved view it was changed from */
	config: Schema.NullOr(Schema.Struct({ view: Schema.NullOr(Schema.String), value: View })),
	query: Schema.String,
	outcomes: Schema.Array(Outcome),
	compact: Schema.Boolean,
	/** the timeline's days and column width, when the person moved them */
	range: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
	scale: Schema.Literals(["day", "week", "month"]),
	/** counts move keys pressed outside the issues, each of which brings focus to the current one */
	focusAsked: Schema.Number,
	/** the change still gathering from one gesture, for the root's Undo, and its first request */
	gathering: Change,
	gatheredFrom: Schema.String,
	/** the board columns put away, by the field the board groups by */
	hiddenColumns: Schema.Record(Schema.String, Schema.Array(Schema.String)),
})
type IssuesPageModel = typeof IssuesPageModel.Type

const inScope = (views: ReadonlyArray<SavedView>, scope: IssueScope) => views.filter((v) => (scope._tag === "Mine") === v.id.startsWith(MINE))

/** The unsaved change to the view on screen, if there is one. */
const draftOf = (model: IssuesPageModel, props: IssuesPageProps) => (model.config !== null && model.config.view === props.view ? model.config.value : undefined)

/** The saved view the route names: the first one at the scope's own address. */
const savedView = (views: ReadonlyArray<SavedView>, id: string | null) => (id === null ? views[0] : views.find((v) => v.id === id))

const IssuesAgent = Agent.contract({
	component: "IssuesPage",
	message: IssuesPageMessage,
	id: () => "issue-tracker-issues",
	label: (_model: IssuesPageModel, props: IssuesPageProps) => `Issues${props.view === null ? "" : ` (${props.view} view)`}`,
	snapshot: {
		schema: Schema.Struct({ view: Schema.NullOr(Schema.String), search: Schema.String }),
		from: (model, props) => ({ view: props.view, search: model.query }),
	},
	actions: {
		RequestedEdit: { description: "Change one field of one issue: status, priority, labels, assignee, estimate, cycle, project, due or title" },
		SearchedIssues: { description: "Search the issues by title or key" },
		SelectedView: { description: "Show a saved view by its id" },
	},
})


// one list per command, so the menu's joined list stays the same list while nothing changed
const favoriteCommands = new Map<string, ReadonlyArray<CommandItem>>()
const favoriteCommand = (id: string, starred: boolean, group: string): ReadonlyArray<CommandItem> => {
	const found = favoriteCommands.get(id)
	if (found !== undefined) return found
	const made = [{ id, label: starred ? "Remove from favorites" : "Add to favorites", group, keywords: ["star", "favorite", "pin"] }]
	if (favoriteCommands.size > 100) favoriteCommands.clear()
	favoriteCommands.set(id, made)
	return made
}

/** On a timeline, an issue with no start date runs from the day it was created to its due date. */
const withStart = (records: ReadonlyArray<Item>): ReadonlyArray<Item> =>
	records.map((r) => (r.values["start"] == null && typeof r.values["created"] === "string" ? { ...r, values: { ...r.values, start: r.values["created"].slice(0, 10) } } : r))


export const IssuesPageNoDeps = Html.component({
	name: "IssuesPage",
	props: IssuesPageProps,
	model: IssuesPageModel,
	message: IssuesPageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		favorites: { query: ListFavorites, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [] }),
}).make({
	init: () => ({ config: null, query: "", outcomes: [], compact: false, range: null, scale: "week" as const, focusAsked: 0, gathering: [], gatheredFrom: "", hiddenColumns: {} }),
	subscriptions: ($) => [
		IssuesAgent($),
		// j and k work from anywhere on the page, as in the list itself
		pageKeys([
			{ key: "j", message: IssuesPageMessage.PressedMoveKey() },
			{ key: "k", message: IssuesPageMessage.PressedMoveKey() },
		]),
	],
	update: {
		RequestedView: ($, { view }) => $.evolve({ config: { view: $.props.view, value: view } }),
		SelectedView: ($, { view }) => {
			const views = inScope(AsyncResult.getOrElse($.queries.views, () => []), $.props.scope)
			return views.some((v) => v.id === view) ? $.run(Router.push(IssueTrackerRoute, viewRoute($.props.scope, view, views[0]?.id)).pipe(Command.asNoop)) : $.model
		},
		RequestedSaveView: ($, { view, label, config }) => $.run(SaveView.make({ id: view, label, view: config }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSaveView: ($, { id }) => {
			const views = inScope(AsyncResult.getOrElse($.queries.views, () => []), $.props.scope)
			const showing = savedView(views, $.props.view)?.id
			// a new view saved from My issues lands with the workspace's views
			const scope: IssueScope = $.props.scope._tag === "Mine" && !id.startsWith(MINE) ? { _tag: "All" } : $.props.scope
			return id === showing ? $.evolve({ config: null }) : $.evolve({ config: null }).run(Router.push(IssueTrackerRoute, viewRoute(scope, id, undefined)).pipe(Command.asNoop))
		},
		RequestedShareView: ($, { view, shared }) => $.run(ShareView.make({ id: view, shared }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedMarkView: ($, { view, mark }) => $.run(ChangeView.make({ change: { _tag: "Mark", id: view, mark } }).pipe(Command.match({
			onSuccess: () => IssuesPageMessage.Settled(),
			onFailure: () => IssuesPageMessage.Refused({ reason: "Couldn't change the view." }),
		}))),
		RequestedDeleteView: ($, { view }) => $.run(DeleteView.make({ id: view }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededDeleteView: ($, { id }) => {
			const views = inScope(AsyncResult.getOrElse($.queries.views, () => []), $.props.scope)
			return id === $.props.view ? $.run(Router.push(IssueTrackerRoute, viewRoute($.props.scope, views[0]?.id ?? "", views[0]?.id)).pipe(Command.asNoop)) : $.model
		},
		SearchedIssues: ($, { query }) => $.evolve({ query }),
		Resized: ($, { compact }) => $.evolve({ compact }),
		RequestedEdit: ($, { request, item, key, value }) => {
			// each value is read before it lands, so Undo can put it back
			const change = changeOf([{ item, key, value }], AsyncResult.getOrElse($.queries.issues, () => []))
			const first = $.model.gathering.length === 0 && change.length > 0
			const step = $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)], gathering: (g) => [...g, ...change], gatheredFrom: (g) => (first ? request : g) })
				.run(UpdateIssue.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds")))
			return first ? step.run(GatherChange.make({})) : step
		},
		GatheredChange: ($) => {
			const change = $.model.gathering
			if (change.length === 0) return $.model
			// the root's toast offers Undo while this is the newest change
			const id = changeToast($.model.gatheredFrom)
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const fields = issueFieldsFor(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), all)
			return $.evolve({ gathering: [] })
				.emit(PageEvents.Changed({ change, toast: id }))
				.send(ToastProvider, showToast({ id, title: describeChange(change, fields, all, { one: "issue", other: "issues" }) }))
		},
		RequestedReorder: ($, { item, before }) => $.run(ReorderIssue.make({ id: item, before }).pipe(Command.asNoop)),
		SucceededUpdateIssue: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedUpdateIssue: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: item } })).pipe(Command.asNoop)),
		RequestedCreate: ($, { group, values }) => {
			// a "+" in a group starts the issue in that group; a team's page starts it in the team
			const views = inScope(AsyncResult.getOrElse($.queries.views, () => []), $.props.scope)
			const config = draftOf($.model, $.props) ?? savedView(views, $.props.view)?.view
			const grouped = group !== undefined && config?.groupBy != null ? { [config.groupBy]: group === "" ? null : group } : {}
			const team: Record<string, Value> = $.props.scope._tag === "Team" ? { team: $.props.scope.team } : {}
			return $.emit(PageEvents.RequestedCreate({ values: { ...team, ...grouped, ...values } }))
		},
		PressedMoveKey: ($) => $.evolve({ focusAsked: (n) => n + 1 }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedTimelineRange: ($, { from, to }) => $.evolve({ range: { from, to } }),
		RequestedTimelineScale: ($, { scale }) => $.evolve({ scale }),
		RequestedRowAction: ($, { action, items }) => {
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const picked = rowAction(action, items.flatMap((id) => all.filter((i) => i.id === id)), AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), typeof location === "undefined" ? "" : location.origin)
			switch (picked?._tag) {
				case "Copy": return $.run(CopyText.make({ text: picked.text }).pipe(Command.map((ok) => IssuesPageMessage.Copied({ copied: ok, what: picked.what }))))
				case "Favorite": return $.run(FavoriteIssues.make({ issues: picked.issues })).send(ToastProvider, showToast({ id: "favorited", title: picked.toast }))
				case "Archive": return $.run(ArchiveIssues.make({ ids: picked.ids })).send(ToastProvider, showToast({ id: "archived", title: picked.toast }))
				case "Delete": {
					// read before it lands, so the root's Undo brings them back
					const change = changeOf(picked.ids.map((item) => ({ item, key: "deletedAt", value: $.props.now })), all)
					const toast = changeToast(`delete:${picked.ids.join(",")}:${$.props.now}`)
					return $.run(DeleteIssues.make({ ids: picked.ids }).pipe(Command.afterRefetch("3 seconds"))).emit(PageEvents.Changed({ change, toast })).send(ToastProvider, showToast({ id: toast, title: picked.toast }))
				}
				case "Duplicate": return $.run(CopyIssue.make({ id: picked.id }).pipe(Command.match({
					onSuccess: (copy) => IssuesPageMessage.Opened({ id: copy.id, toast: `Made a copy: ${copy.id}` }),
					onFailure: (e) => IssuesPageMessage.Refused({ reason: e._tag === "IssueRefused" ? e.reason : "This issue no longer exists." }),
				})))
				case "Convert": return $.run(ConvertToProject.make({ id: picked.id }).pipe(Command.match({
					onSuccess: (project) => IssuesPageMessage.OpenedProject({ id: project.id, toast: `${picked.id} is now the project ${project.name}` }),
					onFailure: (e) => IssuesPageMessage.Refused({ reason: e._tag === "IssueRefused" ? e.reason : "This issue no longer exists." }),
				})))
				case "Refuse": return $.send(ToastProvider, showToast({ id: "archived", title: picked.toast }))
				default: return $.model
			}
		},
		Copied: ($, { copied, what }) => $.send(ToastProvider, showToast({ id: "copied", title: copiedToast(copied, what) })),
		RequestedNewLabel: ($, { label, items }) => $.run(AddLabelTo.make({ name: label, items }).pipe(Command.match({
			onSuccess: () => IssuesPageMessage.Settled(),
			onFailure: ({ reason }) => IssuesPageMessage.Refused({ reason }),
		}))),
		Refused: ($, { reason }) => $.send(ToastProvider, showToast({ id: "refused", title: reason })),
		Opened: ($, { id, toast }) => $.send(ToastProvider, showToast({ id: `opened:${id}`, title: toast }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		OpenedProject: ($, { id, toast }) => $.send(ToastProvider, showToast({ id: `opened:${id}`, title: toast }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		Settled: ($) => $.model,
		RequestedColumnVisibility: ($, { group, hidden }) => {
			const views = inScope(AsyncResult.getOrElse($.queries.views, () => []), $.props.scope)
			const by = (draftOf($.model, $.props) ?? savedView(views, $.props.view)?.view)?.groupBy
			if (by == null) return $.model
			return $.evolve({ hiddenColumns: (all) => withColumn(all, by, group, hidden) })
		},
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: $.props.scope._tag === "Team" ? { team: $.props.scope.team } : {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				case "favorite": {
					const { kind, target, label, on } = command
					return $.run(ChangeFavorites.make({ change: { _tag: "Set", kind, target, label, on } }).pipe(Command.match({
						onSuccess: () => IssuesPageMessage.Settled(),
						onFailure: () => IssuesPageMessage.Refused({ reason: "Couldn’t change your favorites." }),
					}))).send(ToastProvider, showToast({ id: "favorited", title: on ? `Added ${label} to favorites` : `Removed ${label} from favorites` }))
				}
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { query, outcomes, compact } = model
		const { scope, now } = h.props
		const issuesResult = h.queries.issues
		const viewsResult = h.queries.views
		const all: ReadonlyArray<Item> = AsyncResult.getOrElse(issuesResult, () => [])
		const allViews = AsyncResult.getOrElse(viewsResult, () => [])
		const views = inScope(allViews, scope)
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const issues = scopeIssues(all, scope, workspace.states)
		const saved = savedView(views, h.props.view)
		const fields = issueFieldsFor(workspace, all)
		const view = draftOf(model, h.props) ?? saved?.view
		const needle = query.trim().toLowerCase()
		// each title links to its page, so a click, a middle click and "copy link" all work
		const linked = issues.map((item) => ({ ...item, href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: item.id } })) }))
		const records = needle === "" ? linked : linked.filter((item) => `${item.id} ${item.title}`.toLowerCase().includes(needle))
		// the bar names the place; the tabs under it name the view
		const title = scope._tag === "Team" ? (teamIn(workspace, scope.team)?.name ?? "Team") : scope._tag === "Mine" ? "My issues" : "Issues"
		// the command menu stars a team's page, or else the saved view on screen
		const star = scope._tag === "Team"
			? { kind: "team", target: scope.team, label: title }
			: saved === undefined ? undefined : { kind: "view", target: saved.id, label: scope._tag === "Mine" ? `My issues: ${saved.label}` : saved.label }
		const starred = star !== undefined && isFavorite(AsyncResult.getOrElse(h.queries.favorites, () => []), star.kind, star.target)
		const pageCommands = star === undefined ? [] : favoriteCommand(commandId({ _tag: "favorite", ...star, on: !starred }), starred, scope._tag === "Team" ? "This team" : "This view")
		const common = {
			RequestedEdit: (e: Edit) => IssuesPageMessage.RequestedEdit(e),
			// "New label …" from the labels picker; no other field makes new choices
			RequestedNewChoice: ({ key, label, items }: { readonly key: string; readonly label: string; readonly items: ReadonlyArray<string> }) =>
				key === "labels" ? IssuesPageMessage.RequestedNewLabel({ label, items }) : undefined,
			RequestedColumnVisibility: ({ group, hidden }: { readonly group: string; readonly hidden: boolean }) => IssuesPageMessage.RequestedColumnVisibility({ group, hidden }),
			RequestedOpen: ({ item }: { readonly item: string }) => IssuesPageMessage.RequestedOpen({ item }),
			RequestedCreate: ({ group, values }: { readonly group?: string | undefined; readonly values?: Readonly<Record<string, Value>> | undefined }) =>
				IssuesPageMessage.RequestedCreate({ ...(group === undefined ? {} : { group }), ...(values === undefined ? {} : { values }) }),
			RequestedAction: ({ action, items }: { readonly action: string; readonly items: ReadonlyArray<string> }) => IssuesPageMessage.RequestedRowAction({ action, items }),
			RequestedReorder: ({ item, before }: { readonly item: string; readonly before: string | null }) => IssuesPageMessage.RequestedReorder({ item, before }),
			RequestedView: ({ view }: { readonly view: View }) => IssuesPageMessage.RequestedView({ view }),
			Selected: () => undefined,
		}
		const ready = () => {
			if (view === undefined) {
				return EmptyState(h, { title: "This view doesn’t exist", hint: "It may have been deleted. Pick another view in the sidebar." })
			}
			const shown = compact ? { ...view, hidden: [...view.hidden, ...compactHidden] } : view
			const key = `${saved?.id ?? "unsaved"}:${view.layout}`
			if (view.layout === "timeline") {
				const from = model.range?.from ?? addDays(now, -14)
				const to = model.range?.to ?? addDays(now, 56)
				return h.div.attrs(sx(styles.timeline)).children(Timeline(h, {
					key,
					props: {
						label: "Issues", agentId: `issue-tracker-timeline:${key}`, records: withStart(records), fields, view: shown, colorBy: "status", bar: ["assignee"],
						from, to, scale: model.scale, today: now.slice(0, 10), outcomes, locale: localeOf(h, undefined) ?? "en-US",
						dependencies: records.flatMap((i) => (Array.isArray(i.values["blocks"]) ? i.values["blocks"] : []).map((to) => ({ from: i.id, to }))),
						// a dot past a bar's end drags out a new "blocks"
						linkable: true,
						milestones: workspace.projects.flatMap((p) => p.milestones.filter((m) => m.target >= from && m.target <= to).map((m) => ({ id: m.id, label: `${p.name}: ${m.name}`, date: m.target }))),
					},
					onEmit: {
						...common,
						RequestedRange: ({ from, to }) => IssuesPageMessage.RequestedTimelineRange({ from, to }),
						RequestedScale: ({ scale }) => IssuesPageMessage.RequestedTimelineScale({ scale }),
						RequestedDependency: ({ from, to }) => {
							const blocks = records.find((i) => i.id === from)?.values["blocks"]
							return IssuesPageMessage.RequestedEdit({ request: `link:${from}:${to}`, item: from, key: "blocks", value: [...(Array.isArray(blocks) ? blocks : []), to] })
						},
					},
				}))
			}
			return view.layout === "board"
				? Board(h, { key, props: { label: "Issues", agentId: `issue-tracker-board:${key}`, records, fields: boardFields(fields, view, workspace.states), view: shown, shortcuts: issueShortcuts, outcomes, card, create: "New issue", reorderable: true, menu: rowMenu,
					hiddenColumns: view.groupBy == null ? [] : (model.hiddenColumns[view.groupBy] ?? []), noun: { one: "issue", other: "issues" }, locale: localeOf(h, undefined) ?? "en-US" },
					onEmit: common })
				// a narrow list gives its width to titles: no checkboxes (j/k and x still select) and no keys
				: RecordList(h, { key, props: { label: "Issues", agentId: `issue-tracker-list:${key}`, records: compact ? records.map(({ prefix: _, ...item }) => item) : records, fields, selectable: !compact, reorderable: true, view: shown, shortcuts: issueShortcuts, outcomes, columns: listColumns, menu: rowMenu, fresh: h.props.fresh === null ? [] : [h.props.fresh], today: now.slice(0, 10),
					create: "New issue", noun: { one: "issue", other: "issues" }, locale: localeOf(h, undefined) ?? "en-US",
					empty: { title: needle === "" ? "No issues match this view" : `No issues match “${query.trim()}”`, hint: "Change the filter or clear the search.", create: "New issue", art: "views" } },
				onEmit: common })
		}
		const stage = () => QueryView(h, AsyncResult.all({ issues: issuesResult, views: viewsResult, workspace: h.queries.workspace }), {
			label: "Loading issues",
			fill: true,
			loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading issues", shape: "rows", count: 8 })),
			copy: { Unreachable: "Couldn’t load the issues." },
			retry: IssuesPageMessage.ClickedRetry(),
			ready,
		})
		return h.div.attrs(sx(frame.page)).onMount(ObserveLayout()).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				// the name and one action; search is the sidebar's and Mod+K's
				trail: [{ label: title }],
				actions: [
					Button(h, { emphasis: "ghost" }).attrs({ "aria-label": "New issue", "aria-keyshortcuts": "C" }).on("click", IssuesPageMessage.RequestedCreate({}))
						.children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.newLabel)).children("New issue")),
				],
			}),
			view !== undefined && h.div.attrs(sx(styles.bar)).children(ViewToolbar(h, {
				props: { label: "Issues", agentId: "issue-tracker-view", fields, view, views, active: saved?.id ?? null, layouts: ["list", "board", "timeline"], display: true, can: ["shareViews"],
					count: !AsyncResult.isSuccess(issuesResult) ? undefined : { shown: filterItems(records, view.filter, fields).length, total: issues.length, noun: { one: "issue", other: "issues" } }, locale: localeOf(h, undefined) ?? "en-US",
					// the issues the filter picks from: each choice counts its issues, and dates offer quick picks from today
					items: records, today: now.slice(0, 10) },
				onEmit: only({
					RequestedView: ({ view }) => IssuesPageMessage.RequestedView({ view }),
					RequestedSelectView: ({ view }) => IssuesPageMessage.SelectedView({ view }),
					RequestedSaveView: (e) => IssuesPageMessage.RequestedSaveView(e),
					RequestedDeleteView: ({ view }) => IssuesPageMessage.RequestedDeleteView({ view }),
					RequestedShareView: ({ view, shared }) => IssuesPageMessage.RequestedShareView({ view, shared }),
					RequestedMarkView: ({ view, mark }) => IssuesPageMessage.RequestedMarkView({ view, mark }),
					// a rename saves the view under its new name, as it was saved
					RequestedRenameView: ({ view: id, label }) => {
						const renamed = views.find((v) => v.id === id)
						return renamed === undefined ? undefined : IssuesPageMessage.RequestedSaveView({ view: id, label, config: renamed.view })
					},
				}),
			})),
			h.div.attrs(sx(styles.stage)).onMount(FocusIssues({ asked: model.focusAsked })).children(stage()),
			h.details.attrs(sx(styles.footer)).children(
				h.summary.attrs(sx(styles.summary)).children(
					h.span.children("Keyboard shortcuts"),
					!compact && h.span.attrs({ "aria-hidden": "true", ...sx(styles.hints) }).children(
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "j"), Kbd(h, "k"), "move"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "x"), "select"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "space"), "peek"),
						h.span.attrs(sx(styles.hint)).children(...issueShortcuts.slice(0, 3).map((s) => Kbd(h, s.key)), "change"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "?"), "all keys"),
					),
				),
				h.div.attrs(sx(styles.legend)).children(KeymapLegend(h, collectionKeymap(issueShortcuts), "Issue keyboard shortcuts")),
			),
			TrackerCommands(h, {
				commands: joinCommands(pageCommands, navigationCommands(all, allViews, workspace, now)),
				placeholder: "Jump to a view or an issue…",
				onCommand: (id) => IssuesPageMessage.RequestedCommand({ id }),
			}),
		)] }))
	},
})

/** The page with its queries and Commands, over the root's `Issues`. */
export const IssuesPage = IssuesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, ListFavorites.layer, ChangeFavorites.layer, UpdateIssue.layer, ReorderIssue.layer, SaveView.layer, DeleteView.layer, ShareView.layer, ChangeView.layer, FavoriteIssues.layer, ArchiveIssues.layer, DeleteIssues.layer, AddLabelTo.layer, CopyIssue.layer, ConvertToProject.layer).pipe(Layer.provide(IssuesLive)),
))
