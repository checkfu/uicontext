import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Share } from "@effect/ui-native/kit/Share"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { RunSummary } from "../../../../domain/Run.ts"
import { matchesAll, queryWords } from "../../../../domain/TextSearch.ts"
import { runTotals } from "../../../../domain/Run.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { labels } from "../../../../locale/labels.ts"
import { runsLabels } from "../../../../locale/en/runs.ts"
import { filterOf, filterWords, RunFilter } from "../../../../Runs.core.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { StatTile } from "../../../../native/StatTile.ts"
import { TextField } from "../../../../native/TextField.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { LoadMore, QueryView } from "../../../../native/QueryView.ts"
import { type HistoryEntry, needsLook } from "../../domain/Workflow.ts"
import { ListHistory } from "../../queries/ListHistory.ts"
import { ListRuns } from "../../queries/ListRuns.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { runRoute, WorkflowRoute } from "../../routes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { Row, RunBadge, runMeta, runWords, styles } from "../parts.ts"
import { daysCsv, runSeries, USAGE_DAYS, usageDays } from "../../usageReport.ts"

// Runs on a phone, newest first: one workflow's, or every workflow's (the history), where All,
// Failed and Usage switch in place. On both, a search finds runs by their data. A row opens the run and its
// steps; Usage shows the last 30 days and shares them as CSV.

const RunListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedFilter: { show: Schema.Literals(["all", "failed", "usage"]) },
	TypedSearch: { q: Schema.String },
	PickedOutcome: { outcome: RunFilter },
	PressedShare: {},
	PressedRun: { workflow: Schema.String, run: Schema.String },
	PressedMore: { list: Schema.String },
})

/** Runs drawn at first, and how many more each Show more draws. */
export const RUN_PAGE = 60

/** Which runs are listed: the workflow, filter and search. A new list starts from its first page. */
const listOf = (p: { readonly workflow: string | null; readonly failed: boolean; readonly q: string; readonly outcome: RunFilter }) => `${p.workflow ?? "*"}|${p.failed}|${p.outcome}|${p.q.trim()}`

const { t } = labels(runsLabels)

