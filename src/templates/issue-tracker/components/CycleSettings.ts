import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { cycleSay, scheduleItems, scheduleNote, withScheduleChoice } from "../../../Cycles.ts"
import { DatePicker } from "../../../DatePicker.ts"
import { only } from "../../../Emit.ts"
import { Select } from "../../../FormControls.ts"
import { SettingList } from "../../../SettingList.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import type { Team } from "../../../domain/Team.ts"
import { autoAddItems, cyclesSwitch, type TeamCycles, teamCycles, withAutoAdd, type WorkspaceSettings } from "../domain/Settings.ts"

// A team's cycles in Settings: the switch that runs them, then the first start day on a two-month
// calendar with weekends shaded, what runs now and when the next starts, the length, rest and how
// many stay planned, and which issues join a cycle on their own. Every change asks at once.

const styles = stylex.create({
	team: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	note: { margin: 0, color: color.muted, fontSize: font.sm },
	refused: { margin: 0, color: color.danger, fontSize: font.sm },
	schedule: { display: "grid", gap: space.lg },
})

export interface CycleSettingsOptions<M> {
	readonly settings: WorkspaceSettings
	readonly team: string
	readonly now: string
	/** why the rows can't change, for someone who isn't an owner or admin */
	readonly readOnly?: string | undefined
	readonly locale?: string | undefined
	/** why the service turned the last change away */
	readonly refusal?: string | null | undefined
	readonly onTeam: (team: string) => M
	readonly onChange: (team: string, cycles: TeamCycles) => M
}

export const CycleSettings = <M>(h: Html.H<M>, options: CycleSettingsOptions<M>) => {
	const { settings, team, now, readOnly } = options
	const teams = settings.teams.filter((t: Team) => t.archived !== true)
	const cycles = teamCycles(settings, team)
	const say = cycleSay(h)
	const change = (next: TeamCycles) => options.onChange(team, next)
	return SettingsBody(h, { title: "Cycles", headingLevel: 1, lead: "Each team plans its work in repeating stretches of weeks.", children: [
		options.refusal != null && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(options.refusal),
		SettingsSection(h, {
			title: "Team",
			aside: h.label.attrs(sx(styles.team)).children(
				Select(h, { size: "sm" }).attrs({ "aria-label": "Team" }).value(team)
					.on("change", ({ value }) => options.onTeam(value))
					.children(teams.map((t) => h.option.key(t.id).attrs({ value: t.id }).children(t.name))),
			),
			card: false,
			children: [SettingList(h, {
				key: `cycles-on:${team}`,
				props: { label: "Cycles", items: cyclesSwitch(cycles, readOnly) },
				onEmit: only({ RequestedSwitch: ({ on }) => change({ ...cycles, enabled: on }) }),
			})],
		}),
		cycles.enabled && SettingsSection(h, {
			title: "Schedule",
			card: false,
			children: [h.div.attrs(sx(styles.schedule)).children(
				DatePicker(h, {
					key: `cycles-start:${team}`,
					props: {
						label: "First cycle starts", value: cycles.schedule.start, today: now.slice(0, 10), months: 2, weekends: true, typing: false, clearable: false,
						description: "Later cycles start on the same weekday.", ...(readOnly === undefined ? {} : { disabled: true }),
					},
					onEmit: only({ RequestedChange: ({ value }) => (value === null ? undefined : change({ ...cycles, schedule: { ...cycles.schedule, start: value } })) }),
				}),
				h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children(scheduleNote(say, cycles.schedule, now, options.locale)),
				SettingList(h, {
					key: `cycles-schedule:${team}`,
					props: { label: "Cycle schedule", items: scheduleItems(say, cycles.schedule, readOnly) },
					onEmit: only({ RequestedChoice: ({ id, value }) => change({ ...cycles, schedule: withScheduleChoice(cycles.schedule, id, value) }) }),
				}),
			)],
		}),
		cycles.enabled && SettingsSection(h, {
			title: "Add on their own",
			description: "Where an issue goes when it reaches a status outside any cycle.",
			card: false,
			children: [SettingList(h, {
				key: `cycles-auto:${team}`,
				props: { label: "Add to a cycle", items: autoAddItems(cycles, readOnly) },
				onEmit: only({ RequestedChoice: ({ id, value }) => change(withAutoAdd(cycles, id, value)) }),
			})],
		}),
	] })
}
