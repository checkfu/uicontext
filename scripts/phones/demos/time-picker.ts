import { TimePicker } from "../../../src/native/TimePicker.ts"
import { padded } from "../demo.ts"

export default padded((h) => TimePicker(h, { props: { label: "Start", value: "09:30", locale: "en-US", step: 900 } }))
