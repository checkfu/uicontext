import { cooldownWeeks, type CycleSchedule, cyclesAhead, cycleWeeks, scheduleAt } from "./domain/Cycle.ts"
import { formatTime } from "./domain/Time.ts"
import type { cyclesLabels } from "./locale/en/cycles.ts"
import type { SettingItem } from "./SettingList.core.ts"

// A cycle schedule's settings, on any host: the rows a SettingList draws (length, cooldown, how many
// stay planned), what a pick does to the schedule, and the sentence that says what runs now. The start
// day is a DatePicker beside them (`months: 2, weekends: true` on the web).
//
//   SettingList(h, { props: { label: "Cycle schedule", items: scheduleItems(say, schedule) },
//     onEmit: { RequestedChoice: ({ id, value }) => Msg.ChangedSchedule({ schedule: withScheduleChoice(schedule, id, value) }) } })

/** A host's labels: `t(h, key, params)` with the host bound. */
export type CycleSay = (key: keyof typeof cyclesLabels, params?: Readonly<Record<string, string | number>>) => string

export type ScheduleSetting = "weeks" | "cooldown" | "ahead"

/** The schedule's choice rows, in the order a settings page shows them. */
export const scheduleItems = (say: CycleSay, schedule: CycleSchedule, readOnly?: string): ReadonlyArray<SettingItem> => {
	const weeks = (n: number) => (n === 1 ? say("cycles.oneWeek") : say("cycles.weeks", { n }))
	const lock = readOnly === undefined ? {} : { readOnly }
	return [
		{ id: "weeks", label: say("cycles.length"), description: say("cycles.lengthHint"), value: String(schedule.weeks), options: cycleWeeks.map((n) => ({ value: String(n), label: weeks(n) })), ...lock },
		{ id: "cooldown", label: say("cycles.cooldown"), description: say("cycles.cooldownHint"), value: String(schedule.cooldown), options: cooldownWeeks.map((n) => ({ value: String(n), label: n === 0 ? say("cycles.noCooldown") : weeks(n) })), ...lock },
		{ id: "ahead", label: say("cycles.planAhead"), description: say("cycles.planAheadHint"), value: String(schedule.ahead), options: cyclesAhead.map((n) => ({ value: String(n), label: n === 1 ? say("cycles.oneAhead") : say("cycles.ahead", { n }) })), ...lock },
	]
}

/** The schedule after a row's pick; unchanged for a row or value it doesn't know. */
export const withScheduleChoice = (schedule: CycleSchedule, id: string, value: string): CycleSchedule => {
	const n = Number(value)
	if (!Number.isInteger(n)) return schedule
	switch (id) {
		case "weeks": return (cycleWeeks as ReadonlyArray<number>).includes(n) ? { ...schedule, weeks: n } : schedule
		case "cooldown": return (cooldownWeeks as ReadonlyArray<number>).includes(n) ? { ...schedule, cooldown: n } : schedule
		case "ahead": return (cyclesAhead as ReadonlyArray<number>).includes(n) ? { ...schedule, ahead: n } : schedule
		default: return schedule
	}
}

/** "This cycle runs Dec 7 to Dec 18; the next starts Dec 21", or when the next starts. */
export const scheduleNote = (say: CycleSay, schedule: CycleSchedule, now: string, locale?: string) => {
	const day = (iso: string) => formatTime(`${iso}T12:00:00.000Z`, locale === undefined ? {} : { locale }, { month: "short", day: "numeric", timeZone: "UTC" })
	const { current, next } = scheduleAt(schedule, now)
	return current === null
		? say("cycles.nextStarts", { date: day(next.start) })
		: say("cycles.runningThen", { range: say("cycles.dates", { start: day(current.start), end: day(current.end) }), date: day(next.start) })
}
