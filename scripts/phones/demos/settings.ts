import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../src/native/Settings.ts"
import { Switch } from "../../../src/native/Switch.ts"
import { scene } from "../demo.ts"

// the save bar sits under the scroll, as a screen pins it
export default scene((h, s) => h.view.style({ flex: 1 }).children(
	SettingsBody(h, {
		title: "Notifications",
		lead: "Choose what reaches you.",
		children: [
			SettingsSection(h, { title: "Email", description: "Sent to ada@example.com", children: Switch(h, { checked: s.get("digest", true), label: "Weekly digest", onToggle: s.set("digest") }) }),
		],
	}),
	SettingsSaveBar(h, { state: s.get("digest", true) === s.get("saved", false) ? "clean" : "dirty", changes: 1, onSave: s.to("saved", s.get("digest", true)), onDiscard: s.to("digest", s.get("saved", false)) }),
))
