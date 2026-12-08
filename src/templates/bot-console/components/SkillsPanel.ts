import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { QueryView } from "../../../QueryView.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { sx } from "../../../Sx.ts"
import { SkillLibrary, skillRequest } from "../../../Skills.ts"
import { Bot, type Skill } from "../domain/Bot.ts"
import { ListSkills, SkillsTag } from "../queries/ListSkills.ts"
import { Bots, BotsLive, type SkillChange } from "../services/Bots.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"

// What a bot knows how to do, in its side panel: turn a skill on or off, accept one the bot
// wrote for itself, or remove one.

const styles = stylex.create({ frame: { display: "contents" } })

const Action = Schema.Literals(["Enable", "Accept", "Delete"])

export const SkillsPanelMessage = UiSchema.TaggedEnum({
	RequestedSkillChange: { action: Action, skill: Schema.String, on: Schema.optional(Schema.Boolean), request: Schema.String },
	CompletedChangeSkill: { request: Schema.String },
	FailedChangeSkill: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class ChangeSkill extends Command.Service<ChangeSkill>()("bot-console/ChangeSkill", {
	args: { bot: Schema.String, action: Action, skill: Schema.String, on: Schema.optional(Schema.Boolean), request: Schema.String },
	success: SkillsPanelMessage,
	invalidates: () => [SkillsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, action, skill, on, request }) => {
		const change: SkillChange = action === "Enable" ? { _tag: "Enable", skill, on: on === true } : { _tag: action, skill }
		return bots.changeSkill(bot, change).pipe(Effect.match({
			onSuccess: () => SkillsPanelMessage.CompletedChangeSkill({ request }),
			onFailure: ({ reason }) => SkillsPanelMessage.FailedChangeSkill({ request, reason }),
		}))
	}))
}

const ReloadSkills = Command.make("bot-console/ReloadSkills", { args: { bot: Schema.String } }, ({ bot }) =>
	Effect.as(ListSkills.invalidate({ bot }), Component.noop))

export const SkillsPanelNoDeps = Html.component({
	name: "SkillsPanel",
	props: Schema.Struct({ bot: Bot }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: SkillsPanelMessage,
	reads: { locale: localeSource },
	queries: { skills: { query: ListSkills, args: ({ props }) => ({ bot: props.bot.id }) } },
	restore: () => ({ outcome: null }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedSkillChange: ($, { request, ...change }) => $.evolve({ outcome: pending(request) })
			.run(ChangeSkill.make({ bot: $.props.bot.id, request, ...change })),
		CompletedChangeSkill: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChangeSkill: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadSkills.make({ bot: $.props.bot.id })),
	},
	view: (h, model) => {
		const { bot } = h.props
		const ask = (action: typeof Action.Type, skill: string, on?: boolean) =>
			SkillsPanelMessage.RequestedSkillChange({ action, skill, request: skillRequest(action.toLowerCase(), skill), ...(on === undefined ? {} : { on }) })
		const library = (skills: ReadonlyArray<typeof Skill.Type>, status: "loading" | "ready") => SkillLibrary(h, {
			key: bot.id,
			props: {
				id: bot.id, label: "Skills", hideLabel: true, agentId: `bot-console-skills:${bot.id}`,
				skills, status,
				can: bot.locked === undefined ? ["enable", "accept", "delete"] : [],
				empty: { title: "No skills yet", hint: `Show ${bot.name} how you do something once, and it saves the steps as a skill.` },
				outcome: model.outcome,
			},
			onEmit: only({
				RequestedEnable: ({ skill, on }) => ask("Enable", skill, on),
				RequestedAccept: ({ skill }) => ask("Accept", skill),
				RequestedDecline: ({ skill }) => ask("Delete", skill),
				RequestedDelete: ({ skill }) => ask("Delete", skill),
			}),
		})
		// the panel lays out its own parts; the wrapper holds why it is read-only, if it is, and whichever state shows
		return h.div.attrs(sx(styles.frame)).children(bot.locked !== undefined && InlineNotice(h, { tone: "info", text: bot.locked }), QueryView(h, h.queries.skills, {
			label: `Loading ${bot.name}’s skills`,
			loading: () => library([], "loading"),
			copy: { Unreachable: "Couldn’t load skills." },
			retry: SkillsPanelMessage.ClickedRetry(),
			ready: (skills) => library(skills, "ready"),
		}))
	},
})

export const SkillsPanel = SkillsPanelNoDeps.pipe(Component.provide(Layer.mergeAll(ListSkills.layer, ChangeSkill.layer).pipe(Layer.provide(BotsLive))))