export const RunList = Native.component({
	name: "RunList",
	props: Schema.Struct({
		/** one workflow's runs; null for every workflow's */
		workflow: Schema.NullOr(Schema.String),
		failed: Schema.Boolean,
		/** the last 30 days, in place of the runs; the history only */
		usage: Schema.Boolean,
		/** words the runs shown have in their title, failure, trigger or data */
		q: Schema.String,
		now: Schema.String,
		/** the history as a first screen (LargeTitle.ts) */
		page: Schema.optional(PageProp),
	}),
	/** pages drawn past the first, for the list they were drawn for; a workflow's search and outcome chip, which its route doesn't keep */
	model: Schema.Struct({ more: Schema.NullOr(Schema.Struct({ list: Schema.String, pages: Schema.Number })), find: Schema.String, outcome: RunFilter }),
	message: RunListMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: {
		history: { query: ListHistory, args: () => ({}) },
		runs: { query: ListRuns, args: ({ props }) => (props.workflow === null ? undefined : { id: props.workflow }) },
		workflows: { query: ListWorkflows, args: () => ({}) },
	},
}).make({
	init: () => ({ more: null, find: "", outcome: "all" as const }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		// the filter swaps in place, so Back leaves the history rather than walking its filters
		PickedFilter: ($, { show }) => $.run(Router.replace(WorkflowRoute, WorkflowRoute.History({ search: show === "all" ? {} : show === "failed" ? { status: "failed" } : { tab: "usage" } })).pipe(Command.asNoop)),
		TypedSearch: ($, { q }) => {
			if ($.props.workflow !== null) return $.evolve({ find: q })
			const search = { ...($.props.failed ? { status: "failed" as const } : {}), ...(q.trim() === "" ? {} : { q }) }
			return $.run(Router.replace(WorkflowRoute, WorkflowRoute.History({ search })).pipe(Command.asNoop))
		},
		PickedOutcome: ($, { outcome }) => $.evolve({ outcome }),
		PressedShare: ($) => AsyncResult.isSuccess($.queries.history)
			? $.run(Share.make({ title: "Runs by day", message: daysCsv(usageDays($.queries.history.value, $.props.now)) }).pipe(Command.asNoop))
			: $.model,
		PressedRun: ($, { workflow, run }) => $.run(Router.push(WorkflowRoute, runRoute(workflow, run)).pipe(Command.asNoop)),
		PressedMore: ($, { list }) => $.evolve({ more: { list, pages: ($.model.more?.list === list ? $.model.more.pages : 0) + 1 } }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { workflow, failed, usage, now, page } = h.props
		const q = workflow === null ? h.props.q : model.find
		const loading = workflow === null ? AsyncResult.isInitial(h.queries.history) : AsyncResult.isInitial(h.queries.runs)
		// a failure says so, where an empty history would otherwise show
		const listed: AsyncResult.AsyncResult<unknown, unknown> = workflow === null ? h.queries.history : h.queries.runs
		if (AsyncResult.isFailure(listed)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, listed, { label: "Loading runs", fill: true, retry: RunListMessage.PressedRetry(), ready: () => null }))
		const titles = new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title]))
		const entries: ReadonlyArray<HistoryEntry> = workflow === null
			? AsyncResult.getOrElse(h.queries.history, () => [])
			: AsyncResult.getOrElse(h.queries.runs, () => [] as ReadonlyArray<RunSummary>).map((run) => ({ workflow, run }))
		const words = queryWords(q)
		const outcome = workflow === null ? "all" : model.outcome
		const counts = { all: entries.length, failed: 0, succeeded: 0, active: 0, other: 0 }
		for (const e of entries) counts[filterOf(e.run)]++
		const kinds = (["failed", "succeeded", "active", "other"] as const).filter((f) => counts[f] > 0)
		const shown = entries.filter((e) => (!failed || needsLook(e.run)) && (outcome === "all" || filterOf(e.run) === outcome) && (words.length === 0 || matchesAll(words, e.run.title, e.run.reason ?? "", e.run.trigger ?? "", e.data ?? "")))
		const search = TextField(h, { label: "Search runs", value: q, placeholder: "Runs and their data", returnKey: "search", autoCapitalize: "none", onChange: (value) => RunListMessage.TypedSearch({ q: value }), testID: "run-search" })
		const locale = localeRead(h)?.locale ?? "en-US"
		// one workflow's runs filter by outcome with the same chips as the kit's run history
		const chips = kinds.length > 1 && h.scroll.horizontal(true).prop("showsHorizontalScrollIndicator", false).contentContainerStyle({ flexDirection: "row", gap: theme.space.md })
			.prop("role", "list").prop("accessibilityLabel", t(h, "runs.showRuns")).children(
				...(["all", ...kinds] as const).map((f) => h.view.key(f).children(Chip(h, {
					label: `${t(h, filterWords[f])} ${formatNumber(counts[f], locale)}`,
					selected: outcome === f,
					onPress: RunListMessage.PickedOutcome({ outcome: f }),
				}))),
			)
		const filter = workflow !== null
			? h.view.style({ padding: theme.space.xl, gap: theme.space.lg }).children(chips, search)
			// under a large title, which brings its own gap
			: h.view.style({ padding: theme.space.xl, gap: theme.space.lg, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).children(SegmentedControl(h, {
				label: "Show",
				value: usage ? "usage" : failed ? "failed" : "all",
				options: [{ value: "all", label: "All runs" }, { value: "failed", label: "Failed", count: entries.filter((e) => needsLook(e.run)).length }, { value: "usage", label: "Usage" }],
				onChange: (value) => RunListMessage.PickedFilter({ show: value === "failed" ? "failed" : value === "usage" ? "usage" : "all" }),
				fullWidth: true,
			}), !usage && search)
		if (workflow === null && usage) {
			const days = loading ? [] : usageDays(entries, now)
			const totals = runTotals(days)
			const width = pageWidth(layoutOf(h), theme.density.sidebar) - theme.space.xl * 2
			const tile = (label: string, value: number | null, more: { readonly trend?: ReadonlyArray<number>; readonly good?: "down"; readonly format?: { readonly style: "percent" } } = {}) =>
				h.view.style({ flexBasis: "47%", flexGrow: 1 }).children(StatTile(h, { label, value, loading, locale, ...more }))
			return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "usage").pipe(pageScroll(h, page)).children(LargeTitle(h, page), filter, h.view.style(s.padded).children(
				h.view.style({ flexDirection: "row", flexWrap: "wrap", gap: theme.space.md }).children(
					tile("Runs", totals.runs, { trend: days.map((d) => d.runs) }),
					tile("Tasks", totals.cost, { trend: days.map((d) => d.cost) }),
					tile("Failed runs", totals.failed, { trend: days.map((d) => d.failed), good: "down" }),
					tile("Succeeded", totals.successRate, { format: { style: "percent" } }),
				),
				Chart(h, { type: "bar", label: "Succeeded and failed runs by day", series: runSeries(days), x: { kind: "time", unit: "day" }, stacked: "stacked", width, height: 180, status: loading ? "loading" : "ready", locale, empty: `No runs in the last ${USAGE_DAYS} days.` }),
				h.text.style(s.note).children("Tests aren’t counted."),
				Button(h, { label: "Share runs by day as CSV", onPress: RunListMessage.PressedShare(), disabled: loading }),
			))
		}
		// thousands of runs draw a page at a time
		const list = listOf({ workflow, failed, q, outcome })
		const drawn = ((model.more?.list === list ? model.more.pages : 0) + 1) * RUN_PAGE
		const body = loading
			? h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 52 }))))
			: shown.length === 0
				? EmptyState(h, words.length > 0 ? { title: "No runs match", hint: "Try other words." } : failed ? { title: "Nothing failed", hint: "Failed runs wait here until someone replays them." } : { title: "No runs yet", hint: "Runs show here as the trigger fires." })
				: h.view.children(...shown.slice(0, drawn).map(({ workflow: id, run }) => {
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
				}), LoadMore(h, { hasMore: shown.length > drawn, onMore: RunListMessage.PressedMore({ list }), label: `Show ${Math.min(RUN_PAGE, shown.length - drawn)} more` }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(LargeTitle(h, page), filter, body)
	},
})
