import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AssistantMode, ProposedChange } from "../../../src/blocks/AssistantPanel.ts"
import { AssistantPanelWithDiff } from "../../../src/blocks/AssistantPanelDiff.ts"
import type { Actor } from "../../../src/domain/Actor.ts"
import { Outcome } from "../../../src/domain/Outcome.ts"
import { ConversationMessage } from "../../../src/Conversation.ts"
import { sx } from "../../../src/Sx.ts"
import { color, corner, font, space } from "../../../src/tokens.stylex.ts"
import { only } from "../../../src/Emit.ts"

const styles = stylex.create({
	frame: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) 380px", "@container (max-width: 700px)": "minmax(0, 1fr)" },
		blockSize: 600,
		inlineSize: "100%",
		overflow: "hidden",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.app,
	},
	host: { containerType: "inline-size", inlineSize: "100%" },
	surface: { display: { default: "flex", "@container (max-width: 700px)": "none" }, flexDirection: "column", gap: space.sm, padding: space.xl },
	step: { padding: space.lg, borderRadius: corner.control, borderWidth: 1, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, fontSize: font.sm },
	target: { borderColor: color.focusRing },
	side: { minBlockSize: 0, borderInlineStartWidth: 1, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
})

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const relay: Actor = { id: "relay", name: "Relay", kind: "agent" }

const steps = [
	{ id: "trigger", label: "1. New form submission" },
	{ id: "filter", label: "2. Only continue if…" },
	{ id: "email", label: "3. Send email to sales" },
]

const proposals: ReadonlyArray<ProposedChange> = [
	{
		id: "skip-tests", title: "Skip test submissions", status: "proposed",
		target: { id: "filter", label: "Step 2 · Only continue if…" },
		change: { _tag: "Diff", kind: "code", before: "email exists", after: "email exists\nAND email does not end with @example.com" },
	},
	{
		id: "subject", title: "Put the company in the subject", status: "proposed",
		target: { id: "email", label: "Step 3 · Send email to sales" },
		change: { _tag: "Diff", kind: "text", before: "New lead", after: "New lead from {{company}}" },
	},
	{
		id: "owner", title: "Send to the sales owner", status: "proposed",
		target: { id: "email", label: "Step 3 · Send email to sales" },
		change: { _tag: "Suggestion", field: "To", value: { value: "owner", label: "Account owner" }, reason: "Leads with a known company already have an owner in the CRM." },
	},
]

const Message = UiSchema.TaggedEnum({
	PickedAssistantMode: { mode: AssistantMode },
	SentAssistant: { text: Schema.String },
	AcceptedChanges: { changes: Schema.Array(Schema.String), request: Schema.String },
	UndidChange: { change: Schema.String, request: Schema.String },
	DismissedChange: { change: Schema.String, request: Schema.String },
	OpenedTarget: { target: Schema.String },
})

export const WorkflowAssistant = Html.component({
	name: "WorkflowAssistant",
	model: Schema.Struct({
		mode: AssistantMode,
		messages: Schema.Array(ConversationMessage),
		changes: Schema.Array(ProposedChange),
		outcomes: Schema.Array(Outcome),
		focused: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({
		mode: "build",
		focused: null,
		outcomes: [],
		changes: proposals,
		messages: [
			{ id: "m1", actor: ada, at: "2026-12-01T09:30:00Z", body: "Stop sending test leads to sales, and make the email easier to scan." },
			{ id: "m2", actor: relay, at: "2026-12-01T09:30:00Z", body: "Three changes: a filter for test addresses, the company in the subject, and the account owner as recipient.", reasoning: { seconds: 6 } },
		],
	}),
	update: {
		PickedAssistantMode: ($, { mode }) => $.evolve({ mode }),
		SentAssistant: ($, { text }) => $.evolve({ messages: (all) => [...all, { id: `m${all.length + 1}`, actor: ada, at: "2026-12-01T09:32:00Z", body: text }] }),
		// apply, then settle the request; a refusal would carry the reason to show under the change
		AcceptedChanges: ($, { changes, request }) => $.evolve({
			changes: (all) => all.map((c) => changes.includes(c.id) ? { ...c, status: "accepted" as const } : c),
			outcomes: (all) => [...all, { _tag: "Accepted", request }],
		}),
		UndidChange: ($, { change, request }) => $.evolve({
			changes: (all) => all.map((c) => c.id === change ? { ...c, status: "undone" as const } : c),
			outcomes: (all) => [...all, { _tag: "Accepted", request }],
		}),
		DismissedChange: ($, { change, request }) => $.evolve({
			changes: (all) => all.map((c) => c.id === change ? { ...c, status: "dismissed" as const } : c),
			outcomes: (all) => [...all, { _tag: "Accepted", request }],
		}),
		OpenedTarget: ($, { target }) => $.evolve({ focused: target }),
	},
	view: (h, { mode, messages, changes, outcomes, focused }) =>
		h.div.attrs(sx(styles.host)).children(h.div.attrs(sx(styles.frame)).children(
			h.div.attrs({ "aria-label": "Workflow", ...sx(styles.surface) }).children(
				steps.map((step) => h.div.key(step.id).attrs(sx(styles.step, focused === step.id && styles.target)).children(step.label)),
			),
			h.div.attrs(sx(styles.side)).children(AssistantPanelWithDiff(h, {
				props: { agent: relay, me: ada.id, mode, messages, changes, outcomes, context: "New lead intake" },
				onEmit: only({
					RequestedMode: ({ mode }) => Message.PickedAssistantMode({ mode }),
					RequestedSend: ({ text }) => Message.SentAssistant({ text }),
					RequestedAccept: ({ change, request }) => Message.AcceptedChanges({ changes: [change], request }),
					RequestedAcceptAll: ({ changes, request }) => Message.AcceptedChanges({ changes, request }),
					RequestedDismiss: ({ change, request }) => Message.DismissedChange({ change, request }),
					RequestedUndo: ({ change, request }) => Message.UndidChange({ change, request }),
					RequestedOpenTarget: ({ target }) => Message.OpenedTarget({ target }),
				}),
			})),
		)),
})
