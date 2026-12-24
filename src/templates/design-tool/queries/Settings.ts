import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { DesignSettings, SettingsChange, SettingsRefused, SettingsTag } from "../domain/Settings.ts"
import { GrantRequest } from "../../../domain/ClientGrant.ts"
import { TriggerRequest } from "../../../domain/EventTrigger.ts"
import { Design } from "../services/Design.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The team's people, look, connected apps, AI clients, their activity and the month's spend. */
export class GetSettings extends Query.Service<GetSettings>()("design-tool/GetSettings", {
	args: {},
	success: DesignSettings,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => () => design.settings()))
}

/** A change to the settings; a refusal says why. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("design-tool/ChangeSettings", {
	args: { change: SettingsChange, at: Schema.String },
	success: Schema.Void,
	error: SettingsRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ change, at }) => design.changeSettings(change, at)))
}

/** Lets an AI client act for the reader; the token comes back once. */
export class MakeGrant extends Command.Service<MakeGrant>()("design-tool/MakeGrant", {
	args: { request: GrantRequest, at: Schema.String },
	success: Schema.Struct({ grant: Schema.String, token: Schema.String }),
	error: SettingsRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ request, at }) => design.makeGrant(request, at)))
}

/** Adds a hook or a poll; a hook's secret comes back once. */
export class AddTrigger extends Command.Service<AddTrigger>()("design-tool/AddTrigger", {
	args: { request: TriggerRequest, at: Schema.String },
	success: Schema.Struct({ trigger: Schema.String, secret: Schema.NullOr(Schema.String) }),
	error: SettingsRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ request, at }) => design.addTrigger(request, at)))
}

/** Asks for the settings again: Try again after a failed load. */
export const ReloadSettings = Command.make("design-tool/ReloadSettings", {}, () => Effect.as(GetSettings.invalidate(), Component.noop))
