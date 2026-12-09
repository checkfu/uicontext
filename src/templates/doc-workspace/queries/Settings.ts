import { Command, Query } from "effect/ui"
import { AdminChange, AiSettings, DocSettings, SettingsRefused, SettingsTag } from "../domain/Settings.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"

/** Who's here and who's invited, how the workspace looks, and what its AI may do. */
export class GetSettings extends Query.Service<GetSettings>()("doc-workspace/GetSettings", {
	success: DocSettings,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [SettingsTag],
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
