import { ScheduleForm } from "../../../src/native/ScheduleForm.ts"
import { padded } from "../demo.ts"

export default padded((h) => ScheduleForm(h, {
	props: { initial: { title: "Weekly pipeline review", instruction: "Sum up new deals and the ones that slipped." }, timeZone: "America/New_York", today: "2026-12-07" },
}))
