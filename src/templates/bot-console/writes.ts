import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChangePolicy } from "../../domain/ChangePolicy.ts"
import { Bot, BotDraft, BotRefused, ChannelChange, EventApp, NewWebhook, SeatRole, SettingChange } from "./domain/Bot.ts"
import { MemoryTag } from "./queries/ListMemory.ts"
import { SkillsTag } from "./queries/ListSkills.ts"
import { PagesTag } from "./queries/ListPages.ts"
import { TeamTag } from "./queries/ListTeam.ts"
import { SecretsTag } from "./queries/ListSecrets.ts"
import { AccountsTag } from "./queries/ListAccounts.ts"
import { TeamBotsTag } from "./queries/ListTeamBots.ts"
import { Bots } from "./services/Bots.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** Marks a report read as it opens. */
export class MarkReportRead extends Command.Service<MarkReportRead>()("bot-console/MarkReportRead", { args: { report: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ report }) => bots.markReportRead(report)))
}

/** Makes a bot from a checked draft. */
export class CreateBot extends Command.Service<CreateBot>()("bot-console/CreateBot", {
	args: { draft: BotDraft },
	success: Bot,
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ draft }) => bots.create(draft)))
}

/** What a routine can be asked to do: save its fields, turn on or off, run now, or go. */
export const RoutineChange = Schema.Union([
	Schema.TaggedStruct("Save", { name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Active", { active: Schema.Boolean }),
	Schema.TaggedStruct("Run", {}),
	Schema.TaggedStruct("Delete", {}),
])

/** Changes a routine: saves it, turns it on or off, runs it now, or deletes it. */
export class ChangeRoutine extends Command.Service<ChangeRoutine>()("bot-console/ChangeRoutine", {
	args: { routine: Schema.String, change: RoutineChange },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ routine, change }) =>
		change._tag === "Save" ? bots.saveRoutine(routine, change)
			: change._tag === "Active" ? bots.setRoutineActive(routine, change.active)
			: change._tag === "Run" ? bots.runRoutine(routine)
			: bots.deleteRoutine(routine)))
}

/** What a person can do to a bot's memory: correct an entry, forget it, keep one it proposed, or reset it all. */
export const MemoryChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Correct", { entry: Schema.String, text: Schema.String }),
	Schema.TaggedStruct("Forget", { entry: Schema.String }),
	Schema.TaggedStruct("Approve", { entry: Schema.String }),
	Schema.TaggedStruct("Reset", {}),
])

/** Changes a bot's memory; the memory list reads again after. */
export class ChangeBotMemory extends Command.Service<ChangeBotMemory>()("bot-console/ChangeBotMemory", {
	args: { bot: Schema.String, change: MemoryChange },
	error: BotRefused,
	invalidates: () => [MemoryTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeMemory(bot, change)))
}

/** What a person can do to a bot's skill: switch it, keep one the bot drafted, or remove it. */
export const SkillChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Enable", { skill: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Accept", { skill: Schema.String }),
	Schema.TaggedStruct("Delete", { skill: Schema.String }),
])

/** Changes a bot's skills; the skill list reads again after. */
export class ChangeBotSkill extends Command.Service<ChangeBotSkill>()("bot-console/ChangeBotSkill", {
	args: { bot: Schema.String, change: SkillChange },
	error: BotRefused,
	invalidates: () => [SkillsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeSkill(bot, change)))
}

/** Makes a kept page's link, turns it off, or removes the page; the page list reads again after. */
export class ChangePage extends Command.Service<ChangePage>()("bot-console/ChangePage", {
	args: { page: Schema.String, change: Schema.Literals(["Share", "Unshare", "Remove"]) },
	error: BotRefused,
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ page, change }) => bots.changePage(page, change)))
}

/** What an owner or manager can do to a bot's team: list it for the company, invite, change a role, remove a seat or an invitation; and what only its owner can: say who may change it. */
export const TeamChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Share", { on: Schema.Boolean }),
	Schema.TaggedStruct("Invite", { email: Schema.String, role: SeatRole }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: SeatRole }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("Revoke", { invitation: Schema.String }),
	Schema.TaggedStruct("Policy", { policy: ChangePolicy }),
])

