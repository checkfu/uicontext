import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays } from "../../../../dates/DateMath.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { Checkbox } from "../../../../native/Checkbox.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { due, localDate } from "../../components/format.ts"
import { me, type Task, teammateName } from "../../domain/Crm.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ListTasks } from "../../queries/ListTasks.ts"
import { CrmRoute, dealHref, personHref } from "../../routes.ts"
import { CreateTask } from "../commands.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { SetTaskDone } from "../../writes.ts"

// What to do, on a phone: overdue first, then today, the week ahead and later. A tick shows at once
// and the task stays where it was, struck through, until you leave, so a slip of the thumb is one
// more tick away. A task's deal and person open over the list. Add one at the top, due today,
// tomorrow or next week.

const Scope = Schema.Literals(["mine", "everyone"])
const When = Schema.Literals(["today", "tomorrow", "week"])

const TasksMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedScope: { scope: Schema.String },
	ToggledTask: { id: Schema.String, done: Schema.Boolean },
	SettledToggle: {},
	FailedToggle: { id: Schema.String },
	TypedTitle: { title: Schema.String },
	PickedWhen: { when: Schema.String },
	PressedAdd: {},
	SucceededAdd: {},
	FailedAdd: { reason: Schema.String },
	PressedLink: { href: Schema.String },
})

const TasksModel = Schema.Struct({
	scope: Scope,
	/** ticks made on this visit: those tasks stay in place */
	ticked: Schema.Record(Schema.String, Schema.Boolean),
	title: Schema.String,
	when: When,
	error: Schema.NullOr(Schema.String),
	adding: Schema.Boolean,
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.lg, gap: t.space.xl, paddingBottom: t.space.xxl },
	add: { gap: t.space.sm },
	addRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	grow: { flex: 1 },
	group: { gap: t.space.sm },
	groupHead: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	groupLabel: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	late: { color: t.color.danger },
	groupCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + 12, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	done: { opacity: 0.6 },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, color: t.color.fg },
	struck: { textDecorationLine: "line-through", color: t.color.muted },
	links: { flexDirection: "row", flexWrap: "wrap", gap: t.space.md },
	link: { ...t.type.meta, color: t.color.muted, paddingVertical: t.space.xxs },
	linkPressed: { opacity: 0.6 },
	when: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	whenLate: { color: t.color.danger, fontWeight: t.weight.medium },
} as const))

