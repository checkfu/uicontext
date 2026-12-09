import { DatePicker } from "../../../src/native/DatePicker.ts"
import { padded } from "../demo.ts"

export default padded((h) => DatePicker(h, { props: { label: "Due date", value: "2026-12-09", today: "2026-12-07", locale: "en-US" } }))
