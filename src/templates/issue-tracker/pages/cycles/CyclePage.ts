import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { defaultView, Value } from "../../../../domain/Record.ts"
import { RecordList } from "../../../../RecordList.ts"
import { Edit } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { color, corner, font, space, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { CapacityMeter, cycleDates, cycleWhen, CycleProgress } from "../../components/CycleProgress.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { issueFieldsFor, IssuesTag, issueShortcuts, quietFields } from "../../domain/Issue.ts"
import { cycleName, cycleState, cycleTotals, points, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/cycles/:id`: one cycle's issues by status, beside its progress: capacity, scope, started and
// completed, and the burn-up. When work is left at the end, "Move unfinished issues" carries every
// open issue into the next cycle at once; the burn-up's scope steps down as they go.

export const CyclePageMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	RequestedOpen: { item: Schema.String },
	RequestedCreate: { group: Schema.optional(Schema.String) },
	SucceededEditCycleIssue: { request: Schema.String },
	FailedEditCycleIssue: { request: Schema.String, reason: Schema.String },
	ClickedRollover: {},
	ClosedRollover: {},
	ConfirmedRollover: {},
	SucceededRolloverCycle: { count: Schema.Number, to: Schema.String },
	FailedRolloverCycle: { reason: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})
type CyclePageMessage = typeof CyclePageMessage.Type

export class EditCycleIssue extends Command.Service<EditCycleIssue>()("issue-tracker/EditCycleIssue", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: CyclePageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, id, key, value }) =>
		issues.update({ id, key, value }).pipe(Effect.match({
			onSuccess: () => CyclePageMessage.SucceededEditCycleIssue({ request }),
			onFailure: (error) => CyclePageMessage.FailedEditCycleIssue({ request, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists." }),
		}))))
}

export class RolloverCycle extends Command.Service<RolloverCycle>()("issue-tracker/RolloverCycle", {
	args: { from: Schema.String, to: Schema.String, toName: Schema.String },
	success: CyclePageMessage,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ from, to, toName }) =>
		issues.rollover(from, to).pipe(Effect.match({
			onSuccess: (count) => CyclePageMessage.SucceededRolloverCycle({ count, to: toName }),
			onFailure: ({ reason }) => CyclePageMessage.FailedRolloverCycle({ reason }),
		}))))
}

const wide = "@container (min-width: 960px)"
const styles = stylex.create({
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1fr) 380px" }, gridTemplateRows: { default: "auto minmax(0, 1fr)", [wide]: "minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	list: { display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0, order: { default: 2, [wide]: 1 } },
	side: {
		display: "grid", alignContent: "start", gap: space.lg, minWidth: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.lg, order: { default: 1, [wide]: 2 },
		borderInlineStartWidth: { default: 0, [wide]: 1 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBottomWidth: { default: 1, [wide]: 0 }, borderBottomStyle: "solid", borderBottomColor: color.line,
		maxHeight: { default: "45dvh", [wide]: "none" },
	},
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	tag: { display: "inline-flex", alignItems: "center", height: 22, paddingInline: space.sm, borderRadius: corner.tag, backgroundColor: color.selected, color: color.muted, fontSize: font.xs, fontWeight: weight.medium, whiteSpace: "nowrap" },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.sm },
	rollover: { display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised },
	rolloverText: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	loading: { padding: space.xl },
	confirm: { margin: 0, fontSize: font.sm, lineHeight: 1.55 },
})

const IssueListColumns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "status", at: "start", iconOnly: true },
	{ key: "labels" },
	{ key: "estimate" },
	{ key: "assignee", iconOnly: true },
] as const

const CyclePageModel = Schema.Struct({ outcomes: Schema.Array(Outcome), confirming: Schema.Boolean, moving: Schema.Boolean })

const emptyWorkspace: Workspace = { cycles: [], projects: [], initiatives: [] }
const cycleView = defaultView("list", { groupBy: "status", sort: [{ key: "priority", direction: "asc" }], hidden: [...quietFields, "cycle", "due"] })

export const CyclePageNoDeps = Html.component({
	name: "CyclePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: CyclePageModel,
	message: CyclePageMessage,
	events: PageEvents,
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, outcomes: [], confirming: false, moving: false }),
}).make({
	init: () => ({ outcomes: [], confirming: false, moving: false }),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditCycleIssue.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededEditCycleIssue: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditCycleIssue: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: item } })).pipe(Command.asNoop)),
		RequestedCreate: ($, { group }) => $.emit(PageEvents.RequestedCreate({ values: { cycle: $.props.id, ...(group === undefined ? {} : { status: group }) } })),
		ClickedRollover: ($) => $.evolve({ confirming: true }),
		ClosedRollover: ($) => $.evolve({ confirming: false }),
		ConfirmedRollover: ($) => {
			const workspace = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace)
			const next = nextCycle(workspace, $.props.id)
			return next === undefined || $.model.moving
				? $.model
				: $.evolve({ confirming: false, moving: true }).run(RolloverCycle.make({ from: $.props.id, to: next.id, toName: cycleName(next) }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededRolloverCycle: ($, { count, to }) =>
			$.evolve({ moving: false }).send(ToastProvider, showToast({ id: `rollover:${$.props.id}`, title: count === 1 ? `Moved 1 issue to ${to}` : `Moved ${count} issues to ${to}`, variant: "success" })),
		FailedRolloverCycle: ($, { reason }) =>
			$.evolve({ moving: false }).send(ToastProvider, showToast({ id: `rollover-failed:${$.props.id}`, title: "Nothing moved", description: reason, variant: "danger" })),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: { cycle: $.props.id } }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { now, id } = h.props
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cycle = workspace.cycles.find((c) => c.id === id)
		const fields = issueFieldsFor(workspace, all)
		const records = all.filter((i) => i.values["cycle"] === id).map((i) => ({ ...i, href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: i.id } })) }))
		const next = nextCycle(workspace, id)
		const totals = cycle === undefined ? undefined : cycleTotals(cycle, all)
		const unfinishedPoints = totals?.unfinished.reduce((n, i) => n + points(i), 0) ?? 0
		const state = cycle === undefined ? undefined : cycleState(cycle, now)
		const ready = () => {
			if (cycle === undefined || totals === undefined) {
				return EmptyState(h, { headingLevel: 2, title: "This cycle doesn’t exist", hint: "It may have been removed.",
					actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Cycles()) }).children("All cycles")] })
			}
			return h.div.attrs(sx(styles.split)).children(
				h.div.attrs(sx(styles.list)).children(RecordList(h, {
					key: `cycle:${id}`,
					props: {
						label: `${cycleName(cycle)} issues`, agentId: `issue-tracker-cycle:${id}`, records, fields, view: cycleView, shortcuts: issueShortcuts, outcomes: model.outcomes,
						columns: IssueListColumns, create: "New issue", locale: localeOf(h, undefined) ?? "en-US",
						empty: { title: "Nothing is planned into this cycle", hint: "Set an issue’s cycle, or create one here.", create: "New issue" },
					},
					onEmit: only({
						RequestedEdit: (e) => CyclePageMessage.RequestedEdit(e),
						RequestedOpen: ({ item }) => CyclePageMessage.RequestedOpen({ item }),
						RequestedCreate: ({ group }) => CyclePageMessage.RequestedCreate(group === undefined ? {} : { group }),
					}),
				})),
				h.aside.attrs({ "aria-label": `${cycleName(cycle)} progress`, ...sx(styles.side) }).children(
					h.div.attrs(sx(styles.head)).children(
						h.span.attrs(sx(styles.tag)).children(state === "current" ? "Current" : state === "upcoming" ? "Upcoming" : "Completed"),
						h.span.attrs(sx(styles.tag)).children(cycleDates(cycle, localeOf(h, undefined) ?? "en-US")),
					),
					h.h1.attrs(sx(styles.title)).children(cycleName(cycle)),
					h.div.attrs(sx(styles.meta)).children(CapacityMeter(h, cycle, all), h.span.children(cycleWhen(cycle, now))),
					CycleProgress(h, { cycle, issues: all, now }),
					totals.unfinished.length > 0 && next !== undefined && state !== "upcoming" &&
						h.div.attrs(sx(styles.rollover)).children(
							h.p.attrs(sx(styles.rolloverText)).children(
								`${totals.unfinished.length === 1 ? "1 issue is" : `${totals.unfinished.length} issues are`} still open (${unfinishedPoints === 1 ? "1 point" : `${unfinishedPoints} points`}).`,
							),
							Button(h, { size: "sm", emphasis: "outline" }).attrs({ "aria-busy": model.moving ? "true" : undefined })
								.on("click", CyclePageMessage.ClickedRollover())
								.children(model.moving ? "Moving…" : `Move unfinished issues to ${cycleName(next)}`),
						),
				),
			)
		}
		const body = () => QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
			label: "Loading cycle",
			fill: true,
			loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading cycle", shape: "rows", count: 8 })),
			copy: { Unreachable: "Couldn’t load this cycle." },
			retry: CyclePageMessage.ClickedRetry(),
			ready,
		})
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Cycles", href: IssueTrackerRoute.print(IssueTrackerRoute.Cycles()) }, { label: cycle === undefined ? "Cycle" : cycleName(cycle) }] }),
			body(),
			Dialog(h, { open: model.confirming, title: "Move unfinished issues?", size: "sm", onOpenChange: () => CyclePageMessage.ClosedRollover(), children: [
				DialogBody(h, [h.p.attrs(sx(styles.confirm)).children(
					cycle === undefined || next === undefined || totals === undefined ? "" :
						`${totals.unfinished.length === 1 ? "1 open issue" : `${totals.unfinished.length} open issues`} (${unfinishedPoints} points) move from ${cycleName(cycle)} to ${cycleName(next)}. Done and canceled issues stay.`,
				)]),
			],
			footer: [
				Button(h).attr("type", "button").on("click", CyclePageMessage.ClosedRollover()).children("Cancel"),
				Button(h, { tone: "primary" }).attr("type", "button").attr("autofocus", "").on("click", CyclePageMessage.ConfirmedRollover()).children("Move issues"),
				] }),
			TrackerCommands(h, {
				commands: navigationCommands(all, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => CyclePageMessage.RequestedCommand({ id }),
			}),
		)] }))
	},
})

/** The cycle after `id`, by number. */
const nextCycle = (workspace: Workspace, id: string) => {
	const from = workspace.cycles.find((c) => c.id === id)
	return from === undefined ? undefined : [...workspace.cycles].sort((a, b) => a.number - b.number).find((c) => c.number > from.number)
}

export const CyclePage = CyclePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, EditCycleIssue.layer, RolloverCycle.layer).pipe(Layer.provide(IssuesLive)),
))
