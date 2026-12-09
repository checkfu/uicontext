import { Chip, ChipList } from "../../../src/native/Chip.ts"
import { screen } from "../demo.ts"

// a chip that links needs the app's router; these only press
export default screen((h, s) => ChipList(h, { label: "Filters" }, [
	s.get("status", true) ? Chip(h, { label: "Status: Open", onRemove: s.to("status", false) }) : null,
	Chip(h, { label: "Remote", selected: s.get("remote", true), onPress: s.to("remote", !s.get("remote", true)) }),
	Chip(h, { label: "Full time", selected: s.get("full", false), onPress: s.to("full", !s.get("full", false)) }),
] as never))
