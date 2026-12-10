import { Link } from "@effect/ui-native/kit/Link"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { RunStep } from "../../../../domain/Run.ts"
import { formatDuration } from "../../../../domain/Time.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { BarButtons } from "../../../../native/BarActions.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { GetRun } from "../../queries/GetRun.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { runRoute, WorkflowRoute } from "../../routes.ts"
import { ReplayRun } from "../commands.ts"
import { AnswerFix, ReplayWithChanges, SetRunPolicy } from "../../writes.ts"
import { GetAssistant } from "../../queries/GetAssistant.ts"
import { appOf } from "../../domain/Apps.ts"
import { assistant, findStep, fixFor } from "../../domain/Workflow.ts"
import { fixChange, fixProps } from "../../fixCard.ts"
import { Suggest } from "../../../../native/Suggest.ts"
import type { SuggestEvents } from "../../../../Suggest.core.ts"
import { ReplayInput } from "../../../../native/ReplayInput.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { RunBadge, runMeta, runTone, runWords, styles as shared } from "../parts.ts"

// One run on a phone: how it went, then each step in order with what it was given and returned,
// and why a step failed. A failed run replays from the step that failed, and shows the assistant's
// fix when it watches the workflow; any run replays with its trigger's data changed.

const RunMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedReplay: {},
	ReplayedWith: { values: Schema.Record(Schema.String, Schema.String) },
	Replayed: { run: Schema.String },
	FailedReplay: {},
	PressedWatch: {},
	AnsweredFix: { fix: Schema.String, answer: Schema.Literals(["accept", "dismiss"]) },
	SettledFix: { run: Schema.NullOr(Schema.String) },
	FailedFix: {},
})

