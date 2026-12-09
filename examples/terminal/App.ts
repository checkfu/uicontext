import { OpenTui, OpenTuiCommand, OpenTuiSubscription } from "@effect/ui-opentui"
import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Message } from "../../src/domain/Message.ts"
import { CommandMenu } from "../../src/tui/CommandMenu.ts"
import { Composer } from "../../src/tui/Composer.ts"
import { Conversation } from "../../src/tui/Conversation.ts"
import { Inbox } from "../../src/tui/Inbox.ts"
import { hints, tone } from "../../src/tui/tone.ts"
import { answerFor, commandsFor, type Issue, issues, me, NOW, people, scout, snoozeChoices, STATUSES, toItem } from "./issues.ts"

// UiContext in the terminal: an issue list, a chat with an agent about the open issue, and a command
// palette over both. The three pieces are the browser's own, each its shared core with a terminal
// view; this app only owns the data and says which pane has the keyboard.

const IssueSchema = Schema.Struct({
	id: Schema.String,
	key: Schema.String,
	title: Schema.String,
	description: Schema.String,
	status: Schema.Literals(["todo", "progress", "review", "done"]),
	assignee: Schema.NullOr(Schema.String),
	minutesAgo: Schema.Number,
	read: Schema.Boolean,
	needsYou: Schema.optional(Schema.Boolean),
})

const Line = Schema.Struct({ ...Message.fields, streaming: Schema.optional(Schema.Boolean) })

const AppModel = Schema.Struct({
	issues: Schema.Array(IssueSchema),
	/** the issue opened with Enter: the palette and the chat act on it */
	open: Schema.NullOr(Schema.String),
	pane: Schema.Literals(["issues", "chat"]),
	palette: Schema.Boolean,
	recent: Schema.Array(Schema.String),
	/** the last change, and the issues before it, for z */
	undo: Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String, before: Schema.Array(IssueSchema) })),
	lines: Schema.Array(Line),
	answering: Schema.Boolean,
	sequence: Schema.Number,
})
type AppModel = typeof AppModel.Type

const AppMessage = UiSchema.TaggedEnum({
	RequestedOpenIssue: { item: Schema.String },
	RequestedReadIssues: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	RequestedDoneIssue: { item: Schema.String },
	RequestedSnoozeIssue: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	RequestedUndoIssues: { id: Schema.String },
	RequestedCommandPalette: { id: Schema.String },
	OpenedPalette: {},
	ClosedPalette: {},
	SentComposer: { text: Schema.String },
	RequestedStopComposer: {},
	SucceededAnswer: { id: Schema.String, text: Schema.String },
	PressedTab: {},
	PressedQuit: {},
})
type AppMessage = typeof AppMessage.Type

/** Scout thinks for a moment, then answers from the issue. */
const AnswerQuestion = Command.make(
	"AnswerQuestion",
	{ args: { id: Schema.String, text: Schema.String } },
	({ id, text }) => Effect.sleep("900 millis").pipe(Effect.as(AppMessage.SucceededAnswer({ id, text }))),
)

const openIssue = (model: AppModel): Issue | null => model.issues.find((i) => i.id === model.open) ?? null

const changed = (model: AppModel, id: string, text: string, change: (issue: Issue) => Issue) => ({
	issues: model.issues.map((i) => (i.id === id ? change(i) : i)),
	undo: { id: `change-${model.sequence}`, text, before: model.issues },
	sequence: model.sequence + 1,
})

const keyOf = (model: AppModel, id: string) => model.issues.find((i) => i.id === id)?.key ?? id

/** The person's message, and Scout's reply on its way. */
const ask = (model: AppModel, text: string) => {
	const id = `m${model.sequence}`
	const reply = `m${model.sequence + 1}`
	return {
		next: {
			lines: [
				...model.lines,
				{ id, actor: me, body: text, at: NOW },
				{ id: reply, actor: scout, body: "", at: NOW, streaming: true },
			],
			answering: true,
			sequence: model.sequence + 2,
		},
		command: AnswerQuestion.make({ id: reply, text: answerFor(openIssue(model)) }),
	}
}

