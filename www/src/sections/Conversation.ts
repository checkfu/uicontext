import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Approval } from "../../../src/kit/Approval.ts"
import { Ask } from "../../../src/kit/Ask.ts"
import { Composer } from "../../../src/kit/Composer.ts"
import { ConversationViewport } from "../../../src/kit/ConversationViewport.ts"
import { Checklist, Steps } from "../../../src/kit/Steps.ts"
import { Stream } from "../../../src/kit/Stream.ts"
import { type MessageAction, ThreadMessage, ThreadView } from "../../../src/kit/Thread.ts"
import type { Actor } from "../../../src/domain/Actor.ts"
import { Outcome } from "../../../src/domain/Outcome.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Each example sits in the middle of its stage, as the other previews do
const stage = stylex.create({ centered: { width: "100%", marginInline: "auto" } })

// The agent conversation kit together, in one story: Ada asks Scout to triage the bugs that came in
// overnight. Scout thinks, searches, proposes moving three checkout bugs to Payments, asks for
// approval, and reports back.

const Message = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, request: Schema.optional(Schema.String) },
	ToggledRefusal: {},
	ToggledRunning: {},
	ClickedStop: {},
	Chose: { choice: Schema.String },
	Answered: { value: Schema.String },
	RequestedAction: { message: Schema.String, action: Schema.String },
})

const me: Actor = { id: "u1", name: "Ada Lovelace", kind: "person" }
const ben: Actor = { id: "u2", name: "Ben Okafor", kind: "person" }
const mira: Actor = { id: "u3", name: "Mira Patel", kind: "person" }
const agent: Actor = { id: "a1", name: "Scout", kind: "agent" }
// the gallery's messages are on one morning; times are ISO and the thread formats them
const at = (minute: number) => `2026-03-12T09:${String(minute).padStart(2, "0")}:00`

// what the reader may do: copy anything, react, retry the agent's answers, edit and delete their own
const actionsFor = (m: ThreadMessage): ReadonlyArray<MessageAction> => [
	{ id: "copy", label: "Copy", consequential: false },
	{ id: "react", label: "Add a reaction", consequential: false },
	...(m.actor.kind === "agent" ? [{ id: "retry", label: "Retry" }] : []),
	...(m.actor.id === me.id ? [{ id: "edit", label: "Edit" }, { id: "delete", label: "Delete", tone: "danger" as const }] : []),
]

const titles: Readonly<Record<string, string>> = {
	thread: "Conversation",
	"conversation-viewport": "Follow a conversation",
	composer: "Compose a message",
	stream: "Streaming reply",
	steps: "Progress",
	ask: "Choose an answer",
	approval: "Review an action",
}

const triage = `I went through the **14 issues** opened since 6 PM. Nine are duplicates of existing reports, so I linked and closed them. Five are new, and three touch checkout:

- **PAY-412** Card declined when retrying payment (Safari 18)
- **PAY-415** VAT shown twice on EU invoices
- **PAY-418** Wallet button missing on tablets

I'd like to move those three to **Payments** and set priorities. It needs your approval.`

