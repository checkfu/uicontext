import { type IsoDateTime } from "./dates/DateMath.ts"
import { defaultSnoozePresets, formatSnooze, parseSnooze, presetUntil, type SnoozeContext, type SnoozePreset } from "./dates/Snooze.ts"
import type { snoozePickerLabels } from "./locale/en/snoozePicker.ts"

// Snooze Picker's core, on any host: the choices a snooze offers. What was typed comes first when it
// reads as a time, then the quick picks, each with the moment it stands for. The browser
// (./SnoozePicker.ts) and a phone (./native/SnoozePicker.ts) draw them.

export { type SnoozePreset } from "./dates/Snooze.ts"

type Say = (key: keyof typeof snoozePickerLabels) => string

export interface SnoozeChoiceRow {
	readonly key: string
	readonly label: string
	readonly until: IsoDateTime
	/** the moment, as the reader reads it */
	readonly when: string
}

/** The picker's rows: the typed time (when it reads), then each quick pick that resolves after now. */
export const snoozeRows = (o: { readonly text: string; readonly presets?: ReadonlyArray<SnoozePreset> | undefined } & SnoozeContext, say: Say): ReadonlyArray<SnoozeChoiceRow> => {
	const typed = o.text.trim() === "" ? null : parseSnooze(o.text, o)
	const presets = o.presets ?? defaultSnoozePresets({
		hour: say("snoozePicker.inHour"),
		hours: say("snoozePicker.inHours"),
		tomorrow: say("snoozePicker.tomorrow"),
		week: say("snoozePicker.nextWeek"),
		month: say("snoozePicker.inMonth"),
	})
	const row = (key: string, label: string, until: IsoDateTime): SnoozeChoiceRow => ({ key, label, until, when: formatSnooze(until, o.now, o.locale) })
	return [
		...(typed === null ? [] : [row("typed", o.text.trim(), typed)]),
		...presets.flatMap((p, i) => {
			const until = presetUntil(p, o)
			return until === null || until <= o.now ? [] : [row(`preset-${i}`, p.label, until)]
		}),
	]
}

/** What Enter picks: the typed time when it reads, else nothing while something unread is typed, else the first pick. */
export const enterPick = (rows: ReadonlyArray<SnoozeChoiceRow>, text: string): IsoDateTime | null =>
	text.trim() === "" ? (rows[0]?.until ?? null) : rows[0]?.key === "typed" ? rows[0].until : null