export const App = OpenTui.component({
	name: "UiContextTerminal",
	model: AppModel,
	message: AppMessage,
}).make({
	init: () => ({
		issues: [...issues],
		open: null,
		pane: "issues" as const,
		palette: false,
		recent: [],
		undo: null,
		lines: [
			{
				id: "m0",
				actor: scout,
				body: "Hi. Open an issue with Enter, then ask me about it here. Ctrl+K finds any command.",
				at: NOW,
			},
		],
		answering: false,
		sequence: 1,
	}),
	update: {
		RequestedOpenIssue: ($, { item }) =>
			$.evolve({ open: item, issues: (all) => all.map((i) => (i.id === item ? { ...i, read: true } : i)) }),
		RequestedReadIssues: ($, { items, read }) =>
			$.evolve({
				issues: $.model.issues.map((i) => (items.includes(i.id) ? { ...i, read } : i)),
				undo: {
					id: `change-${$.model.sequence}`,
					text: `Marked ${read ? "read" : "unread"}: ${items.map((id) => keyOf($.model, id)).join(", ")}`,
					before: $.model.issues,
				},
				sequence: $.model.sequence + 1,
			}),
		RequestedDoneIssue: ($, { item }) =>
			$.evolve(changed($.model, item, `Marked done: ${keyOf($.model, item)}`, (i) => ({ ...i, status: "done" as const }))),
		// the demo has no snoozing of its own: the list asks, and nothing changes
		RequestedSnoozeIssue: ($) => $.model,
		RequestedUndoIssues: ($, { id }) =>
			$.model.undo?.id === id ? $.evolve({ issues: $.model.undo.before, undo: null }) : $.model,
		OpenedPalette: ($) => $.evolve({ palette: true }),
		ClosedPalette: ($) => $.evolve({ palette: false }),
		RequestedCommandPalette: ($, { id }) => {
			const recent = [id, ...$.model.recent.filter((r) => r !== id)].slice(0, 5)
			const issue = openIssue($.model)
			const [verb, value] = id.split(":")
			if (verb === "quit") return $.run(OpenTuiCommand.quit())
			if (verb === "go-issues") return $.evolve({ recent, pane: "issues" })
			if (verb === "go-chat") return $.evolve({ recent, pane: "chat" })
			if (verb === "clear-chat") return $.evolve({ recent, lines: [] })
			if (issue === null) return $.evolve({ recent })
			if (verb === "status" && value !== undefined && value in STATUSES) {
				const status = value as Issue["status"]
				return $.evolve({ recent, ...changed($.model, issue.id, `${issue.key} moved to ${STATUSES[status]}`, (i) => ({ ...i, status })) })
			}
			if (verb === "assign" && value !== undefined) {
				const who = people.find((p) => p.id === value)?.name ?? value
				return $.evolve({ recent, ...changed($.model, issue.id, `${issue.key} assigned to ${who}`, (i) => ({ ...i, assignee: value })) })
			}
			if (verb === "read") {
				return $.evolve({
					recent,
					...changed($.model, issue.id, `Marked ${issue.read ? "unread" : "read"}: ${issue.key}`, (i) => ({ ...i, read: !i.read })),
				})
			}
			if (verb === "ask") {
				const { next, command } = ask($.model, `What's the state of ${issue.key}?`)
				return $.evolve({ recent, pane: "chat", ...next }).run(command)
			}
			return $.evolve({ recent })
		},
		SentComposer: ($, { text }) => {
			const { next, command } = ask($.model, text)
			return $.evolve(next).run(command)
		},
		RequestedStopComposer: ($) =>
			$.evolve({
				answering: false,
				lines: (lines) =>
					lines.map((l) => (l.streaming === true ? { ...l, streaming: false, body: l.body === "" ? "Stopped." : l.body } : l)),
			}),
		SucceededAnswer: ($, { id, text }) =>
			$.evolve({
				answering: false,
				lines: (lines) => lines.map((l) => (l.id === id && l.streaming === true ? { ...l, body: text, streaming: false } : l)),
			}),
		PressedTab: ($) => $.evolve({ pane: (pane) => (pane === "issues" ? "chat" : "issues") }),
		PressedQuit: ($) => $.run(OpenTuiCommand.quit()),
	},
	subscriptions: ({ model }) => [
		OpenTuiSubscription.shortcuts(
			model.palette
				? []
				: [
						{ key: "tab", message: AppMessage.PressedTab(), whileTyping: true },
						{ key: "q", message: AppMessage.PressedQuit() },
					],
		),
	],
	view: (h, model) => {
		const issue = openIssue(model)
		const chatting = model.pane === "chat" && !model.palette
		const pane = (active: boolean) => ({
			border: true,
			borderStyle: "rounded" as const,
			borderColor: active ? tone.accent : tone.line,
			flexDirection: "column" as const,
			paddingX: 1,
		})
		return h.box.style({ flexDirection: "column", width: "100%", height: "100%" }).children(
			h.box
				.key("header")
				.style({ flexDirection: "row", justifyContent: "space-between", paddingX: 1 })
				.children(
					h.text.children(h.b("UiContext"), " in the terminal"),
					h.text.style({ fg: tone.muted }).children(
						hints([
							["ctrl+k", "commands"],
							["tab", model.pane === "issues" ? "chat" : "issues"],
							["q", "quit"],
						]),
					),
				),
			h.box
				.key("panes")
				.style({ flexDirection: "row", flexGrow: 1, gap: 1 })
				.children(
					h.box
						.key("issues")
						.style({ ...pane(model.pane === "issues" && !model.palette), width: "58%", flexShrink: 0 })
						.title("Issues")
						.children(
							Inbox(h, {
								props: {
									label: "Issues",
									items: model.issues.map(toItem),
									current: model.open,
									now: NOW,
									locale: "en-US",
									timeZone: "UTC",
									snoozeChoices,
									undo: model.undo === null ? null : { id: model.undo.id, text: model.undo.text },
									empty: "No issues. Enjoy it.",
								},
								onEmit: {
									RequestedOpen: ({ item }) => AppMessage.RequestedOpenIssue({ item }),
									RequestedRead: ({ items, read }) => AppMessage.RequestedReadIssues({ items, read }),
									RequestedDone: ({ item }) => AppMessage.RequestedDoneIssue({ item }),
									RequestedSnooze: ({ item, until }) => AppMessage.RequestedSnoozeIssue({ item, until }),
									RequestedAction: () => undefined,
									RequestedUndo: ({ id }) => AppMessage.RequestedUndoIssues({ id }),
								},
							}),
						),
					h.box
						.key("chat")
						.style({ ...pane(chatting), flexGrow: 1 })
						.title(issue === null ? "Chat" : `Chat · ${issue.key}`)
						.children(
							h.text
								.key("about")
								.style({ fg: tone.muted })
								.children(
									issue === null ? "No issue open" : `${issue.title} · ${STATUSES[issue.status]}`,
								),
							h.box.key("lines").style({ flexDirection: "column", flexGrow: 1, marginTop: 1 }).children(
								Conversation(h, { messages: model.lines, me: me.id, locale: "en-US", timeZone: "UTC" }),
							),
							h.box.key("composer").style({ marginTop: 1, flexShrink: 0 }).children(
								Composer(h, {
									props: {
										label: "Message Scout",
										autoFocus: chatting,
										placeholder: issue === null ? "Ask Scout…" : `Ask Scout about ${issue.key}…`,
										running: model.answering,
										mentionables: people,
									},
									onEmit: {
										RequestedSend: ({ text }) => AppMessage.SentComposer({ text }),
										RequestedStop: () => AppMessage.RequestedStopComposer(),
										// the terminal composer has no files, scheduling or shortcuts menu
										RequestedAttach: () => undefined,
										RequestedRetryUpload: () => undefined,
										RequestedEditLast: () => undefined,
										RequestedDraft: () => undefined,
										RequestedSchedule: () => undefined,
										RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined,
									},
								}),
							),
						),
				),
			h.box
				.key("palette")
				.style({ position: "absolute", top: 2, left: "18%", width: "64%", zIndex: 10, backgroundColor: tone.background })
				.children(
					CommandMenu(h, {
						props: {
							commands: commandsFor(issue),
							context: issue === null ? null : `${issue.key} ${issue.title}`,
							recent: model.recent,
							label: "Commands",
						},
						onEmit: {
							RequestedCommand: ({ id }) => AppMessage.RequestedCommandPalette({ id }),
							RequestedOpen: () => AppMessage.OpenedPalette(),
							RequestedClose: () => AppMessage.ClosedPalette(),
							RequestedSearch: () => undefined,
						},
					}),
				),
		)
	},
})
