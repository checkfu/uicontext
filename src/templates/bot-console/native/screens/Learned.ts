import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Callout } from "../../../../native/Callout.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { SkillLibrary } from "../../../../native/Skills.ts"
import { skillRequest } from "../../../../Skills.core.ts"
import { MemoryViewer } from "../../../../native/Memory.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { timeZone } from "../../domain/Bot.ts"
import { ListMemory } from "../../queries/ListMemory.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { ListSkills } from "../../queries/ListSkills.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { ChangeBotMemory, ChangeBotSkill, MemoryChange, SkillChange } from "../../writes.ts"

// What a bot has learned, on a phone: its memory, to correct, forget, approve or reset as in the
// browser, or its skills to switch on or off, keep when it drafted one, or remove. On a bot you
// can't change, both are read-only under the reason.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	memory: { padding: t.space.xl, paddingBottom: t.space.xxl, gap: t.space.lg },
} as const))

const LearnedMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedMemory: { change: MemoryChange, request: Schema.optional(Schema.String) },
	SucceededMemory: { request: Schema.optional(Schema.String) },
	FailedMemory: { request: Schema.optional(Schema.String), reason: Schema.String },
	RequestedSkill: { change: SkillChange, request: Schema.String },
	SucceededSkill: { request: Schema.String },
	FailedSkill: { request: Schema.String, reason: Schema.String },
})

const LearnedModel = Schema.Struct({
	pending: Schema.NullOr(Schema.Struct({ action: Schema.String, entry: Schema.optional(Schema.String) })),
	refusal: Schema.NullOr(Schema.String),
	outcome: Schema.NullOr(Outcome),
})

export const Learned = Native.component({
	name: "Learned",
	props: Schema.Struct({ bot: Schema.String, show: Schema.Literals(["memory", "skills"]) }),
	model: LearnedModel,
	message: LearnedMessage,
	reads: { theme: themeSource },
	queries: {
		memory: { query: ListMemory, args: ({ props }) => ({ bot: props.bot }) },
		skills: { query: ListSkills, args: ({ props }) => ({ bot: props.bot }) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: () => ({ pending: null, refusal: null, outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		RequestedMemory: ($, { change, request }) =>
			$.evolve({ pending: { action: change._tag.toLowerCase(), ...("entry" in change ? { entry: change.entry } : {}) }, refusal: null }).run(
				ChangeBotMemory.make({ bot: $.props.bot, change }).pipe(Command.match({
					onSuccess: () => LearnedMessage.SucceededMemory(request === undefined ? {} : { request }),
					onFailure: (e) => LearnedMessage.FailedMemory({ ...(request === undefined ? {} : { request }), reason: e.reason }),
				})),
			),
		SucceededMemory: ($, { request }) => $.evolve({ pending: null, outcome: request === undefined ? $.model.outcome : accepted(request) }),
		FailedMemory: ($, { request, reason }) => $.evolve({ pending: null, refusal: reason, outcome: request === undefined ? $.model.outcome : refused(request, reason) }),
		RequestedSkill: ($, { change, request }) =>
			$.evolve({ outcome: pending(request) }).run(ChangeBotSkill.make({ bot: $.props.bot, change }).pipe(Command.match({
				onSuccess: () => LearnedMessage.SucceededSkill({ request }),
				onFailure: (e) => LearnedMessage.FailedSkill({ request, reason: e.reason }),
			}))),
		SucceededSkill: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedSkill: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const memory = h.props.show === "memory"
		const result: AsyncResult.AsyncResult<unknown, unknown> = memory ? h.queries.memory : h.queries.skills
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: memory ? "Loading its memory" : "Loading its skills", fill: true, retry: LearnedMessage.PressedRetry(), ready: () => null }))

		const locked = AsyncResult.getOrElse(h.queries.bots, () => []).find((b) => b.id === h.props.bot)?.locked
		const notice = locked !== undefined && Callout(h, { tone: "info" }, locked)
		if (memory) {
			const ask = (change: typeof MemoryChange.Type, request?: string) => LearnedMessage.RequestedMemory({ change, ...(request === undefined ? {} : { request }) })
			return h.scroll.style(s.screen).contentContainerStyle(s.memory).keyboardShouldPersistTaps("handled").children(notice, MemoryViewer(h, {
				key: `memory-${h.props.bot}`,
				props: {
					id: h.props.bot, label: "Memory", hideLabel: true, entries: AsyncResult.getOrElse(h.queries.memory, () => []),
					can: locked !== undefined ? [] : ["correct", "forget", "approve", "reset"], timeZone,
					empty: { title: "Nothing remembered yet", hint: "Tell it something to keep, in its conversation." },
					resetText: "Everything it remembers. It starts from nothing in its next conversation.",
					pending: model.pending, refusal: model.refusal, outcome: model.outcome,
				},
				onEmit: only({
					RequestedCorrect: ({ entry, text, request }) => ask({ _tag: "Correct", entry, text }, request),
					RequestedForget: ({ entry }) => ask({ _tag: "Forget", entry }),
					RequestedApprove: ({ entry }) => ask({ _tag: "Approve", entry }),
					RequestedReject: ({ entry }) => ask({ _tag: "Forget", entry }),
					RequestedReset: () => ask({ _tag: "Reset" }),
				}),
			}))
		}
		const skill = (change: typeof SkillChange.Type) => LearnedMessage.RequestedSkill({ change, request: skillRequest(change._tag.toLowerCase(), change.skill) })
		return h.scroll.style(s.screen).contentContainerStyle(s.memory).keyboardShouldPersistTaps("handled").children(notice, SkillLibrary(h, {
			key: `skills-${h.props.bot}`,
			props: {
				id: h.props.bot, label: "Skills", hideLabel: true, skills: AsyncResult.getOrElse(h.queries.skills, () => []),
				can: locked !== undefined ? [] : ["enable", "accept", "delete"], outcome: model.outcome,
				empty: { title: "No skills yet", hint: "Show it how you do something once, and it saves the steps as a skill." },
			},
			onEmit: only({
				RequestedEnable: ({ skill: id, on }) => skill({ _tag: "Enable", skill: id, on }),
				RequestedAccept: ({ skill: id }) => skill({ _tag: "Accept", skill: id }),
				RequestedDecline: ({ skill: id }) => skill({ _tag: "Delete", skill: id }),
				RequestedDelete: ({ skill: id }) => skill({ _tag: "Delete", skill: id }),
			}),
		}))
	},
})
