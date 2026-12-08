import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { MenuEntry } from "../../Menu.core.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { priorityOptions } from "./domain/Issue.ts"
import { presetOf, type SlaRules, slaLabel, slaPresets } from "./domain/Team.ts"
import { teams } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ChangeSla } from "./writes.ts"

// SLA rules, for the browser's Settings page and the phone's: a team to pick, a row per priority,
// and a menu of lengths on each. A change starts clocks on new issues and on priority changes; clocks already
// running keep their length. The hosts draw the rows.

export const SlaMessage = UiSchema.TaggedEnum({
	PickedTeam: { team: Schema.String },
	/** a preset's value, or "none" */
	PickedLength: { priority: Schema.String, value: Schema.String },
	Settled: {},
	Refused: { reason: Schema.String },
})
export type SlaMessage = typeof SlaMessage.Type

const SlaDefinition = Component.define({
	name: "TrackerSlaRules",
	props: Schema.Struct({}),
	model: Schema.Struct({ team: Schema.String, problem: Schema.NullOr(Schema.String) }),
	message: SlaMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
})

/** The rules with no view; the browser and the phone finish it with their own. */
export const SlaLogic = SlaDefinition.logic({
	init: () => ({ team: teams[0].id, problem: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "PickedTeam": return $.evolve({ team: message.team, problem: null })
			case "PickedLength": {
				const length = message.value === NONE ? null : slaPresets.find((p) => p.value === message.value)?.length
				if (length === undefined) return $.model
				return $.evolve({ problem: null }).run(ChangeSla.make({ team: $.model.team, priority: message.priority, length }).pipe(
					Command.match({ onSuccess: () => SlaMessage.Settled(), onFailure: ({ reason }) => SlaMessage.Refused({ reason }) }),
				))
			}
			case "Settled": return $.model
			case "Refused": return $.evolve({ problem: message.reason })
		}
	},
})

const NONE = "none"

export const slaLead = "How long each priority gives before an issue is late. Each team sets its own. Changes apply to new issues and to priority changes."

/** The teams, to pick whose rules show. */
export const slaTeams = teams.map((t) => ({ value: t.id, label: t.name }))

/** A row per priority: its name, its rule in words, and the menu that changes it. */
export const slaRows = (rules: SlaRules) => priorityOptions.map((p) => ({
	priority: p.value,
	label: p.label,
	length: slaLabel(rules[p.value]),
	entries: [{
		_tag: "Radio", group: p.value, value: presetOf(rules[p.value]) ?? (rules[p.value] === undefined ? NONE : null),
		options: [{ value: NONE, label: "No SLA" }, ...slaPresets.map(({ value, label }) => ({ value, label }))],
	}] satisfies ReadonlyArray<MenuEntry>,
}))
