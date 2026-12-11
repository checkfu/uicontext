import { PropertyPickers } from "../../../src/native/PropertyPickers.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { screen } from "../demo.ts"
import { issueFields, issueValues } from "../../../www/src/examples/_shared/issue-fields.ts"

// the chips a create sheet shows, then the rows a record's side panel shows, sharing one issue
const pickers = (look: "chips" | "rows") => (h: Parameters<Parameters<typeof screen>[0]>[0], s: Parameters<Parameters<typeof screen>[0]>[1]) => {
	const values = s.get("values", issueValues)
	return PropertyPickers(h, {
		key: look,
		props: { label: look === "chips" ? "New issue" : "Properties", look, fields: issueFields(themeOf(h).color), values, prompts: { assignee: "Assign" }, today: "2026-12-11" },
		onEmit: { RequestedChange: ({ key, value }) => s.put({ values: { ...values, [key]: value } }) },
	})
}

export default screen(pickers("chips"), pickers("rows"))
