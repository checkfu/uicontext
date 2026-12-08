import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { RunStep } from "../../../../domain/Run.ts"
import { formatDuration } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { GetRun } from "../../queries/GetRun.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { runRoute, WorkflowRoute } from "../../routes.ts"
import { ReplayRun } from "../commands.ts"
import { ReplayWithChanges } from "../../writes.ts"
import { ReplayInput } from "../../../../native/ReplayInput.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { RunBadge, runMeta, runTone, runWords, styles as shared } from "../parts.ts"

// One run on a phone: how it went, then each step in order with what it was given and returned,
// and why a step failed. A failed run replays from the step that failed; any run replays with its
// trigger's data changed.

const RunMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedReplay: {},
	ReplayedWith: { values: Schema.Record(Schema.String, Schema.String) },
	Replayed: { run: Schema.String },
	FailedReplay: {},
})

const styles = themed((t) => ({
	head: { padding: t.space.xl, gap: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	reason: { ...t.type.body, color: t.color.danger },
	step: { padding: t.space.xl, gap: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	stepHead: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	code: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
} as const))

export const RunScreen = Native.component({
	name: "RunScreen",
	props: Schema.Struct({ id: Schema.String, run: Schema.String, now: Schema.String }),
	model: Schema.Struct({ busy: Schema.Boolean }),
	message: RunMessage,
	reads: { theme: themeSource },
	queries: {
		record: { query: GetRun, args: ({ props }) => ({ id: props.id, run: props.run }) },
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
	},
}).make({
	init: () => ({ busy: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		PressedReplay: ($) =>
			$.evolve({ busy: true }).run(ReplayRun.make({ id: $.props.id, run: $.props.run, at: $.props.now }).pipe(Command.match({
				onSuccess: (runs) => runs[0] === undefined ? RunMessage.FailedReplay() : RunMessage.Replayed({ run: runs[0].id }),
				onFailure: () => RunMessage.FailedReplay(),
			}))),
		ReplayedWith: ($, { values }) =>
			$.model.busy ? $.model : $.evolve({ busy: true }).run(ReplayWithChanges.make({ id: $.props.id, run: $.props.run, values, at: $.props.now }).pipe(Command.match({
				onSuccess: (run) => RunMessage.Replayed({ run: run.id }),
				onFailure: () => RunMessage.FailedReplay(),
			}))),
		// the replay opens in place of this run, so Back still leads to the list
		Replayed: ($, { run }) => $.evolve({ busy: false }).run(Router.replace(WorkflowRoute, runRoute($.props.id, run)).pipe(Command.asNoop)),
		FailedReplay: ($) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `replay-failed:${$.props.run}`, title: "Couldn't replay this run", variant: "danger" })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.record
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the run", fill: true, retry: RunMessage.PressedRetry(), ready: () => null }))
		if (result.value === null) {
			return h.view.style(s.screen).children(EmptyState(h, { title: "This run is gone", hint: "It may have been deleted." }))
		}
		const { run, steps, input } = result.value
		const workflow = AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value.title : run.title
		const replayable = (run.status === "failed" || run.status === "refused") && run.can.includes("replay")
		const block = (label: string, text: string | undefined) =>
			text === undefined || text === "" ? null : h.view.style({ gap: 4 }).children(h.text.style(s.label).children(label), h.text.style(s.code).prop("selectable", true).children(text))
		const step = (st: RunStep) =>
			h.view.key(st.id).style(s.step).prop("testID", `run-step-${st.id}`).children(
				h.view.style(s.stepHead).prop("accessible", true).prop("accessibilityLabel", `${st.title}: ${runWords[st.status]}`).children(
					h.text.style({ ...s.title, flex: 1 }).children(st.title),
					StatusBadge(h, { tone: runTone[st.status], label: st.reused === true ? "Reused" : runWords[st.status] }),
				),
				st.reason === undefined ? null : h.text.style(s.reason).children(st.reason),
				st.why === undefined ? null : h.text.style(s.note).children(st.why),
				st.durationMs === undefined ? null : h.text.style(s.meta).children(formatDuration(st.durationMs)),
				block("Given", st.input),
				block("Returned", st.output),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			h.view.style(s.head).children(
				h.text.style(s.heading).prop("role", "heading").children(workflow),
				h.view.style(s.actions).children(RunBadge(h, run), run.version === undefined ? null : h.text.style(s.meta).children(run.version)),
				h.text.style(s.meta).children(runMeta(run, h.props.now)),
				run.reason === undefined ? null : h.text.style(s.reason).prop("accessibilityLiveRegion", "polite").children(run.reason),
				replayable ? h.view.style(s.actions).children(Button(h, { label: "Replay", tone: "accent", busy: model.busy, busyLabel: "Replaying…", onPress: RunMessage.PressedReplay(), testID: "replay" })) : null,
			),
			input.length > 0 && h.view.style(s.head).children(ReplayInput(h, {
				key: `replay-${run.id}`,
				props: { label: `Replay ${run.title} with changes`, fields: input, busy: model.busy },
				onEmit: { RequestedReplay: ({ values }) => RunMessage.ReplayedWith({ values }) },
			})),
			h.text.style(s.section).prop("role", "heading").children("Steps"),
			steps.length === 0 ? h.text.style({ ...s.note, paddingHorizontal: 20 }).children("No steps ran.") : h.view.children(...steps.map(step)),
		)
	},
})
