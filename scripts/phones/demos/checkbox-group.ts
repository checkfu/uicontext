import { CheckboxGroup } from "../../../src/native/CheckboxGroup.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => CheckboxGroup(h, {
	legend: "Email me about",
	all: "Everything",
	value: s.get("topics", ["news"]),
	options: [{ value: "news", label: "News" }, { value: "tips", label: "Tips", description: "Once a week" }, { value: "sales", label: "Sales" }],
	onChange: s.set("topics"),
}))
