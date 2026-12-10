import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { mayChange, standingOfRole } from "../../../../domain/ChangePolicy.ts"
import { only } from "../../../../Emit.ts"
import { cycleSay, scheduleItems, scheduleNote, withScheduleChoice } from "../../../../native/Cycles.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { sampleNow } from "../../../shared/clock.ts"
import { me } from "../../domain/Issue.ts"
import { autoAddItems, cyclesSwitch, type TeamCycles, TeamCycles as TeamCyclesSchema, teamCycles, withAutoAdd } from "../../domain/Settings.ts"
import { GetSettings } from "../../queries/Settings.ts"
import { ChangeSettings } from "../../writes.ts"

// A team's cycles on a phone, under Settings › Team: the team, the switch that runs its cycles, the
// first start day with weekends shaded, the schedule's rows and which issues join a cycle on their own.

const CycleSettingsMessage = UiSchema.TaggedEnum({
	PickedTeam: { team: Schema.String },
	Requested: { team: Schema.String, cycles: TeamCyclesSchema },
	Refused: { reason: Schema.String },
	Settled: {},
})

const styles = themed((t) => ({
	body: { gap: t.space.lg },
	note: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.body, color: t.color.danger },
} as const))

export const CycleSettings = Native.component({
	name: "TrackerCycleSettings",
	model: Schema.Struct({ team: Schema.NullOr(Schema.String), refusal: Schema.NullOr(Schema.String) }),
	message: CycleSettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ team: null, refusal: null }),
	update: {
		PickedTeam: ($, { team }) => $.evolve({ team, refusal: null }),
		Requested: ($, { team, cycles }) => $.evolve({ refusal: null }).run(ChangeSettings.make({ change: { _tag: "TeamCycles", team, cycles } }).pipe(Command.match({
			onSuccess: () => CycleSettingsMessage.Settled(),
			onFailure: (error) => CycleSettingsMessage.Refused({ reason: error.reason }),
		}))),
		Refused: ($, { reason }) => $.evolve({ refusal: reason }),
		Settled: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.settings)) return h.view()
		const w = h.queries.settings.value
		const teams = w.teams.filter((t) => t.archived !== true)
		const team = model.team ?? teams[0]?.id
		if (team === undefined) return h.view()
		const cycles = teamCycles(w, team)
		const manager = mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member"))
		const readOnly = manager ? undefined : "Only owners and admins change a team's cycles."
		const say = cycleSay(h)
		const change = (next: TeamCycles) => CycleSettingsMessage.Requested({ team, cycles: next })
		return SettingsSection(h, {
			title: "Cycles",
			description: "Each team plans its work in repeating stretches of weeks.",
			card: false,
			children: h.view.style(s.body).prop("testID", "cycle-settings").children(
				SegmentedControl(h, { value: team, label: "Team", fullWidth: true, options: teams.map((t) => ({ value: t.id, label: t.name })), onChange: (value) => CycleSettingsMessage.PickedTeam({ team: value }), testID: "cycles-team" }),
				model.refusal !== null && h.text.style(s.refused).prop("role", "alert").children(model.refusal),
				SettingList(h, {
					key: `on:${team}`,
					props: { label: "Cycles", items: cyclesSwitch(cycles, readOnly) },
					onEmit: only({ RequestedSwitch: ({ on }) => change({ ...cycles, enabled: on }) }),
				}),
				cycles.enabled && DatePicker(h, {
					key: `start:${team}`,
					props: { label: "First cycle starts", value: cycles.schedule.start, today: sampleNow.slice(0, 10), weekends: true, clearable: false, description: "Later cycles start on the same weekday.", ...(readOnly === undefined ? {} : { disabled: true }) },
					onEmit: only({ RequestedChange: ({ value }) => (value === null ? undefined : change({ ...cycles, schedule: { ...cycles.schedule, start: value } })) }),
				}),
				cycles.enabled && h.text.style(s.note).children(scheduleNote(say, cycles.schedule, sampleNow)),
				cycles.enabled && SettingList(h, {
					key: `schedule:${team}`,
					props: { label: "Cycle schedule", items: scheduleItems(say, cycles.schedule, readOnly) },
					onEmit: only({ RequestedChoice: ({ id, value }) => change({ ...cycles, schedule: withScheduleChoice(cycles.schedule, id, value) }) }),
				}),
				cycles.enabled && SettingList(h, {
					key: `auto:${team}`,
					props: { label: "Add to a cycle", items: autoAddItems(cycles, readOnly) },
					onEmit: only({ RequestedChoice: ({ id, value }) => change(withAutoAdd(cycles, id, value)) }),
				}),
			),
		})
	},
})
