import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { EventTrigger, TriggerAction, TriggerEvent, TriggerRequest } from "../../../../src/domain/EventTrigger.ts"
import { only } from "../../../../src/Emit.ts"
import { EventTriggers } from "../../../../src/EventTriggers.ts"
import { sx } from "../../../../src/Sx.ts"

// What starts work when an outside app has news. Add a hook and its secret shows once; a poll
// checks a connection on a schedule. Pause, resume, check now, or remove after a confirmation.

const styles = stylex.create({ frame: { inlineSize: "min(100%, 40rem)", containerType: "inline-size" } })

const now = "2026-11-30T13:45:00.000Z"
const apps = [{ id: "issues", name: "Issue tracker", events: "issue.*" }, { id: "chat", name: "Team chat", events: "message" }]
const sources = [{ id: "docs", name: "Team docs", tools: ["recent_pages", "search_pages"] }]
const events: ReadonlyArray<TriggerEvent> = [
	{ id: "e1", trigger: "t1", kind: "issue.labeled", stage: "taken", at: "2026-11-30T13:33:00Z", preview: "“Streak freeze” labeled ready" },
	{ id: "e2", trigger: "t1", kind: "issue.opened", stage: "ignored", at: "2026-11-30T12:57:00Z", preview: "“Crash on launch” has no label" },
]
const Message = UiSchema.TaggedEnum({ Asked: { request: TriggerRequest }, Acted: { id: Schema.String, action: TriggerAction }, PutAway: {} })

export const TeamTriggers = Html.component({
	name: "TeamTriggers",
	model: Schema.Struct({ triggers: Schema.Array(EventTrigger), made: Schema.NullOr(Schema.Struct({ label: Schema.String, secret: Schema.Redacted(Schema.String) })), n: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		n: 1,
		made: null,
		triggers: [
			{ id: "t1", label: "Issues ready for design", source: "hook", app: "Issue tracker", events: "issue.labeled", stage: "listening", address: "https://example.com/hooks/t1" },
			{ id: "t2", label: "New briefs", source: "poll", app: "Team docs", events: "*", stage: "failing", tool: "recent_pages", every: 15, checkedAt: "2026-11-30T12:55:00Z", reason: "Team docs asked to sign in again" },
		],
	}),
	update: {
		Asked: ($, { request }) => {
			const id = `new-${$.model.n}`
			const trigger: EventTrigger = request._tag === "Hook"
				? { id, label: request.label, source: "hook", app: apps.find((a) => a.id === request.app)?.name ?? request.app, events: request.events, stage: "listening", address: `https://example.com/hooks/${id}` }
				: { id, label: request.label, source: "poll", app: "Team docs", events: "*", stage: "listening", tool: request.tool, every: request.every }
			return $.evolve({ n: $.model.n + 1, triggers: [trigger, ...$.model.triggers], made: request._tag === "Hook" ? { label: request.label, secret: Redacted.make(`whsec_demo_${$.model.n}Rt4Kp`) } : null })
		},
		Acted: ($, { id, action }) => $.evolve({
			triggers: action === "remove" ? $.model.triggers.filter((t) => t.id !== id)
				: $.model.triggers.map((t) => (t.id !== id ? t : action === "pause" ? { ...t, stage: "paused" as const } : action === "resume" ? { ...t, stage: "listening" as const } : { ...t, checkedAt: now })),
		}),
		PutAway: ($) => $.evolve({ made: null }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(EventTriggers(h, {
			props: { triggers: model.triggers, events, apps, sources, now, made: model.made },
			onEmit: only({ RequestedTrigger: ({ request }) => Message.Asked({ request }), RequestedAction: ({ id, action }) => Message.Acted({ id, action }), RequestedDismiss: () => Message.PutAway() }),
		})),
})

export const example = { title: "Triggers" }
