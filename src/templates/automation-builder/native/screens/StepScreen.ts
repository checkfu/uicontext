import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { StepPanel } from "../../../../native/StepPanel.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { type Connection } from "../../domain/Apps.ts"
import { editStep, findStep, numbering, Step, StepTest } from "../../domain/Workflow.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { stepRoute, WorkflowRoute } from "../../routes.ts"
import { markStale, pickStep, setupOf, stripNumber, withTest } from "../../stepSetup.ts"
import { ConnectApp, SaveSteps, TestStep } from "../../writes.ts"
import { styles as shared } from "../parts.ts"

// One step's setup on a phone: the browser editor's setup (../../stepSetup.ts) in the kit's Native
// Step Panel. Each change saves the draft at once, as in the browser; Test saves, then runs the step
// with its sample data; Continue opens the next step, and after the last goes back to the workflow
// to publish it.

const StepScreenMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedAppEvent: { app: Schema.String, event: Schema.String },
	PickedAccount: { account: Schema.String },
	AskedConnect: { account: Schema.NullOr(Schema.String) },
	Connected: { account: Schema.String },
	UpdatedField: { field: Schema.String, value: Schema.String },
	PickedSample: { sample: Schema.String },
	Renamed: { title: Schema.String },
	PressedTest: {},
	Tested: { result: StepTest },
	Continued: {},
	Saved: {},
})

const styles = themed((t) => ({
	body: { padding: t.space.lg },
} as const))

/** Every step in the order the editor lists them, paths' steps after their owner. */
const order = (steps: ReadonlyArray<Step>): ReadonlyArray<string> => steps.flatMap((s) => [s.id, ...s.paths.flatMap((p) => order(p.steps))])

export const StepScreen = Native.component({
	name: "StepScreen",
	props: Schema.Struct({ id: Schema.String, step: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		/** the steps as edited here, until the saved workflow catches up */
		draft: Schema.NullOr(Schema.Array(Step)),
		testing: Schema.Boolean,
		connecting: Schema.Boolean,
	}),
	message: StepScreenMessage,
	reads: { theme: themeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		connections: { query: ListConnections, args: () => ({}) },
	},
}).make({
	init: () => ({ draft: null, testing: false, connecting: false }),
	update: ($, message) => {
		const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
		const steps = $.model.draft ?? workflow?.steps ?? []
		const connections = AsyncResult.getOrElse($.queries.connections, () => [] as ReadonlyArray<Connection>)
		const { id, step } = $.props
		/** Change the steps here, and save them. */
		const edit = (next: ReadonlyArray<Step>, extra: { readonly connecting?: boolean } = {}) => $.evolve({ ...extra, draft: next }).run(SaveSteps.make({ id, steps: next }).pipe(Command.map(() => StepScreenMessage.Saved())))
		return StepScreenMessage.match(message, {
			PressedRetry: () => $.run(ReloadWorkflows.make()),
			PickedAppEvent: ({ app, event }) => {
				const picked = pickStep(steps, { id: step, app, event }, connections, (n) => `${step}-path-${n}`)
				return picked === null ? $.model : edit(picked)
			},
			PickedAccount: ({ account }) => edit(editStep(steps, step, (s) => markStale({ ...s, account }))),
			AskedConnect: ({ account }) => {
				const found = findStep(steps, step)
				return found === undefined || $.model.connecting ? $.model
					: $.evolve({ connecting: true }).run(ConnectApp.make({ app: found.app, account }).pipe(Command.map((made) => StepScreenMessage.Connected({ account: made.id }))))
			},
			Connected: ({ account }) => edit(editStep(steps, step, (s) => ({ ...s, account })), { connecting: false }),
			UpdatedField: ({ field, value }) => edit(editStep(steps, step, (s) => markStale({ ...s, fields: { ...s.fields, [field]: value } }))),
			PickedSample: ({ sample }) => edit(editStep(steps, step, (s) => ({ ...s, sample }))),
			Renamed: ({ title }) => (stripNumber(title).trim() === "" ? $.model : edit(editStep(steps, step, (s) => ({ ...s, title: stripNumber(title).trim() })))),
			PressedTest: () =>
				$.model.testing ? $.model
					: $.evolve({ testing: true }).run(TestStep.make({ id, step, steps, at: $.props.now }).pipe(Command.map((result) => StepScreenMessage.Tested({ result })))),
			Tested: ({ result }) => $.evolve({ testing: false, draft: withTest(steps, step, result) }),
			Continued: () => {
				const all = order(steps)
				const next = all[all.indexOf(step) + 1]
				// the next step takes this one's place, so Back still returns to the workflow, where it's published
				return next === undefined
					? $.send(ToastProvider, showToast({ id: `steps-done:${id}`, title: "That was the last step", description: "Go back to publish the workflow.", variant: "success" }))
					: $.run(Router.replace(WorkflowRoute, stepRoute(id, next)).pipe(Command.asNoop))
			},
			Saved: () => $.model,
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.workflow
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the step", fill: true, retry: StepScreenMessage.PressedRetry(), ready: () => null }))
		}
		const workflow = result.value
		const steps = model.draft ?? workflow.steps
		const step = findStep(steps, h.props.step)
		const connections = AsyncResult.getOrElse(h.queries.connections, () => [] as ReadonlyArray<Connection>)
		if (step === undefined) return h.view.style(s.screen).children(h.text.style({ ...s.note, padding: 20 }).children("This step is gone. It may have been removed."))
		const props = setupOf(step, steps, numbering(steps), connections, { testing: model.testing ? [step.id] : [], connecting: model.connecting ? step.id : null, recent: [] }, workflow.id)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", `step-screen-${step.id}`).children(
			h.view.style(s.body).children(StepPanel(h, {
				key: step.id,
				props,
				onEmit: only({
					RequestedAppEvent: ({ app, event }) => StepScreenMessage.PickedAppEvent({ app, event }),
					RequestedAccount: ({ account }) => StepScreenMessage.PickedAccount({ account }),
					RequestedConnect: ({ account }) => StepScreenMessage.AskedConnect({ account: account ?? null }),
					RequestedField: ({ field, value }) => StepScreenMessage.UpdatedField({ field, value }),
					RequestedSample: ({ sample }) => StepScreenMessage.PickedSample({ sample }),
					RequestedRename: ({ title }) => StepScreenMessage.Renamed({ title }),
					RequestedTest: () => StepScreenMessage.PressedTest(),
					RequestedContinue: () => StepScreenMessage.Continued(),
				}),
			})),
		)
	},
})