export const ConversationSection = Html.component({
	name: "ConversationSection",
	props: Schema.Struct({ example: Schema.String }),
	model: Schema.Struct({
		messages: Schema.Array(ThreadMessage),
		streaming: Schema.Literals(["streaming", "stopped", "succeeded"]),
		approval: Schema.NullOr(Schema.String),
		answer: Schema.NullOr(Schema.String),
		refuseSend: Schema.Boolean,
		running: Schema.Boolean,
		outcome: Schema.NullOr(Outcome),
	}),
	message: Message,
}).make({
	init: ({ props }) => ({
		messages: [
			{ id: "m1", actor: me, at: at(41), body: "@Scout can you triage the bugs that came in overnight? Anything that touches checkout goes to Payments." },
			{ id: "m2", actor: me, at: at(41), body: "Ben is on call for Payments this week." },
			{
				id: "m3",
				actor: agent,
				at: at(42),
				body: triage,
				onBehalfOf: me,
				reasoning: { seconds: 8, text: "Search issues created after 18:00 yesterday. Compare titles and stack traces with open issues to find duplicates. Checkout bugs: anything in the payments, cart or invoice components." },
			},
			...(props.example === "conversation-viewport" ? [
				{ id: "m4", actor: me, at: at(43), body: "Go ahead. Make PAY-412 urgent, it's hitting about 3% of orders." },
				{ id: "m5", actor: agent, at: at(44), body: "Done. PAY-412 is **Urgent** and assigned to Ben, the other two are **High** in the Payments backlog. I posted a summary in #payments." },
			] : []),
		],
		streaming: "streaming",
		approval: null,
		answer: null,
		refuseSend: false,
		running: props.example === "composer",
		outcome: null,
	}),
	update: {
		ToggledRefusal: ($) => $.evolve({ refuseSend: !$.model.refuseSend }),
		ToggledRunning: ($) => $.evolve({ running: !$.model.running }),
		Sent: ($, { text, request }) => {
			if (request !== undefined && $.model.refuseSend) {
				return $.evolve({ outcome: { _tag: "Refused", request, reason: "The message couldn’t be sent. Try again." } })
			}
			return $.evolve({
				messages: (m) => [...m, { id: `m${m.length + 1}`, actor: me, at: at(45), body: text }],
				streaming: "streaming",
				outcome: request === undefined ? null : { _tag: "Accepted", request },
			})
		},
		ClickedStop: ($) => $.evolve({ streaming: "stopped", running: false }),
		Chose: ($, { choice }) => $.evolve({ approval: choice }),
		Answered: ($, { value }) => $.evolve({ answer: value }),
		// Copy and React are the app's business (the clipboard, a picker); the gallery shows Delete taking effect
		RequestedAction: ($, { message, action }) =>
			action === "delete" ? $.evolve({ messages: (all) => all.filter((m) => m.id !== message) }) : $.model,
	},
	view: (h, model) => {
		const { example } = h.props
		const title = titles[example] ?? "Conversation"
		const stream = () =>
			Stream(h, {
				status: model.streaming,
				text: "Moved **PAY-412**, **PAY-415** and **PAY-418** to Payments. PAY-412 is now Urgent and assigned to Ben Okafor; I'm writing the summary for #payments",
				reasoning: { seconds: 4, text: "Approval granted for the exact three issues. Apply the team change, then the priorities, then notify the on-call engineer." },
				stoppedBy: { ...me, name: "Ada" },
				onStop: Message.ClickedStop(),
			})
		const viewportExample = example === "conversation-viewport"
		const composerExample = example === "composer"
		const thread = (withPending: boolean) => ThreadView(h, {
			key: "thread",
			props: {
				messages: model.messages.map((m) => ({ ...m, actions: actionsFor(m) })),
				me: me.id,
				label: "Conversation",
				pendingActor: withPending ? agent : undefined,
				agentId: "gallery-thread",
			},
			slots: { pending: withPending ? Stream(h, { status: "waiting", text: "" }) : undefined },
			onEmit: { RequestedAction: ({ message, action }) => Message.RequestedAction({ message, action }) },
		})
		return Section(h, {
			title,
			children: [
				h.div.attrs(sx(gallery.column, stage.centered)).children(
					example === "thread" && thread(true),
					viewportExample && ConversationViewport(h, {
						key: "viewport", props: { label: "Conversation history", maxHeight: 300 },
						slots: { content: thread(false) },
					}),
					example === "stream" && stream(),
					example === "steps" &&
						Steps(h, {
							steps: [
								{
									id: "s1",
									title: "Searched issues opened since 6 PM",
									status: "succeeded",
									duration: "1.4s",
									input: '{ "created": ">= 2026-03-11T18:00", "state": "open" }',
									result: "14 issues",
								},
								{ id: "s2", title: "Matched 9 duplicates and closed them", status: "succeeded", duration: "3.1s" },
								{ id: "s3", title: "Move 3 checkout bugs to Payments", status: "waiting" },
							],
						}),
					example === "steps" &&
						Checklist(h, {
							items: [
								{ id: "c1", label: "Find overnight bugs", status: "done" },
								{ id: "c2", label: "Close duplicates", status: "done" },
								{ id: "c3", label: "Route checkout bugs to Payments", status: "in-progress" },
								{ id: "c4", label: "Post a summary in #triage", status: "not-started" },
							],
						}),
					example === "ask" &&
						Ask(h, {
							key: "ask",
							props: {
								id: "owner",
								question: "Who should own PAY-412 while Ben is out on Friday?",
								options: [
									{ value: "mira", label: "Mira Patel" },
									{ value: "queue", label: "Leave it in the Payments queue" },
								],
								answer: model.answer === null ? null : { value: model.answer, actor: { ...me, name: "Ada" } },
								can: ["answer"],
							},
							onEmit: { Answered: ({ value }) => Message.Answered({ value }) },
						}),
					example === "approval" &&
						Approval(h, {
							key: "approval",
							props: {
								id: "move-payments",
								title: "Move 3 issues to Payments",
								tool: "issues.update",
								fields: [
									{ label: "Issues", value: "PAY-412, PAY-415, PAY-418" },
									{ label: "Team", value: "Triage → Payments" },
									{ label: "Priority", value: "PAY-412 → Urgent · others → High" },
									{ label: "Assignee", value: "PAY-412 → Ben Okafor" },
								],
								digest: "issues.update:PAY-412,415,418:sha256:7f3a",
								actor: agent,
								choices: [
									{ id: "deny", label: "Deny", dismiss: true },
									{ id: "always", label: "Always allow for Payments" },
									{ id: "approve", label: "Approve", primary: true },
								],
								can: ["answer"],
								expires: "Expires in 30 min",
								state:
									model.approval === null
										? { _tag: "Pending" }
										: { _tag: "Answered", choice: model.approval, actor: { ...me, name: "Ada" }, at: at(46) },
							},
							onEmit: { Chose: ({ choice }) => Message.Chose({ choice }) },
						}),
					composerExample && h.div.attrs(sx(gallery.row)).children(
						h.label.attrs(sx(gallery.row)).children(
							h.input.attrs({ type: "checkbox" }).checked(model.running).on("change", Message.ToggledRunning()),
							"Scout is running",
						),
						h.label.attrs(sx(gallery.row)).children(
							h.input.attrs({ type: "checkbox" }).checked(model.refuseSend).on("change", Message.ToggledRefusal()),
							"Simulate a refusal",
						),
					),
					(composerExample || viewportExample) &&
						Composer(h, {
							key: "composer",
							props: {
								label: "Message Scout",
								placeholder: "Reply to Scout… @ to mention",
								outcome: composerExample ? model.outcome : undefined,
								running: composerExample && model.running,
								mentionables: [agent, ben, mira, me],
								modes: composerExample ? [
									{ id: "agent", label: "Agent" },
									{ id: "ask", label: "Ask" },
								] : undefined,
								attachments: composerExample,
							},
							onEmit: {
								Sent: ({ text, request }) => Message.Sent({ text, request }),
								Attached: () => undefined,
								RequestedStop: () => Message.ClickedStop(),
							},
						}),
					composerExample &&
						model.outcome?._tag === "Accepted" &&
						h.p.attr("role", "status").children("Sent: ", model.messages.at(-1)?.body),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
