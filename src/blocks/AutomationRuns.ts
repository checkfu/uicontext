import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Select } from "../FormControls.ts"
import { sx } from "../Sx.ts"
import { RunDetail, RunHistory, RunHistoryEvents, RunStep, RunSummary } from "../Runs.ts"
import { color, font, leading, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { WorkspaceFrame, workspace } from "./WorkspaceFrame.ts"
import { only } from "../Emit.ts"
import { localeSource } from "../Locale.ts"

const Filters = [
	["", "All runs"], ["failed", "Failed"], ["running", "Running"], ["succeeded", "Succeeded"],
] as const
const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	Filtered: { status: Schema.String },
	Opened: { id: Schema.String },
	Replayed: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	Stopped: { id: Schema.String },
	Deleted: { ids: Schema.Array(Schema.String) },
})

const styles = stylex.create({
	stats: {
		display: "grid", gridTemplateColumns: { default: "repeat(4, 1fr)", "@container (max-width: 650px)": "repeat(2, 1fr)" },
		margin: 0, padding: 0, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	stat: { display: "grid", gap: space.xs, paddingInline: space.xxl, paddingBlock: space.lg },
	count: { order: -1, margin: 0, fontSize: font.xl, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.title, lineHeight: leading.title },
	filter: { justifySelf: "start", minWidth: "9rem" },
	history: { position: "relative", minWidth: 0, overflowX: "clip" },
	label: { color: color.muted, fontSize: font.sm },
})

/** A run history and inspector. Handle replay, stop, and delete requests in the app and pass updated runs back as props. */
export const AutomationRuns = /* @__PURE__ */ Html.component({
	name: "AutomationRuns",
	props: Schema.Struct({
		workspace: Schema.String,
		runs: Schema.Array(RunSummary),
		steps: Schema.Record(Schema.String, Schema.Array(RunStep)),
		timeZone: Schema.String,
	}),
	model: Schema.Struct({ status: Schema.String, selected: Schema.NullOr(Schema.String) }),
	message: Message,
	events: RunHistoryEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ status: "", selected: null }),
	update: {
		Filtered: ($, { status }) => $.evolve({ status }),
		Opened: ($, { id }) => $.evolve({ selected: id }).emit(RunHistoryEvents.RequestedOpen({ id })),
		Replayed: ($, { ids, from }) => $.emit(RunHistoryEvents.RequestedReplay({ ids, from })),
		Stopped: ($, { id }) => $.emit(RunHistoryEvents.RequestedStop({ id })),
		Deleted: ($, { ids }) => $.emit(RunHistoryEvents.RequestedDelete({ ids })),
	},
	view: (h, model) => {
		const { runs, steps, timeZone } = h.props
		const visible = model.status === "" ? runs : runs.filter(({ status }) => status === model.status)
		const selected = visible.find(({ id }) => id === model.selected) ?? visible[0]
		const counts = [
			["Total runs", runs.length],
			["Succeeded", runs.filter(({ status }) => status === "succeeded").length],
			["Failed", runs.filter(({ status }) => status === "failed").length],
			["Running", runs.filter(({ status }) => status === "running").length],
		] as const
		const actions = {
			RequestedReplay: ({ ids, from }: Extract<typeof RunHistoryEvents.Type, { _tag: "RequestedReplay" }>) => Message.Replayed({ ids, from }),
			RequestedStop: ({ id }: Extract<typeof RunHistoryEvents.Type, { _tag: "RequestedStop" }>) => Message.Stopped({ id }),
		}
		return WorkspaceFrame(h, h.props.workspace, "Workflow runs", [
			h.dl.attrs(sx(styles.stats)).children(counts.map(([label, value]) =>
				h.div.key(label).attrs(sx(styles.stat)).children(h.dt.attrs(sx(styles.label)).children(label), h.dd.attrs(sx(styles.count)).children(String(value))),
			)),
			h.div.attrs(sx(workspace.columns, workspace.mainWide)).children(
				h.div.attrs(sx(workspace.pane)).children(
					h.div.attrs(sx(styles.filter)).children(Select(h).attr("aria-label", "Filter runs by status").value(model.status)
						.on("change", ({ value }) => Message.Filtered({ status: value }))
						.children(Filters.map(([value, label]) => h.option.key(label).attr("value", value).children(label)))),
					h.div.attrs(sx(styles.history)).children(RunHistory(h, {
						props: { runs: visible, label: "Run history", status: "ready", timeZone, selected: selected?.id ?? null, hideColumns: ["trigger", "duration", "cost"] },
						onEmit: only({ ...actions, RequestedOpen: ({ id }) => Message.Opened({ id }), RequestedDelete: ({ ids }) => Message.Deleted({ ids }) }),
					})),
				),
				h.div.attrs(sx(workspace.pane, workspace.secondary)).children(selected === undefined
					? h.p.attrs(sx(workspace.muted)).children("Select a run to see its steps.")
					: RunDetail(h, { key: selected.id, props: { run: selected, steps: steps[selected.id] ?? [], timeZone }, onEmit: only({ ...actions }) })),
			),
		])
	},
})
