import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { auditTime } from "../../../../domain/Audit.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { appOf } from "../../domain/Apps.ts"
import { GetWorkspace, ListAudit, ListTriggers } from "../../queries/Workspace.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { WorkflowRoute } from "../../routes.ts"
import { PauseAll, ResumeAll } from "../../writes.ts"
import { Row, styles as shared } from "../parts.ts"

// The workspace on a phone: the browser's Triggers and Audit log pages
// (../../pages/workspace/*.ts) as lists. Triggers carries the switch that pauses every workflow.

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, marginHorizontal: t.space.lg, marginTop: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	paused: { borderColor: t.color.danger },
	entry: { gap: 2, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
} as const))

const TriggerListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	TypedReason: { reason: Schema.String },
	PressedPause: {},
	PressedResume: {},
	Settled: { paused: Schema.Boolean },
	PressedWorkflow: { id: Schema.String },
})

const statusWords = { on: "On", off: "Off", draft: "Draft" } as const

export const TriggerList = Native.component({
	name: "TriggerList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ reason: Schema.String, busy: Schema.Boolean }),
	message: TriggerListMessage,
	reads: { theme: themeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		triggers: { query: ListTriggers, args: () => ({}) },
	},
}).make({
	init: () => ({ reason: "", busy: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		TypedReason: ($, { reason }) => $.evolve({ reason }),
		PressedPause: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(PauseAll.make({ reason: $.model.reason, at: $.props.now }).pipe(Command.map(() => TriggerListMessage.Settled({ paused: true }))))),
		PressedResume: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(ResumeAll.make({ at: $.props.now }).pipe(Command.map(() => TriggerListMessage.Settled({ paused: false }))))),
		Settled: ($, { paused }) => $.evolve({ busy: false, reason: "" }).send(ToastProvider, showToast({ id: `pause:${paused}`, title: paused ? "Every workflow is paused." : "Every workflow is back to its own on or off.", variant: "success" })),
		PressedWorkflow: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const { now } = h.props
		const failedView = (failed: AsyncResult.AsyncResult<unknown, unknown>) => h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, failed, { label: "Loading triggers", fill: true, retry: TriggerListMessage.PressedRetry(), ready: () => null }))
		if (AsyncResult.isFailure(h.queries.triggers)) return failedView(h.queries.triggers)
		if (AsyncResult.isFailure(h.queries.workspace)) return failedView(h.queries.workspace)
		const pause = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.paused : undefined
		const triggers = AsyncResult.getOrElse(h.queries.triggers, () => [])
		const card = pause === undefined ? null : pause !== null
			? h.view.style({ ...s.card, ...s.paused }).prop("testID", "paused").children(
				h.text.style(s.title).prop("role", "heading").children("Every workflow is paused"),
				h.text.style(s.note).children(pause.reason),
				h.text.style(s.meta).children(`${pause.by.name} paused them ${relativeTime(pause.at, now)}. Runs that arrive are refused, to replay later.`),
				Button(h, { label: "Resume every workflow", tone: "primary", onPress: TriggerListMessage.PressedResume(), busy: model.busy }),
			)
			: h.view.style(s.card).children(
				h.text.style(s.title).prop("role", "heading").children("Pause everything"),
				h.text.style(s.meta).children("Stops every workflow at once. Each keeps its own on or off, so resuming puts everything back."),
				TextField(h, { label: "Why (everyone sees this)", value: model.reason, placeholder: "Billing is down", onChange: (reason) => TriggerListMessage.TypedReason({ reason }), testID: "pause-reason" }),
				Button(h, { label: "Pause every workflow", tone: "danger", onPress: TriggerListMessage.PressedPause(), busy: model.busy }),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "triggers").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			card,
			h.text.style(s.section).prop("role", "heading").children("Every trigger"),
			triggers.length === 0 && AsyncResult.isSuccess(h.queries.triggers)
				? EmptyState(h, { title: "No triggers yet", hint: "A workflow’s first step is its trigger." })
				: h.view.children(...triggers.map((t) => h.view.key(t.workflow).children(Row(h, {
					title: t.title,
					meta: [appOf(t.app)?.name, t.summary, t.address?.address, t.lastFired === null ? "Never fired" : `Fired ${relativeTime(t.lastFired, now)}`].filter((x) => x !== undefined && x !== "").join(" · "),
					problem: t.paused ?? undefined,
					end: Badge(h, { label: t.paused !== null ? "Turned off" : statusWords[t.status], tone: t.paused !== null ? "danger" : t.status === "on" ? "success" : "neutral" }),
					onPress: TriggerListMessage.PressedWorkflow({ id: t.workflow }),
					testID: `trigger-${t.workflow}`,
				})))),
		)
	},
})

const AuditListMessage = UiSchema.TaggedEnum({ PressedRetry: {} })

export const AuditList = Native.component({
	name: "AuditList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: AuditListMessage,
	reads: { theme: themeSource },
	queries: { audit: { query: ListAudit, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { PressedRetry: ($) => $.run(ReloadWorkflows.make()) },
	view: (h) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.audit
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading the audit log", fill: true, retry: AuditListMessage.PressedRetry(), ready: () => null }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "audit").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.padded).children(h.text.style(s.note).children("Who changed what in the workspace. It never shows the data runs carry.")),
			result.value.length === 0
				? EmptyState(h, { title: "Nothing recorded yet" })
				: h.view.children(...result.value.slice(0, 100).map((e, i, shown) => h.view.key(e.id).style(s.entry).prop("accessible", true).children(
					h.text.style(s.title).children([e.action, e.target?.label].filter((x) => x !== undefined).join(" · ")),
					h.text.style(s.meta).children([e.actor.name, auditTime(e.at), e.place].filter((x) => x !== undefined).join(" · ")),
					e.detail !== undefined && h.text.style(s.meta).prop("numberOfLines", 2).children(e.detail),
					i < shown.length - 1 && RowSeparator(h),
				))),
		)
	},
})
