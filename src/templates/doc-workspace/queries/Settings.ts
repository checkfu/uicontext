import { Command, Query } from "effect/ui"
import { Effect, Redacted, Schema } from "effect"
import { AdminChange, AiSettings, AppChange, applyAppChange, DocSettings, isAdmin, SettingsRefused, SettingsTag } from "../domain/Settings.ts"
import { me } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Embed } from "../../../Blocks.ts"
import { LinkRefused } from "../domain/Previews.ts"
import { AgentChange } from "../domain/Agents.ts"
import { Reads } from "../../shared/Reload.ts"

/** Who's here and who's invited, how the workspace looks, and what its AI may do. */
export class GetSettings extends Query.Service<GetSettings>()("doc-workspace/GetSettings", {
	success: DocSettings,
	error: Unreachable,
	// a schedule that comes due shows within the minute
	staleTime: "1 minute",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.settings))
}

/** A change to people or the look; a refusal says why. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("doc-workspace/ChangeSettings", {
	args: { change: AdminChange },
	error: SettingsRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ change }) => docs.changeSettings(change)))
}

/** The AI's model, how it edits pages, and its instructions. */
export class SetAi extends Command.Service<SetAi>()("doc-workspace/SetAi", {
	args: { ai: AiSettings },
	error: SettingsRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
	optimistic: ({ ai }) => [GetSettings.patch({}, (s) => ({ ...s, ai }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ ai }) => docs.setAi(ai)))
}

/** Connects an app, disconnects it, shares it, or says what Brain AI may use it for. */
export class ChangeApp extends Command.Service<ChangeApp>()("doc-workspace/ChangeApp", {
	args: { change: AppChange },
	error: SettingsRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
	optimistic: ({ change }) => [GetSettings.patch({}, (s) => {
		const apps = applyAppChange(s.apps, change, { me: me.id, email: `${me.id}@oakline.example`, admin: isAdmin(s.admin, me.id) })
		return typeof apps === "string" ? s : { ...s, apps }
	})],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ change }) => docs.changeApp(change)))
}

/** A link as a card: what a connected app says it is, or a bookmark of its address. */
export class PreviewLink extends Command.Service<PreviewLink>()("doc-workspace/PreviewLink", {
	args: { link: Schema.String },
	success: Embed,
	error: LinkRefused,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ link }) => docs.previewLink(link)))
}

/** Makes a token for an outside AI tool; answers the whole token, which shows once. */
export class CreateToken extends Command.Service<CreateToken>()("doc-workspace/CreateToken", {
	args: { label: Schema.String },
	success: Schema.Redacted(Schema.String),
	error: SettingsRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ label }) => Effect.map(docs.createToken(label), Redacted.make)))
}

/** Revokes a token: anything using it stops at once. */
export class RevokeToken extends Command.Service<RevokeToken>()("doc-workspace/RevokeToken", {
	args: { id: Schema.String },
	mode: "queue",
	invalidates: () => [SettingsTag],
	optimistic: ({ id }) => [GetSettings.patch({}, (s) => ({ ...s, tokens: s.tokens.filter((t) => t.id !== id) }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.revokeToken(id)))
}

/** Sets up, shares, pauses, deletes or runs a custom agent, or answers what its run waits on. */
export class ChangeAgent extends Command.Service<ChangeAgent>()("doc-workspace/ChangeAgent", {
	args: { change: AgentChange },
	/** the new agent's or run's id; "" for any other change */
	success: Schema.String,
	error: SettingsRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ change }) => docs.changeAgent(change)))
}

/** The connected apps Ask may search for you, for its sources menu. */
export class GetAskApps extends Query.Service<GetAskApps>()("doc-workspace/GetAskApps", {
	success: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.askApps))
}
