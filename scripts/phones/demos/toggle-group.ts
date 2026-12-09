import { ToggleGroup } from "../../../src/native/ToggleGroup.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => ToggleGroup(h, {
	label: "Text style",
	multiple: true,
	value: s.get("style", ["bold"]),
	items: [{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic" }, { value: "strike", label: "Strike", disabled: true }],
	onChange: s.set("style"),
}))
