import { RadioGroup } from "../../../src/native/RadioGroup.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => RadioGroup(h, {
	label: "Plan",
	value: s.get("plan", "pro"),
	options: [{ value: "free", label: "Free" }, { value: "pro", label: "Pro", description: "$8 a month" }, { value: "team", label: "Team", description: "$20 a seat" }],
	onChange: s.set("plan"),
}))
