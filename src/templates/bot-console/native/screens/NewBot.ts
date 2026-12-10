import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { scheduleSentence } from "../../../../domain/Schedule.ts"
import { Button } from "../../../../native/Button.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { BotDraft, draftFrom, tools } from "../../domain/Bot.ts"
import { CreateBot } from "../../writes.ts"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { CREATE_NEXT, createRefusal } from "../../policy.ts"
import { WatchPolicy } from "../../queries/Policy.ts"

// A new bot from one sentence, in a sheet: say what it does, when and where; the sheet drafts its
// name, instructions, schedule and tools to check before it exists. Its face, role and channels
// come from the sentence; changing them stays in the browser for now.

const NewBotMessage = UiSchema.TaggedEnum({
	ChangedSentence: { value: Schema.String },
	PressedDraft: {},
	PressedBack: {},
	ChangedName: { value: Schema.String },
	ChangedInstructions: { value: Schema.String },
	PressedCreate: {},
	SucceededCreate: { bot: Schema.String, name: Schema.String },
	FailedCreate: { reason: Schema.String },
	RequestedClose: {},
})

export const NewBotEvents = UiSchema.TaggedEnum({
	Created: { bot: Schema.String, name: Schema.String },
	Closed: {},
})

const NewBotModel = Schema.Struct({
	sentence: Schema.String,
	draft: Schema.NullOr(BotDraft),
	error: Schema.NullOr(Schema.String),
	creating: Schema.Boolean,
})

const styles = themed((t) => ({
	label: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg },
	field: { gap: t.space.xxs },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const NewBot = Native.component({
	name: "NewBot",
	props: Schema.Struct({}),
	model: NewBotModel,
	message: NewBotMessage,
	events: NewBotEvents,
	reads: { theme: themeSource },
	// a member the workspace's policy keeps from creating bots is told so before they write anything
	queries: { policy: { query: WatchPolicy, args: () => ({}) } },
}).make({
	init: () => ({ sentence: "", draft: null, error: null, creating: false }),
	update: {
		ChangedSentence: ($, { value }) => $.evolve({ sentence: value, error: null }),
		PressedDraft: ($) => $.model.sentence.trim() === ""
			? $.evolve({ error: "Say what your bot should do." })
			: $.evolve({ draft: draftFrom($.model.sentence), error: null }),
		PressedBack: ($) => $.evolve({ draft: null, error: null }),
		ChangedName: ($, { value }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, name: value }), error: null }),
		ChangedInstructions: ($, { value }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, instructions: value }), error: null }),
		PressedCreate: ($) => {
			const draft = $.model.draft
			if (draft === null || $.model.creating) return $.model
			return $.evolve({ creating: true, error: null }).run(
				CreateBot.make({ draft }).pipe(Command.match({
					onSuccess: (bot) => NewBotMessage.SucceededCreate({ bot: bot.id, name: bot.name }),
					onFailure: (e) => NewBotMessage.FailedCreate({ reason: e.reason }),
				})),
			)
		},
		// the toast goes from here, inside the Toaster the shell draws
		SucceededCreate: ($, { bot, name }) =>
			$.emit(NewBotEvents.Created({ bot, name })).send(ToastProvider, showToast({ id: `created:${bot}`, title: `Made ${name}`, variant: "success" })),
		FailedCreate: ($, { reason }) => $.evolve({ creating: false, error: reason }),
		RequestedClose: ($) => $.emit(NewBotEvents.Closed()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const draft = model.draft
		const error = model.error === null ? {} : { error: model.error }
		const refusal = AsyncResult.isSuccess(h.queries.policy) ? createRefusal(h.queries.policy.value) : null
		if (refusal !== null) {
			return h.view.children(Sheet(h, {
				open: true, title: "New bot",
				onOpenChange: (open) => (open ? undefined : NewBotMessage.RequestedClose()),
				children: [EmptyState(h, { testID: "new-bot-refused", title: refusal, hint: CREATE_NEXT, variant: "compact" })],
				footer: [Button(h, { label: "Close", emphasis: "outline", onPress: NewBotMessage.RequestedClose(), testID: "new-bot-close" })],
			}))
		}
		const read = (label: string, value: string) => h.view.key(label).style(s.field).children(h.text.style(s.label).children(label), h.text.style(s.value).children(value))
		return h.view.children(Sheet(h, {
			open: true,
			title: draft === null ? "New bot" : "Check your bot",
			onOpenChange: (open) => (open ? undefined : NewBotMessage.RequestedClose()),
			children: draft === null
				? [
					TextField(h, {
						key: "sentence", label: "What should it do?", value: model.sentence, multiline: true, testID: "new-bot-sentence",
						placeholder: "Every Monday at 9, check competitor prices and post a summary in #pricing",
						onChange: (value) => NewBotMessage.ChangedSentence({ value }), ...error,
					}),
				]
				: [
					TextField(h, { key: "name", label: "Name", value: draft.name, onChange: (value) => NewBotMessage.ChangedName({ value }), returnKey: "next", testID: "new-bot-name", ...error }),
					TextField(h, { key: "instructions", label: "What it does", value: draft.instructions, multiline: true, onChange: (value) => NewBotMessage.ChangedInstructions({ value }), testID: "new-bot-instructions" }),
					read("Runs", draft.schedule === null ? "When you message it" : scheduleSentence(draft.schedule)),
					read("Uses", draft.tools.map((id) => tools.find((x) => x.id === id)?.name ?? id).join(", ")),
					read("Posts in", draft.where.join(", ")),
				],
			footer: draft === null
				? [Button(h, { label: "Draft it", tone: "primary", onPress: NewBotMessage.PressedDraft(), testID: "new-bot-draft" })]
				: [
					Button(h, { label: "Edit sentence", emphasis: "ghost", onPress: NewBotMessage.PressedBack() }),
					Button(h, { label: "Create bot", tone: "primary", busy: model.creating, busyLabel: "Creating…", onPress: NewBotMessage.PressedCreate(), testID: "new-bot-create" }),
				],
		}))
	},
})
