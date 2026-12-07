import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import * as Agent from "../../../../agent/Agent.ts"
import { buttonStyle } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { ScheduleDraft, ScheduledTask, ScheduledTaskCard, ScheduleForm } from "../../../../ScheduledTasks.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { WorkRoute } from "../../routes.ts"
import { Work, WorkLive } from "../../services/Work.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { DeleteSchedule, PauseSchedule, RunSchedule } from "../../writes.ts"

// `/scheduled`: work that runs on its own. Each scheduled task says what it does and when in plain
// words, when it last ran and runs next; pause it, run it now, or delete it. New makes one.

export const ScheduledPageMessage = UiSchema.TaggedEnum({
	ClickedNew: {},
	SubmittedScheduleForm: { draft: ScheduleDraft },
	CancelledScheduleForm: {},
	SucceededCreateSchedule: {},
	FailedCreateSchedule: { reason: Schema.String },
	ToggledPause: { id: Schema.String, paused: Schema.Boolean },
	ClickedRunNow: { id: Schema.String },
	SucceededRunSchedule: { id: Schema.String, task: Schema.String },
	FailedRunSchedule: { id: Schema.String, reason: Schema.String },
	ClickedDelete: { id: Schema.String },
})
type ScheduledPageMessage = typeof ScheduledPageMessage.Type

export class CreateSchedule extends Command.Service<CreateSchedule>()("work/CreateSchedule", {
	args: { draft: ScheduleDraft },
	success: ScheduledPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ draft }) =>
		work.schedule(draft).pipe(Effect.match({
			onSuccess: () => ScheduledPageMessage.SucceededCreateSchedule(),
			onFailure: ({ reason }) => ScheduledPageMessage.FailedCreateSchedule({ reason }),
		}))))
}

const ScheduledPageProps = Schema.Struct({
	scheduled: Schema.Array(ScheduledTask),
	now: Schema.String,
	sidebarId: Schema.String,
})
const ScheduledPageModel = Schema.Struct({
	creating: Schema.Boolean,
	saving: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	/** a Run now on its way */
	starting: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.String),
})
type ScheduledPageModel = typeof ScheduledPageModel.Type

const ScheduledAgent = Agent.contract({
	component: "ScheduledPage",
	message: ScheduledPageMessage,
	id: () => "work-scheduled",
	label: () => "Scheduled tasks",
	snapshot: {
		schema: Schema.Struct({ creating: Schema.Boolean }),
		from: (model: ScheduledPageModel) => ({ creating: model.creating }),
	},
	actions: {
		ClickedNew: { description: "Open the form for a new scheduled task" },
		ToggledPause: { description: "Pause or resume a scheduled task, by id" },
		ClickedRunNow: { description: "Run a scheduled task now, by id" },
		ClickedDelete: { description: "Delete a scheduled task, by id", consequential: true },
	},
})

const styles = stylex.create({
	root: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.md, flexShrink: 0, minHeight: 52, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { flexGrow: 1, margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	list: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 22rem), 1fr))", gap: space.lg, boxSizing: "border-box", maxWidth: 1080,
		margin: 0, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg }, listStyle: "none" },
	intro: { margin: 0, maxWidth: 1080, marginInline: "auto", boxSizing: "border-box", paddingTop: space.xl, paddingInline: { default: space.xxl, "@container (max-width: 639px)": space.lg },
		color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	notice: { margin: 0, paddingBlock: space.sm, paddingInline: space.xl, color: color.danger, fontSize: font.sm },
})

export const ScheduledPageNoDeps = Html.component({
	name: "ScheduledPage",
	props: ScheduledPageProps,
	model: ScheduledPageModel,
	message: ScheduledPageMessage,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, creating: false, saving: false, error: null, starting: null, notice: null }),
}).make({
	init: () => ({ creating: false, saving: false, error: null, starting: null, notice: null }),
	subscriptions: ($) => [ScheduledAgent($)],
	update: {
		ClickedNew: ($) => $.evolve({ creating: true, error: null }),
		SubmittedScheduleForm: ($, { draft }) => ($.model.saving ? $.model : $.evolve({ saving: true, error: null }).run(CreateSchedule.make({ draft }))),
		CancelledScheduleForm: ($) => $.evolve({ creating: false, error: null }),
		SucceededCreateSchedule: ($) => $.evolve({ creating: false, saving: false }),
		FailedCreateSchedule: ($, { reason }) => $.evolve({ saving: false, error: reason }),
		ToggledPause: ($, { id, paused }) => $.run(PauseSchedule.make({ id, paused })),
		ClickedRunNow: ($, { id }) => ($.model.starting !== null ? $.model : $.evolve({ starting: id, notice: null }).run(RunSchedule.make({ id }).pipe(Command.match({
			onSuccess: (task) => ScheduledPageMessage.SucceededRunSchedule({ id, task: task.id }),
			onFailure: ({ reason }) => ScheduledPageMessage.FailedRunSchedule({ id, reason }),
		})))),
		SucceededRunSchedule: ($, { task }) => $.evolve({ starting: null }).run(Router.push(WorkRoute, WorkRoute.Task({ params: { task } })).pipe(Command.asNoop)),
		FailedRunSchedule: ($, { reason }) => $.evolve({ starting: null, notice: reason }),
		ClickedDelete: ($, { id }) => $.run(DeleteSchedule.make({ id })),
	},
	view: (h, model) => {
		const { scheduled, now } = h.props
		return h.div.attrs(sx(styles.root)).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show tasks" }),
				h.h1.attrs(sx(styles.title)).children("Scheduled"),
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).on("click", ScheduledPageMessage.ClickedNew()).children(FrameIcon(h, "plus", 14), "New"),
			),
			model.notice !== null && h.p.attrs({ role: "alert", ...sx(styles.notice) }).children(model.notice),
			h.div.attrs(sx(styles.scroll)).children(
				scheduled.length === 0
					? EmptyState(h, { headingLevel: 2, title: "Nothing scheduled", hint: "Make a task recurring from its page, or start one here." })
					: [
						h.p.key("intro").attrs(sx(styles.intro)).children("Work runs these on their own and tells you what it did."),
						h.ul.key("list").attrs({ "aria-label": "Scheduled tasks", ...sx(styles.list) }).children(scheduled.map((task) => h.li.key(task.id).children(ScheduledTaskCard(h, {
							task, now, timeZone, locale: localeOf(h, undefined) ?? "en-US", running: model.starting === task.id,
							onPause: (paused) => ScheduledPageMessage.ToggledPause({ id: task.id, paused }),
							onRunNow: ScheduledPageMessage.ClickedRunNow({ id: task.id }),
							onDelete: ScheduledPageMessage.ClickedDelete({ id: task.id }),
						})))),
					],
			),
			Dialog(h, {
				key: "new-schedule",
				open: model.creating,
				title: "New scheduled task",
				description: "Say what to do in plain words, and when.",
				onOpenChange: () => ScheduledPageMessage.CancelledScheduleForm(),
				children: model.creating ? [
					DialogBody(h, [ScheduleForm(h, {
						key: "new",
						props: { saving: model.saving, error: model.error, timeZone, today: now.slice(0, 10) },
						onEmit: { RequestedSubmit: ({ draft }) => ScheduledPageMessage.SubmittedScheduleForm({ draft }), RequestedCancel: () => ScheduledPageMessage.CancelledScheduleForm() },
					})]),
				] : [],
			}),
		)
	},
})

export const ScheduledPage = ScheduledPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(CreateSchedule.layer, RunSchedule.layer, PauseSchedule.layer, DeleteSchedule.layer).pipe(Layer.provide(WorkLive)),
))