/** Deletes a bot you own, or leaves a coworker's; the bots stream and the shelf carry the change. */
export class RemoveBot extends Command.Service<RemoveBot>()("bot-console/RemoveBot", {
	args: { bot: Schema.String, leave: Schema.Boolean },
	error: BotRefused,
	invalidates: () => [TeamBotsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, leave }) => (leave ? bots.leave(bot) : bots.remove(bot))))
}

/** Changes a bot's team; the team reads again after. */
export class ChangeTeam extends Command.Service<ChangeTeam>()("bot-console/ChangeTeam", {
	args: { bot: Schema.String, change: TeamChange },
	error: BotRefused,
	invalidates: () => [TeamTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeTeam(bot, change)))
}

export const SecretChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Add", { kind: Schema.Literals(["key", "login"]), name: Schema.String, host: Schema.String, username: Schema.optional(Schema.String), value: Schema.Redacted(Schema.String) }),
	Schema.TaggedStruct("Replace", { secret: Schema.String, value: Schema.Redacted(Schema.String) }),
	Schema.TaggedStruct("Remove", { secret: Schema.String }),
	Schema.TaggedStruct("SignIn", { secret: Schema.String }),
])
export type SecretChange = typeof SecretChange.Type

/** Adds, replaces or removes a bot's secret, or signs a login in; the list reads again after. */
export class ChangeSecret extends Command.Service<ChangeSecret>()("bot-console/ChangeSecret", {
	args: { bot: Schema.String, change: SecretChange },
	error: BotRefused,
	invalidates: () => [SecretsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeSecret(bot, change)))
}

/** Adds a coworker's bot to your list; the shelf reads again, and the bots stream carries the bot. */
export class AddTeamBot extends Command.Service<AddTeamBot>()("bot-console/AddTeamBot", {
	args: { bot: Schema.String },
	error: BotRefused,
	invalidates: () => [TeamBotsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.addTeamBot(bot)))
}

/** Shares an app's account with the bot's team, or hands it back to each person; the accounts read again after. */
export class ShareAccount extends Command.Service<ShareAccount>()("bot-console/ShareAccount", {
	args: { bot: Schema.String, app: Schema.String, shared: Schema.Boolean },
	error: BotRefused,
	invalidates: () => [AccountsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, app, shared }) => bots.shareAccount(bot, app, shared)))
}

/** Gives a routine a webhook or a new key, answering with the key to show once; or removes it. The routines stream carries the change. */
export class ChangeWebhook extends Command.Service<ChangeWebhook>()("bot-console/ChangeWebhook", {
	args: { routine: Schema.String, change: Schema.Literals(["Create", "Rotate", "Remove"]) },
	success: Schema.NullOr(NewWebhook),
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ routine, change }) => bots.changeWebhook(routine, change)))
}

export const AppEventChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Listen", { app: EventApp }),
	Schema.TaggedStruct("Rotate", {}),
	Schema.TaggedStruct("Stop", {}),
])
export type AppEventChange = typeof AppEventChange.Type

/** Has one app's events run a routine (answering with the signing secret to show once), gives it a new secret, or stops listening. */
export class ChangeAppEvent extends Command.Service<ChangeAppEvent>()("bot-console/ChangeAppEvent", {
	args: { routine: Schema.String, change: AppEventChange },
	success: Schema.NullOr(NewWebhook),
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ routine, change }) =>
		bots.changeAppEvent === undefined ? Effect.fail(new BotRefused({ reason: "App events aren't set up here." })) : bots.changeAppEvent(routine, change)))
}

/** Pins a bot, turns its alerts on or off, or sets how often it checks in. The bots stream carries the change. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("bot-console/ChangeSettings", {
	args: { bot: Schema.String, change: SettingChange },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeSettings(bot, change)))
}

/** Adds a bot to team chat or takes it out, and picks its channels. The bots stream carries the change. */
export class ChangeChannels extends Command.Service<ChangeChannels>()("bot-console/ChangeChannels", {
	args: { bot: Schema.String, change: ChannelChange },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change }) => bots.changeChannels(bot, change)))
}
