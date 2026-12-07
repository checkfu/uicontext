import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { RunSummary } from "../../../../domain/Run.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type HistoryEntry, needsLook } from "../../domain/Workflow.ts"
import { ListHistory } from "../../queries/ListHistory.ts"
import { ListRuns } from "../../queries/ListRuns.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { runRoute, WorkflowRoute } from "../../routes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { Row, RunBadge, runMeta, runWords, styles } from "../parts.ts"

// Runs on a phone, newest first: one workflow's, or every workflow's (the history), where All and
// Failed switch in place. A row opens the run and its steps.

const RunListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedFilter: { failed: Schema.Boolean },
	PressedRun: { workflow: Schema.String, run: Schema.String },
})

export const RunList = Native.component({
	name: "RunList",
	props: Schema.Struct({
		/** one workflow's runs; null for every workflow's */
		workflow: Schema.NullOr(Schema.String),
		failed: Schema.Boolean,
		now: Schema.String,
	}),
	model: Schema.Struct({}),
	message: RunListMessage,
	reads: { theme: themeSource },
	queries: {
		history: { query: ListHistory, args: () => ({}) },
		runs: { query: ListRuns, args: ({ props }) => (props.workflow === null ? undefined : { id: props.workflow }) },
		workflows: { query: ListWorkflows, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		// the filter swaps in place, so Back leaves the history rather than walking its filters
		PickedFilter: ($, { failed }) => $.run(Router.replace(WorkflowRoute, WorkflowRoute.History({ search: failed ? { status: "failed" } : {} })).pipe(Command.asNoop)),
		PressedRun: ($, { workflow, run }) => $.run(Router.push(WorkflowRoute, runRoute(workflow, run)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { workflow, failed, now } = h.props
		const loading = workflow === null ? AsyncResult.isInitial(h.queries.history) : AsyncResult.isInitial(h.queries.runs)
		// a failure says so, where an empty history would otherwise show
		const listed: AsyncResult.AsyncResult<unknown, unknown> = workflow === null ? h.queries.history : h.queries.runs
		if (AsyncResult.isFailure(listed)) return h.view.style(s.screen).children(QueryView(h, listed, { label: "Loading runs", fill: true, retry: RunListMessage.PressedRetry(), ready: () => null }))
		const titles = new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title]))
		const entries: ReadonlyArray<HistoryEntry> = workflow === null
			? AsyncResult.getOrElse(h.queries.history, () => [])
			: AsyncResult.getOrElse(h.queries.runs, () => [] as ReadonlyArray<RunSummary>).map((run) => ({ workflow, run }))
		const shown = failed ? entries.filter((e) => needsLook(e.run)) : entries
		const filter = workflow !== null
			? null
			: h.view.style({ padding: 16 }).children(SegmentedControl(h, {
				label: "Show",
				value: failed ? "failed" : "all",
				options: [{ value: "all", label: "All runs" }, { value: "failed", label: "Failed", count: entries.filter((e) => needsLook(e.run)).length }],
				onChange: (value) => RunListMessage.PickedFilter({ failed: value === "failed" }),
				fullWidth: true,
			}))
		const body = loading
			? h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 52 }))))
			: shown.length === 0
				? EmptyState(h, failed ? { title: "Nothing failed", hint: "Failed runs wait here until someone replays them." } : { title: "No runs yet", hint: "Runs show here as the trigger fires." })
				: h.view.children(...shown.slice(0, 60).map(({ workflow: id, run }) => {
					const title = workflow === null ? (titles.get(id) ?? run.title) : runMeta(run, now)
					const meta = workflow === null ? runMeta(run, now) : run.reason
					return h.view.key(run.id).children(Row(h, {
						title,
						meta,
						end: RunBadge(h, run),
						onPress: RunListMessage.PressedRun({ workflow: id, run: run.id }),
						label: [title, run.statusLabel ?? runWords[run.status], meta].filter((x) => x !== undefined).join(". "),
						testID: `run-row-${run.id}`,
					}))
				}))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(filter, body)
	},
})
