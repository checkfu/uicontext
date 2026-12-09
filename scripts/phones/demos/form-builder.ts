import { FormBuilder } from "../../../src/native/FormBuilder.ts"
import { padded } from "../demo.ts"

export default padded((h) => FormBuilder(h, {
	props: {
		label: "Request form",
		titleLabel: "Request",
		fields: [
			{ key: "team", label: "Team", kind: "select", options: [{ value: "design", label: "Design" }, { value: "eng", label: "Engineering" }] },
			{ key: "due", label: "Due", kind: "date" },
			{ key: "notes", label: "Notes", kind: "text" },
		],
		form: { title: "Ask the launch team", description: "We pick requests up within a day.", fields: [{ key: "title", label: "What do you need?", required: true }, { key: "due", label: "Needed by" }] },
	},
}))
