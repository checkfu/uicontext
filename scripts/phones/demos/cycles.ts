import { CyclePanel, CycleTimeline } from "../../../src/native/Cycles.ts"
import { breakdowns, cycles, days, now } from "../../../www/src/examples/cycles/data.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { padded } from "../demo.ts"

export default padded((h, s) =>
	h.view.style({ gap: themeOf(h).space.xxl }).children(
		CycleTimeline(h, { label: "Cycles", cycles, now, onOpen: s.set("opened") }),
		CyclePanel(h, { cycle: cycles[2]!, now, days, breakdowns, breakdown: s.get("split", "people"), onBreakdown: s.set("split") }),
	))
