import { Switch } from "../../../src/native/Switch.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Switch(h, { checked: s.get("digest", true), label: "Weekly digest", description: "A summary every Monday", onToggle: s.set("digest") }),
	(h, s) => Switch(h, { checked: s.get("mentions", false), label: "Mentions", onToggle: s.set("mentions") }),
)
