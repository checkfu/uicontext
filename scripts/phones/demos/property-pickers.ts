import { PropertyPickers } from "../../../src/native/PropertyPickers.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { type Draw, screen } from "../demo.ts"
import { issueFields, issueValues } from "../../../www/src/examples/_shared/issue-fields.ts"

// the chips a create sheet shows, then the rows a record's side panel shows, sharing one issue
const pickers = (look: "chips" | "rows"): Draw => (h, s) => {
	const values = s.get("values", issueValues)
	return PropertyPickers(h, {
		key: look,
		props: { label: look === "chips" ? "New issue" : "Properties", look, fields: issueFields(themeOf(h).color), values, prompts: { assignee: "Assign" }, today: "2026-12-11" },
		onEmit: { RequestedChange: ({ key, value }) => s.put({ values: { ...values, [key]: value } }) },
	})
}

export default screen(pickers("chips"), pickers("rows"))