const styles = themed((t) => ({
	head: { padding: t.space.xl, gap: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	reason: { ...t.type.body, color: t.color.danger },
	step: { padding: t.space.xl, gap: t.space.sm, backgroundColor: t.color.panel },
	stepHead: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	code: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	fix: { paddingHorizontal: t.space.xl, paddingTop: t.space.lg, gap: t.space.sm },
	change: { ...t.type.meta, color: t.color.muted },
	after: { color: t.color.fg, fontWeight: t.weight.semibold },
	offer: { ...t.type.meta, color: t.color.muted },
	link: { minHeight: t.density.listRow, justifyContent: "center", gap: t.space.xxs },
	linkText: { ...t.type.body, color: t.color.accent, fontWeight: t.weight.medium },
	pressed: { opacity: t.state.pressed },
} as const))

export const RunScreen = Native.component({
	name: "RunScreen",
	props: Schema.Struct({ id: Schema.String, run: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ busy: Schema.Boolean }),
	message: RunMessage,
	reads: { theme: themeSource },
	queries: {
		record: { query: GetRun, args: ({ props }) => ({ id: props.id, run: props.run }) },
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		assistant: { query: GetAssistant, args: ({ props }) => ({ id: props.id }) },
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
		PressedWatch: ($) => {
			const policy = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.policy : null
			return policy === null || policy.watch === true ? $.model : $.run(SetRunPolicy.make({ id: $.props.id, policy: { ...policy, watch: true } }).pipe(
				Command.match({ onSuccess: () => RunMessage.SettledFix({ run: null }), onFailure: () => RunMessage.FailedFix() }),
			))
		},
		AnsweredFix: ($, { fix, answer }) =>
			$.model.busy ? $.model : $.evolve({ busy: true }).run(AnswerFix.make({ id: $.props.id, fix, answer, run: $.props.run, at: $.props.now }).pipe(Command.match({
				onSuccess: (answered) => RunMessage.SettledFix({ run: answered.run }),
				onFailure: () => RunMessage.FailedFix(),
			}))),
		SettledFix: ($, { run }) => run === null ? $.evolve({ busy: false }) : $.evolve({ busy: false }).run(Router.replace(WorkflowRoute, runRoute($.props.id, run)).pipe(Command.asNoop)),
		FailedFix: ($) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `fix-failed:${$.props.run}`, title: "Couldn't answer the fix", variant: "danger" })),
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
		const found = AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value : null
		const fix = fixFor(AsyncResult.isSuccess(h.queries.assistant) ? h.queries.assistant.value.fixes : [], run)
		const change = fix === undefined ? null : fixChange(fix)
		// the assistant's fix for a failed run, or an offer to have it look at failures
		const fixView = run.status !== "failed" || run.test === true || found === null ? null
			: fix === undefined || fix.status === "dismissed"
				? (found.policy.watch === true ? null : h.view.style(s.fix).children(
					h.text.style(s.offer).children(`${assistant.name} can explain failed runs and propose fixes.`),
					h.view.style(s.actions).children(Button(h, { label: "Turn on", size: "sm", onPress: RunMessage.PressedWatch(), testID: "watch" })),
				))
				: h.view.style(s.fix).children(Suggest(h, {
					key: `fix-${fix.id}`,
					props: fixProps(fix, fix.remedy._tag === "Reconnect" ? appOf(findStep(found.steps, fix.remedy.step)?.app ?? "")?.name : undefined),
					onEmit: only<typeof SuggestEvents.Type, typeof RunMessage.Type>({
						RequestedAccept: () => RunMessage.AnsweredFix({ fix: fix.id, answer: "accept" }),
						RequestedDismiss: () => RunMessage.AnsweredFix({ fix: fix.id, answer: "dismiss" }),
					}),
					...(change === null ? {} : { slots: { detail: h.text.style(s.change).children(`${change.field}: ${change.before} → `, h.text.style(s.after).children(change.after)) } }),
				}))
		// a run another workflow started, or the run that started this one: a link to it
		const runLink = (label: string, to: { readonly label: string; readonly href: string }, testID: string) =>
			Link(h, { href: to.href, props: { ...pressFeedback(s.pressed) } }).style(s.link).prop("role", "link").prop("accessibilityLabel", `${label}: ${to.label}`).prop("testID", testID).children(
				h.text.style(s.label).children(label),
				h.text.style(s.linkText).children(to.label),
			)
		const block = (label: string, text: string | undefined) =>
			text === undefined || text === "" ? null : h.view.style({ gap: theme.space.xs }).children(h.text.style(s.label).children(label), h.text.style(s.code).prop("selectable", true).children(text))
		const step = (st: RunStep, last: boolean) =>
			h.view.key(st.id).style(s.step).prop("testID", `run-step-${st.id}`).children(
				h.view.style(s.stepHead).prop("accessible", true).prop("accessibilityLabel", `${st.title}: ${runWords[st.status]}`).children(
					h.text.style({ ...s.title, flex: 1 }).children(st.title),
					StatusBadge(h, { tone: runTone[st.status], label: st.reused === true ? "Reused" : runWords[st.status] }),
				),
				st.reason === undefined ? null : h.text.style(s.reason).children(st.reason),
				st.why === undefined ? null : h.text.style(s.note).children(st.why),
				st.durationMs === undefined ? null : h.text.style(s.meta).children(formatDuration(st.durationMs)),
				st.started === undefined ? null : runLink("Started", st.started, `run-started-${st.id}`),
				st.ranUnder === undefined ? null : h.text.style(s.meta).prop("testID", `run-yes-${st.id}`).children(`Ran under ${st.ranUnder}`),
				block("Given", st.input),
				block("Returned", st.output),
				!last && RowSeparator(h),
			)
		// Replay in the bar, for a run that failed or was refused
		return BarButtons(h, {
			key: "bar",
			props: { actions: replayable ? [{ id: "replay", label: model.busy ? "Replaying…" : "Replay", tone: "primary", disabled: model.busy }] : [] },
			onEmit: { Pressed: () => RunMessage.PressedReplay() },
			view: () => h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.heading).prop("role", "heading").children(workflow),
					h.view.style(s.actions).children(RunBadge(h, run), run.version === undefined ? null : h.text.style(s.meta).children(run.version)),
					h.text.style(s.meta).children(runMeta(run, h.props.now)),
					run.startedBy === undefined ? null : runLink("Started by", run.startedBy, "run-started-by"),
					run.reason === undefined ? null : h.text.style(s.reason).prop("accessibilityLiveRegion", "polite").children(run.reason),
				),
				fixView,
				input.length > 0 && h.view.style(s.head).children(ReplayInput(h, {
					key: `replay-${run.id}`,
					props: { label: `Replay ${run.title} with changes`, fields: input, busy: model.busy },
					onEmit: { RequestedReplay: ({ values }) => RunMessage.ReplayedWith({ values }) },
				})),
				h.text.style(s.section).prop("role", "heading").children("Steps"),
				steps.length === 0 ? h.text.style({ ...s.note, paddingHorizontal: 20 }).children("No steps ran.") : h.view.children(...steps.map((st, i) => step(st, i === steps.length - 1))),
			),
		})
	},
})
