import { Command } from "effect/ui"
import { HelpdeskRefused, HelpdeskTag } from "./domain/Helpdesk.ts"
import { Helpdesk, SettingsChange } from "./services/Helpdesk.ts"

// The writes both hosts make, over the `Helpdesk` service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match`.

/** Every settings change: an SLA, a macro, a channel or the team. A refusal says why. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("helpdesk/ChangeSettings", {
	args: { change: SettingsChange },
	error: HelpdeskRefused,
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ change }) => desk.changeSettings(change)))
}
