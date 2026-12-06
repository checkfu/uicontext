import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Button } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { addDays, isIsoDate } from "../../../../dates/DateMath.ts"
import { Input } from "../../../../FormControls.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { count, due, localDate } from "../../components/format.ts"
import { CrmTag, me, type Task, teammateName } from "../../domain/Crm.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { ListTasks } from "../../queries/ListTasks.ts"
import { CrmRoute, dealHref, personHref, SIDEBAR } from "../../routes.ts"
import { Crm, CrmLive } from "../../services/Crm.ts"
import { DatePicker } from "../../../../DatePicker.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/tasks`: what to do today. Overdue first, then today, then the week ahead; each task links to
// its deal and person. Ticking one off shows at once and stays in place until you leave, so a slip
// of the finger is one more tick away.

export const TasksPageMessage = UiSchema.TaggedEnum({
	ToggledTask: { id: Schema.String, done: Schema.Boolean },
	CompletedToggleTask: { id: Schema.String },
	PickedScope: { scope: Schema.String },
	DraftedTask: { title: Schema.String },
	DraftedDue: { due: Schema.String },
	SubmittedTask: {},
	SucceededAddTask: {},
	FailedAddTask: { reason: Schema.String },
	ClickedRetry: {},
})

export class SetTaskDone extends Command.Service<SetTaskDone>()("crm/SetTaskDone", {
	args: { id: Schema.String, done: Schema.Boolean },
	success: TasksPageMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id, done }) => Effect.as(Effect.ignore(crm.setTaskDone(id, done)), TasksPageMessage.CompletedToggleTask({ id }))))
}

export class AddTask extends Command.Service<AddTask>()("crm/AddTask", {
	args: { title: Schema.String, due: Schema.String },
	success: TasksPageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ title, due }) =>
		crm.createTask({ title, due, deal: null, person: null }).pipe(Effect.match({ onSuccess: () => TasksPageMessage.SucceededAddTask(), onFailure: ({ reason }) => TasksPageMessage.FailedAddTask({ reason }) }))))
}