export const TasksScreen = Native.component({
	name: "TasksScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: TasksModel,
	message: TasksMessage,
	reads: { theme: themeSource },
	queries: {
		tasks: { query: ListTasks, args: () => ({}) },
		deals: { query: ListDeals, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
	},
}).make({
	init: () => ({ scope: "mine", ticked: {}, title: "", when: "today", error: null, adding: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		PickedScope: ($, { scope }) => $.evolve({ scope: Schema.is(Scope)(scope) ? scope : "mine" }),
		ToggledTask: ($, { id, done }) =>
			$.evolve({ ticked: (t) => ({ ...t, [id]: done }) }).run(SetTaskDone.make({ id, done }).pipe(Command.match({
				onSuccess: () => TasksMessage.SettledToggle(),
				onFailure: () => TasksMessage.FailedToggle({ id }),
			}))),
		SettledToggle: ($) => $.model,
		// the task is gone: let the list show what the service has
		FailedToggle: ($, { id }) => $.evolve({ ticked: (t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== id)) }),
		TypedTitle: ($, { title }) => $.evolve({ title, error: null }),
		PickedWhen: ($, { when }) => $.evolve({ when: Schema.is(When)(when) ? when : "today" }),
		PressedAdd: ($) => {
			const title = $.model.title.trim()
			if (title === "") return $.evolve({ error: "Say what the task is." })
			const today = localDate($.props.now)
			const dueDay = $.model.when === "today" ? today : addDays(today, $.model.when === "tomorrow" ? 1 : 7)
			return $.evolve({ adding: true }).run(CreateTask.make({ task: { title, due: dueDay, deal: null, person: null } }).pipe(Command.match({
				onSuccess: () => TasksMessage.SucceededAdd(),
				onFailure: ({ reason }) => TasksMessage.FailedAdd({ reason }),
			})))
		},
		SucceededAdd: ($) => $.evolve({ title: "", adding: false, error: null }),
		FailedAdd: ($, { reason }) => $.evolve({ adding: false, error: reason }),
		PressedLink: ($, { href }) =>
			Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(CrmRoute, route).pipe(Command.asNoop)) }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const today = localDate(h.props.now)
		const week = addDays(today, 7)
		const result = h.queries.tasks
		const deals = new Map(AsyncResult.getOrElse(h.queries.deals, () => []).map((d) => [d.id, d]))
		const people = new Map(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => [p.id, p]))
		const all = AsyncResult.getOrElse(result, () => []).filter((t) => model.scope === "everyone" || t.owner === me.id)
		const doneOf = (t: Task) => model.ticked[t.id] ?? t.done
		const live = all.filter((t) => !t.done || model.ticked[t.id] !== undefined)
		const groups = [
			{ id: "overdue", label: "Overdue", late: true, tasks: live.filter((t) => t.due < today) },
			{ id: "today", label: "Today", late: false, tasks: live.filter((t) => t.due === today) },
			{ id: "week", label: "Next 7 days", late: false, tasks: live.filter((t) => t.due > today && t.due <= week) },
			{ id: "later", label: "Later", late: false, tasks: live.filter((t) => t.due > week) },
		].map((g) => ({ ...g, tasks: [...g.tasks].sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title)) })).filter((g) => g.tasks.length > 0)

		const link = (key: string, label: string, href: string) =>
			Pressable(h, { onPress: TasksMessage.PressedLink({ href }), props: { ...pressFeedback(s.linkPressed) } })
				.key(key)
				.prop("role", "link")
				.prop("accessibilityLabel", label)
				.children(h.text.style(s.link).prop("numberOfLines", 1).children(label))

		const row = (t: Task, last: boolean) => {
			const done = doneOf(t)
			const deal = t.deal === null ? undefined : deals.get(t.deal)
			const person = t.person === null ? undefined : people.get(t.person)
			const late = !done && t.due < today
			return h.view.key(t.id).style({ ...s.row, ...(done ? s.done : {}) }).children(
				Checkbox(h, { key: t.id, checked: done, ariaLabel: done ? `Mark ${t.title} not done` : `Mark ${t.title} done`, onToggle: (checked) => TasksMessage.ToggledTask({ id: t.id, done: checked }), testID: `task-${t.id}` }),
				h.view.style(s.text).children(
					h.text.style({ ...s.title, ...(done ? s.struck : {}) }).children(t.title),
					(deal !== undefined || person !== undefined) && h.view.style(s.links).children(
						deal !== undefined && link("deal", deal.name, dealHref(deal.id)),
						person !== undefined && link("person", person.name, personHref(person.id)),
					),
				),
				model.scope === "everyone" && Avatar(h, { id: t.owner, name: teammateName(t.owner), size: "sm" }),
				h.text.style({ ...s.when, ...(late ? s.whenLate : {}) }).children(due(t.due, today)),
				// from the title's edge: the check hangs in the margin
				!last && RowSeparator(h, { inset: theme.space.md + theme.density.control + theme.space.md }),
			)
		}

		const body = !AsyncResult.isSuccess(result)
			? QueryView(h, result, { label: "Loading tasks", retry: TasksMessage.PressedRetry(), ready: () => null })
			: groups.length === 0
				? EmptyState(h, { title: "You're all caught up", hint: "Tasks you add here, or on an email, show up on their due date." })
				: h.view.style({ gap: theme.space.xl }).children(groups.map((g) =>
					h.view.key(g.id).style(s.group).children(
						h.view.style(s.groupHead).prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", `${g.label}, ${g.tasks.length}`).children(
							h.text.style({ ...s.groupLabel, ...(g.late ? s.late : {}) }).children(g.label),
							h.text.style(s.groupCount).children(String(g.tasks.length)),
						),
						h.view.style(s.list).children(g.tasks.map((t, i) => row(t, i === g.tasks.length - 1))),
					)))

		const page = h.props.page
		return h.scroll.style(s.screen).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(LargeTitle(h, page), h.view.key("tasks").style(s.content).children(
			SegmentedControl(h, {
				key: "scope",
				label: "Whose tasks",
				value: model.scope,
				fullWidth: true,
				options: [{ value: "mine", label: "Mine" }, { value: "everyone", label: "Everyone" }],
				onChange: (scope) => TasksMessage.PickedScope({ scope }),
			}),
			h.view.style(s.add).children(
				h.view.style(s.addRow).children(
					h.view.style(s.grow).children(TextField(h, {
						key: "new-task",
						label: "New task",
						value: model.title,
						placeholder: "Add a task…",
						onChange: (title) => TasksMessage.TypedTitle({ title }),
						onSubmit: TasksMessage.PressedAdd(),
						returnKey: "done",
						...(model.error === null ? {} : { error: model.error }),
						testID: "task-title",
					})),
				),
				h.view.style(s.addRow).children(
					h.view.style(s.grow).children(SegmentedControl(h, {
						key: "due",
						label: "Due",
						size: "sm",
						value: model.when,
						fullWidth: true,
						options: [{ value: "today", label: "Today" }, { value: "tomorrow", label: "Tomorrow" }, { value: "week", label: "Next week" }],
						onChange: (when) => TasksMessage.PickedWhen({ when }),
					})),
					Button(h, { label: "Add", tone: "primary", busy: model.adding, busyLabel: "Adding", onPress: TasksMessage.PressedAdd(), testID: "task-add" }),
				),
			),
			body,
		))
	},
})
