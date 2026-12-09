import { SegmentedControl } from "../../../src/native/SegmentedControl.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => SegmentedControl(h, {
	label: "View",
	value: s.get("view", "list"),
	options: [{ value: "list", label: "List" }, { value: "board", label: "Board", count: 3 }, { value: "chart", label: "Chart" }],
	onChange: s.set("view"),
}))
