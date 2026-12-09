import { ReplayInput } from "../../../src/native/ReplayInput.ts"
import { padded } from "../demo.ts"

export default padded((h) => ReplayInput(h, {
	props: { label: "Replay Invoice won deals with changes", fields: [{ path: "deal", label: "Deal", value: "Harbor Co renewal" }, { path: "email", label: "Billing email", value: "", type: "email" }] },
}))
