import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../../Dialog.ts"
import { FormField, Input } from "../../FormControls.ts"
import { sx } from "../../Sx.ts"
import { Approval, ApprovalState } from "../../kit/Approval.ts"
import { Composer } from "../../kit/Composer.ts"
import { ConversationViewport } from "../../kit/ConversationViewport.ts"
import { Stream } from "../../kit/Stream.ts"
import { Summary } from "../../kit/Summary.ts"
import { ThreadMessage, ThreadViewWithBodies } from "../../kit/Thread.ts"
import { color, font, radius, shadow, space } from "../../tokens.stylex.ts"
import { AgendaEvent, Task, agenda, assistant, brief, initialMessages, person, proposals, tasks } from "./PersonalAssistant.data.ts"
import { StarterIcon, StarterLink, StarterShell, starter } from "./StarterShell.ts"

const View = Schema.Literals(["Today", "Conversation", "Tasks", "Approvals"])
const Target = Schema.Struct({ id: Schema.String, digest: Schema.String, choice: Schema.String })
const Message = UiSchema.TaggedEnum({
	Navigated: { view: View }, Sent: { text: Schema.String }, Replied: { turn: Schema.Number, text: Schema.String },
	AnswerRequested: Target.fields, Answered: { ...Target.fields, error: Schema.NullOr(Schema.String) },
	ToggledTask: { id: Schema.String }, StartedTask: {}, CancelledTask: {}, DraftedTask: { title: Schema.String }, CreatedTask: {},
})
export { Message as PersonalAssistantMessage }

/** Supply your conversation service to reply using the current agenda and open tasks. */
export class ReplyToAssistant extends Command.Service<ReplyToAssistant>()("PersonalAssistant/Reply", {
	args: { turn: Schema.Number, text: Schema.String, agenda: Schema.Array(AgendaEvent), tasks: Schema.Array(Task) }, success: Message,
}) {
	static readonly sample = this.toLayer(({ turn, text, agenda, tasks }) => Effect.sleep("420 millis").pipe(Effect.map(() => {
		const meetings = agenda.map(({ time, title }) => `- ${time} · ${title}`).join("\n")
		const todo = tasks.filter(({ done }) => !done).map(({ title }) => `- ${title}`).join("\n")
		const reply = /calendar|schedule|meeting|when/iu.test(text) ? `Here’s your schedule today.\n\n${meetings}`
			: todo === "" ? "You’ve checked off all your tasks." : `Here’s what’s still on your list.\n\n${todo}`
		return Message.Replied({ turn, text: reply })
	})))
}

/** Bind this command to the service that verifies and applies an exact proposal. */
export class AnswerAssistantProposal extends Command.Service<AnswerAssistantProposal>()("PersonalAssistant/AnswerProposal", {
	args: Target.fields, success: Message,
}) {
	static readonly sample = this.toLayer((target) => Effect.sleep("320 millis").pipe(Effect.as(Message.Answered({ ...target, error: null }))))
}

