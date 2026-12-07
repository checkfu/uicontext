import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { Badge } from "../../../../native/Badge.ts"
import { MemoryViewer } from "../../../../native/Memory.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type Skill, timeZone } from "../../domain/Bot.ts"
import { ListMemory } from "../../queries/ListMemory.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { ListSkills } from "../../queries/ListSkills.ts"
import { ChangeBotMemory, MemoryChange } from "../../writes.ts"

// What a bot has learned, on a phone: its memory, to correct, forget, approve or reset as in the
// browser, or its skills to read.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	memory: { padding: t.space.xl, paddingBottom: t.space.xxl },
	row: { gap: t.space.xs, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg, flex: 1 },
	desc: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
} as const))

const LearnedMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedMemory: { change: MemoryChange, request: Schema.optional(Schema.String) },
	SucceededMemory: { request: Schema.optional(Schema.String) },
	FailedMemory: { request: Schema.optional(Schema.String), reason: Schema.String },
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
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const memory = h.props.show === "memory"
		const result: AsyncResult.AsyncResult<unknown, unknown> = memory ? h.queries.memory : h.queries.skills
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: memory ? "Loading its memory" : "Loading its skills", fill: true, retry: LearnedMessage.PressedRetry(), ready: () => null }))

		const skillRow = (k: Skill) => h.view.key(k.id).style(s.row).prop("accessible", true).prop("accessibilityLabel", [k.name, k.enabled === false ? "Off" : undefined, k.description].filter((x) => x !== undefined).join(". ")).children(
			h.view.style(s.top).children(
				h.text.style(s.name).children(k.name),
				k.draft === true && Badge(h, { label: "Draft", tone: "warning", size: "sm" }),
				k.enabled === false && Badge(h, { label: "Off", size: "sm" }),
			),
			h.text.style(s.desc).children(k.description),
			(k.origin !== undefined || k.usage !== undefined) && h.text.style(s.meta).children([k.origin, k.usage].filter((x) => x !== undefined).join(" · ")),
		)

		if (memory) {
			const ask = (change: typeof MemoryChange.Type, request?: string) => LearnedMessage.RequestedMemory({ change, ...(request === undefined ? {} : { request }) })
			return h.scroll.style(s.screen).contentContainerStyle(s.memory).keyboardShouldPersistTaps("handled").children(MemoryViewer(h, {
				key: `memory-${h.props.bot}`,
				props: {
					id: h.props.bot, label: "Memory", entries: AsyncResult.getOrElse(h.queries.memory, () => []),
					can: ["correct", "forget", "approve", "reset"], timeZone,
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
		const skills = AsyncResult.getOrElse(h.queries.skills, () => [])
		if (skills.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No skills yet", hint: "Skills it learns show here." }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(skills.map(skillRow))
	},
})
