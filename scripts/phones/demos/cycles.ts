import { only } from "../../../src/Emit.ts"
import { CyclePanel, type CycleSchedule, cycleSay, CycleTimeline, scheduleItems, scheduleNote, withScheduleChoice } from "../../../src/native/Cycles.ts"
import { SettingList } from "../../../src/native/SettingList.ts"
import { breakdowns, cycles, days, now } from "../../../www/src/examples/cycles/data.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { padded } from "../demo.ts"

const initial: CycleSchedule = { weeks: 2, cooldown: 0, start: "2026-12-07", ahead: 2 }

export default padded((h, s) => {
	const theme = themeOf(h)
	const schedule = s.get("schedule", initial)
	return h.view.style({ gap: theme.space.xxl }).children(
		CycleTimeline(h, { label: "Cycles", cycles, now, onOpen: s.set("opened") }),
		CyclePanel(h, { cycle: cycles[2]!, now, days, breakdowns, breakdown: s.get("split", "people"), onBreakdown: s.set("split") }),
		h.view.style({ gap: theme.space.sm }).children(
			h.text.style({ ...theme.type.meta, color: theme.color.muted }).children(scheduleNote(cycleSay(h), schedule, now)),
			SettingList(h, {
				props: { label: "Cycle schedule", items: scheduleItems(cycleSay(h), schedule) },
				onEmit: only({ RequestedChoice: ({ id, value }) => s.set("schedule")(withScheduleChoice(schedule, id, value)) }),
			}),
		),
	)
})