const stacked = "@container (max-width: 880px)"
const styles = stylex.create({
	heading: { display: "grid", gap: space.sm, padding: `${space.xxl} ${space.xl} ${space.lg}` },
	date: { margin: 0, fontSize: font.sm, fontWeight: 500, color: color.muted },
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1.35fr) minmax(17rem, 1fr)", [stacked]: "minmax(0, 1fr)" }, minWidth: 0, flexGrow: 1,
		borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line },
	main: { display: "grid", alignContent: "start", gap: space.lg, minWidth: 0, padding: space.xl },
	aside: { display: "grid", alignContent: "start", gap: space.xl, minWidth: 0, padding: space.xl, backgroundColor: color.app,
		borderInlineStartWidth: { default: 1, [stacked]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBlockStartWidth: { default: 0, [stacked]: 1 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	section: { display: "grid", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: 600, letterSpacing: "-0.01em" },
	items: { margin: 0, padding: 0, listStyle: "none", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: radius.lg, backgroundColor: color.panel, boxShadow: shadow.sm },
	item: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, padding: `${space.lg} ${space.lg}`,
		borderBottomWidth: { default: 0, ":not(:last-child)": 1 }, borderBottomStyle: "solid", borderBottomColor: color.line },
	time: { flexGrow: 0, flexShrink: 0, flexBasis: "4.25rem", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	name: { color: color.fg, fontSize: font.sm, fontWeight: 500, overflowWrap: "anywhere" },
	nameDone: { color: color.muted, textDecoration: "line-through" },
	task: { flexGrow: 1, minWidth: 0 },
	label: { display: "flex", flexGrow: 1, alignItems: "center", gap: space.md, minWidth: 0, cursor: "pointer" },
	due: { color: color.muted, fontSize: font.xs, flexShrink: 0 },
	error: { color: color.danger, fontSize: font.sm },
})
const nav = [
	{ id: "Today", icon: "sun" }, { id: "Conversation", icon: "chat" }, { id: "Tasks", icon: "issues" }, { id: "Approvals", icon: "check" },
] as const
const pending: typeof ApprovalState.Type = { _tag: "Pending" }

/** Supply ReplyToAssistant and AnswerAssistantProposal to connect a real assistant and approval service. */
export const PersonalAssistantApp = Html.component({
	name: "PersonalAssistant",
	model: Schema.Struct({
		view: View, messages: Schema.Array(ThreadMessage), tasks: Schema.Array(Task), agenda: Schema.Array(AgendaEvent),
		decisions: Schema.Record(Schema.String, ApprovalState), answering: Schema.NullOr(Target), error: Schema.NullOr(Schema.String),
		turn: Schema.Number, replying: Schema.Boolean, nextTask: Schema.Number, taskDraft: Schema.String, addingTask: Schema.Boolean,
	}),
	message: Message,
	restore: false,
}).make({
	init: () => ({ view: "Today", messages: initialMessages, tasks, agenda, decisions: {}, answering: null, error: null,
		turn: 0, replying: false, nextTask: 1, taskDraft: "", addingTask: false }),
	update: ($, message) => {
		switch (message._tag) {
			case "Navigated": return $.evolve({ view: message.view })
			case "Sent": {
				const text = message.text.trim()
				if ($.model.replying || text === "") return $.model
				const turn = $.model.turn + 1
				return $.evolve({ turn, replying: true, messages: (messages) => [...messages, {
					id: `person-${turn}`, author: person, at: "Just now", text,
				}] }).run(ReplyToAssistant.make({ turn, text, agenda: $.model.agenda, tasks: $.model.tasks }))
			}
			case "Replied": return !$.model.replying || message.turn !== $.model.turn ? $.model : $.evolve({ replying: false,
				messages: (messages) => [...messages, { id: `assistant-${message.turn}`, author: assistant, at: "Just now", text: message.text }],
			})
			case "AnswerRequested": {
				const { id, digest, choice } = message
				const proposal = proposals.find((proposal) => proposal.id === id)
				if ($.model.answering !== null || proposal?.digest !== digest || $.model.decisions[id] !== undefined ||
					!proposal.choices.some((option) => option.id === choice)) return $.model
				return $.evolve({ answering: { id, digest, choice }, error: null }).run(AnswerAssistantProposal.make({ id, digest, choice }))
			}
			case "Answered": {
				const { id, digest, choice, error } = message
				const answer = $.model.answering
				if (answer?.id !== id || answer.digest !== digest || answer.choice !== choice) return $.model
				if (error !== null) return $.evolve({ answering: null, error })
				return $.evolve({ answering: null,
					decisions: (decisions) => ({ ...decisions, [id]: { _tag: "Answered", choice, by: person.name, at: "Just now" } }),
					agenda: (agenda) => id === "prep-time" && choice === "approve"
						? agenda.map((event) => event.id === "prep" ? { ...event, time: "10:30 AM" } : event) : agenda,
				})
			}
			case "ToggledTask": return $.evolve({ tasks: (tasks) => tasks.map((task) => task.id === message.id ? { ...task, done: !task.done } : task) })
			case "StartedTask": return $.evolve({ addingTask: true, taskDraft: "" })
			case "CancelledTask": return $.evolve({ addingTask: false })
			case "DraftedTask": return $.evolve({ taskDraft: message.title })
			case "CreatedTask": {
				const title = $.model.taskDraft.trim()
				if (title === "" || !$.model.addingTask) return $.model
				return $.evolve({ addingTask: false, nextTask: (next) => next + 1,
					tasks: (tasks) => [...tasks, { id: `task-${$.model.nextTask}`, title, due: "Today", done: false }],
				})
			}
		}
	},
	view: (h, model) => {
		const count = proposals.filter(({ id }) => model.decisions[id] === undefined).length
		const outstanding = model.tasks.filter(({ done }) => !done).length
		const action = (proposal: typeof proposals[number]) => Approval(h, {
			key: proposal.id, props: { ...proposal, requester: assistant, state: model.decisions[proposal.id] ?? pending,
				canAnswer: model.answering === null, whoMayAnswer: model.answering?.id === proposal.id ? "Recording your decision…" : undefined },
			onEmit: ({ choice }) => Message.AnswerRequested({ id: proposal.id, digest: proposal.digest, choice }),
		})
		const chat = model.view === "Today" || model.view === "Conversation"
		return StarterShell(h, {
			name: "Lumen", breadcrumb: "Personal", current: model.view, tone: "pine",
			nav: nav.map(({ id, icon }) => StarterLink(h, { id, label: id, icon, active: id === model.view,
				select: Message.Navigated({ view: id }), count: id === "Tasks" ? outstanding : id === "Approvals" ? count : undefined })),
			actions: [model.view === "Tasks" && Button(h, { tone: "primary", size: "sm" }).on("click", Message.StartedTask())
				.children(StarterIcon(h, "plus"), "Add task")],
			children: [
				h.div.attrs(sx(styles.heading)).children(
					h.p.attrs(sx(styles.date)).children("Tuesday, December 1"),
					h.h2.attrs(sx(starter.title)).children(model.view === "Today" ? "Good morning, Maya" : model.view),
					model.view === "Today" && h.p.attrs(sx(starter.hint)).children(`${outstanding} open tasks · ${count} waiting for approval`),
				),
				h.div.attrs(sx(styles.layout)).children(
					h.div.attrs(sx(styles.main)).children(
						chat && h.div.key("conversation").attrs(sx(styles.section)).children(
							ConversationViewport(h, {
								key: "assistant-viewport", props: { label: "Conversation history", maxHeight: 440 },
								slots: { content: ThreadViewWithBodies(h, {
									key: "assistant-thread", props: { messages: model.messages, label: "Assistant conversation", me: person.id,
										pendingAuthor: model.replying ? assistant : undefined },
									onEmit: () => undefined,
									slots: { pending: model.replying ? Stream(h, { status: "waiting", text: "", waitingLabel: "Preparing a reply…" }) : undefined },
									renderBody: (message) => message.id === brief.id ? Summary(h, { key: brief.id, props: {
										...brief, status: "done", sources: [], canRegenerate: false, canStop: false,
									} }) : undefined,
								}) },
							}),
							Composer(h, { key: "assistant-composer", props: { label: "Message your assistant", placeholder: "Ask about your day…",
								disabledReason: model.replying ? "Lumen is replying" : null },
								onEmit: (event) => event._tag === "Sent" ? Message.Sent({ text: event.text }) : undefined }),
						),
						model.view === "Tasks" && h.ul.key("tasks").attrs({ "aria-label": "Tasks", ...sx(styles.items) }).children(model.tasks.map((task) =>
							h.li.key(task.id).attrs(sx(styles.item)).children(
								h.label.attrs(sx(styles.label)).children(h.input.attr("type", "checkbox").checked(task.done)
									.on("change", Message.ToggledTask({ id: task.id })), h.span.attrs(sx(styles.name, styles.task, task.done && styles.nameDone)).children(task.title)),
								h.span.attrs(sx(styles.due)).children(task.due),
							))),
						model.view === "Approvals" && h.section.key("approvals").attrs({ "aria-label": "Approval queue", ...sx(styles.section) }).children(
							model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error), proposals.map(action)),
					),
					h.aside.attrs({ "aria-label": "Today’s agenda", ...sx(styles.aside) }).children(
						model.view === "Today" && h.section.key("approval").attrs(sx(styles.section)).children(
							h.h3.attrs(sx(styles.title)).children("Approvals"),
							model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
							action(proposals[0]),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", Message.Navigated({ view: "Approvals" })).children("View approvals", StarterIcon(h, "check")),
						),
						h.section.key("schedule").attrs(sx(styles.section)).children(h.h3.attrs(sx(styles.title)).children("Calendar"),
							h.ul.attrs({ "aria-label": "Calendar events", ...sx(styles.items) }).children(model.agenda.map((event) =>
								h.li.key(event.id).attrs(sx(styles.item)).children(h.span.attrs(sx(styles.time)).children(event.time),
									h.div.children(h.div.attrs(sx(styles.name)).children(event.title), h.p.attrs(sx(starter.hint)).children(event.detail))),
							))),
					),
				),
				Dialog(h, { open: model.addingTask, label: "Add task", size: "sm", onClose: Message.CancelledTask(), children: [
					h.form.attrs(sx(starter.modal)).on("submit", Message.CreatedTask()).children(DialogHeader(h, { title: "Add task" }),
						FormField(h, { id: h.id("task-title"), label: "Task name" }, (attrs) => Input(h).attrs({ ...attrs, required: "", autofocus: "" })
							.value(model.taskDraft).on("input", ({ value }) => Message.DraftedTask({ title: value }))),
						DialogFooter(h, [Button(h).on("click", Message.CancelledTask()).children("Cancel"),
							Button(h, { tone: "primary" }).attr("type", "submit").children("Create task")]),
					),
				] }),
			],
		})
	},
})

export const PersonalAssistant = PersonalAssistantApp.pipe(Component.provide(Layer.mergeAll(ReplyToAssistant.sample, AnswerAssistantProposal.sample)))