const Scope = Schema.Literals(["mine", "everyone"])

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, width: "100%", maxWidth: 860, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg } },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.01em" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm },
	add: { display: "flex", gap: space.sm, flexWrap: { default: "nowrap", [narrow]: "wrap" } },
	grow: { flexGrow: 1, minWidth: 0, flexBasis: "14rem" },
	date: { width: "10.5rem", flexShrink: 0 },
	group: { display: "grid", gap: space.sm },
	groupHead: { margin: 0, display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, fontWeight: 600 },
	groupCount: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	late: { color: color.danger },
	list: { listStyle: "none", margin: 0, padding: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	row: { display: "flex", alignItems: "center", gap: space.md, minHeight: `calc(${density.row} + 12px)`, paddingInline: space.md, paddingBlock: space.sm,
		borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
		transitionProperty: "opacity", transitionDuration: motion.base, transitionTimingFunction: motion.ease },
	rowDone: { opacity: 0.6 },
	text: { display: "grid", gap: 2, flexGrow: 1, minWidth: 0 },
	taskTitle: { fontSize: font.sm, overflowWrap: "anywhere" },
	struck: { textDecorationLine: "line-through", color: color.muted },
	links: { display: "flex", flexWrap: "wrap", columnGap: space.md, rowGap: 2, fontSize: font.xs, color: color.muted },
	link: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", overflowWrap: "anywhere" },
	when: { flexShrink: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	whenLate: { color: color.danger, fontWeight: 500 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const TasksPageModel = Schema.Struct({
	scope: Scope,
	/** ticks sent and not answered yet, and ticks made on this visit: they stay where they were */
	ticked: Schema.Record(Schema.String, Schema.Boolean),
	title: Schema.String,
	due: Schema.String,
	error: Schema.NullOr(Schema.String),
})
type TasksPageModel = typeof TasksPageModel.Type

const TasksAgent = Agent.contract({
	component: "TasksPage",
	message: TasksPageMessage,
	id: () => "crm-tasks",
	label: () => "Tasks",
	snapshot: { schema: Schema.Struct({ scope: Schema.String }), from: (model: TasksPageModel) => ({ scope: model.scope }) },
	actions: {
		ToggledTask: { description: "Mark a task done or not done, by its id" },
		PickedScope: { description: "Show my tasks (mine) or everyone's (everyone)" },
	},
})

export const TasksPageNoDeps = Html.component({
	name: "TasksPage",
	props: Schema.Struct({ now: Schema.String }),
	model: TasksPageModel,
	message: TasksPageMessage,
	reads: { locale: localeSource },
	queries: {
		tasks: { query: ListTasks, args: () => ({}) },
		deals: { query: ListDeals, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
	},
	restore: (model) => ({ ...model, ticked: {} }),
}).make({
	init: () => ({ scope: "mine", ticked: {}, title: "", due: "", error: null }),
	subscriptions: ($) => [TasksAgent($)],
	update: {
		ToggledTask: ($, { id, done }) => $.evolve({ ticked: (t) => ({ ...t, [id]: done }) }).run(SetTaskDone.make({ id, done }).pipe(Command.afterRefetch("3 seconds"))),
		CompletedToggleTask: ($) => $.model,
		PickedScope: ($, { scope }) => $.evolve({ scope: Schema.is(Scope)(scope) ? scope : "mine" }),
		DraftedTask: ($, { title }) => $.evolve({ title, error: null }),
		DraftedDue: ($, { due }) => $.evolve({ due }),
		SubmittedTask: ($) => {
			if ($.model.title.trim() === "") return $.evolve({ error: "Say what the task is." })
			const dueDate = isIsoDate($.model.due) ? $.model.due : localDate($.props.now)
			return $.evolve({ title: "", due: "" }).run(AddTask.make({ title: $.model.title, due: dueDate }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededAddTask: ($) => $.model,
		FailedAddTask: ($, { reason }) => $.evolve({ error: reason }),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const week = addDays(today, 7)
		const result = h.queries.tasks
		const deals = new Map(AsyncResult.getOrElse(h.queries.deals, () => []).map((d) => [d.id, d]))
		const people = new Map(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => [p.id, p]))
		const all = AsyncResult.getOrElse(result, () => []).filter((t) => model.scope === "everyone" || t.owner === me.id)
		const doneOf = (t: Task) => model.ticked[t.id] ?? t.done
		// a task ticked on this visit stays in its group, struck through
		const live = all.filter((t) => !t.done || model.ticked[t.id] !== undefined)
		const groups = [
			{ id: "overdue", label: "Overdue", late: true, tasks: live.filter((t) => t.due < today) },
			{ id: "today", label: "Today", late: false, tasks: live.filter((t) => t.due === today) },
			{ id: "week", label: "Next 7 days", late: false, tasks: live.filter((t) => t.due > today && t.due <= week) },
			{ id: "later", label: "Later", late: false, tasks: live.filter((t) => t.due > week) },
		].map((g) => ({ ...g, tasks: [...g.tasks].sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title)) })).filter((g) => g.tasks.length > 0)
		const dueToday = live.filter((t) => t.due <= today && !doneOf(t)).length
		const row = (t: Task) => {
			const done = doneOf(t)
			const deal = t.deal === null ? undefined : deals.get(t.deal)
			const person = t.person === null ? undefined : people.get(t.person)
			return h.li.key(t.id).attrs(sx(styles.row, done && styles.rowDone)).children(
				Checkbox(h, { key: t.id, checked: done, ariaLabel: done ? `Mark “${t.title}” not done` : `Mark “${t.title}” done`, onToggle: (checked) => TasksPageMessage.ToggledTask({ id: t.id, done: checked }) }),
				h.div.attrs(sx(styles.text)).children(
					h.span.attrs(sx(styles.taskTitle, done && styles.struck)).children(t.title),
					(deal !== undefined || person !== undefined) && h.span.attrs(sx(styles.links)).children(
						deal !== undefined && h.a.attrs({ href: dealHref(deal.id), ...sx(styles.link) }).children(deal.name),
						person !== undefined && h.a.attrs({ href: personHref(person.id), ...sx(styles.link) }).children(person.name),
					),
				),
				model.scope === "everyone" && Avatar(h, { id: t.owner, name: teammateName(t.owner), size: "sm" }),
				h.span.attrs(sx(styles.when, !done && t.due < today && styles.whenLate)).children(due(t.due, today)),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "Tasks" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.children(
						h.h1.attrs(sx(styles.title)).children("Tasks"),
						AsyncResult.isSuccess(result) && h.p.attrs({ "aria-live": "polite", ...sx(styles.sub) }).children(dueToday === 0 ? "Nothing due today." : `${count(dueToday, "task")} due today or overdue.`),
					),
					SegmentedControl(h, { label: "Whose tasks", size: "sm", value: model.scope, options: [{ value: "mine", label: "Mine" }, { value: "everyone", label: "Everyone" }],
						onChange: (scope) => TasksPageMessage.PickedScope({ scope }) }),
				),
				h.form.attrs({ novalidate: "", "aria-label": "Add a task", ...sx(styles.add) }).on("submit", TasksPageMessage.SubmittedTask(), { preventDefault: true }).children(
					h.div.attrs(sx(styles.grow)).children(Input(h).attrs({ "aria-label": "New task", placeholder: "Add a task…", autocomplete: "off" }).value(model.title)
						.on("input", ({ value }) => TasksPageMessage.DraftedTask({ title: value }))),
					h.div.attrs(sx(styles.date)).children(DatePicker(h, { key: "due", props: { label: "Due", hideLabel: true, value: isIsoDate(model.due) ? model.due : null, today, locale: localeOf(h, undefined) ?? "en-US", id: "task-due" },
						onEmit: { RequestedChange: ({ value }) => TasksPageMessage.DraftedDue({ due: value ?? "" }) } })),
					Button(h, { type: "submit" }).children("Add"),
				),
				model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
				QueryView(h, result, {
					label: "Loading tasks",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading tasks", shape: "rows", count: 6 }),
					isEmpty: () => groups.length === 0,
					empty: () => EmptyState(h, { title: "You’re all caught up", hint: "Tasks you add here, or on a deal, show up on their due date.", icon: "✓" }),
					copy: { Unreachable: "Couldn’t load tasks." },
					retry: TasksPageMessage.ClickedRetry(),
					ready: () => groups.map((g) => h.section.key(g.id).attrs({ "aria-labelledby": `tasks-${g.id}`, ...sx(styles.group) }).children(
						h.h2.attrs({ id: `tasks-${g.id}`, ...sx(styles.groupHead, g.late && styles.late) }).children(g.label, h.span.attrs(sx(styles.groupCount)).children(String(g.tasks.length))),
						h.ul.attrs(sx(styles.list)).children(g.tasks.map(row)),
					)),
				}),
			)),
		)
	},
})

export const TasksPage = TasksPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListTasks.layer, ListDeals.layer, ListPeople.layer, SetTaskDone.layer, AddTask.layer).pipe(Layer.provide(CrmLive)),
))
