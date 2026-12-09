import { Toggle } from "../../../src/native/Toggle.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h, s) => Toggle(h, { label: "Pin", pressed: s.get("pin", true), onPress: s.to("pin", !s.get("pin", true)) }),
	(h, s) => Toggle(h, { label: "Mute", pressed: s.get("mute", false), onPress: s.to("mute", !s.get("mute", false)) }),
))
