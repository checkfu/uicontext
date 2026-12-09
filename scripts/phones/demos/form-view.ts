import { FormView } from "../../../src/native/FormView.ts"
import { fields, issues, padded } from "../demo.ts"

export default padded((h) => FormView(h, {
	props: {
		label: "Report a bug", records: issues, fields,
		view: { layout: "form", form: { title: "Report a bug", description: "Tell us what broke.", fields: [{ key: "title", label: "What went wrong?", required: true }, { key: "status", hidden: true }, { key: "labels", label: "Labels" }, { key: "points", label: "How big is it?" }], submitLabel: "Send report" } },
	},
}))
