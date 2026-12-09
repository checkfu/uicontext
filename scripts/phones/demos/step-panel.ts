import { StepPanel } from "../../../src/native/StepPanel.ts"
import { padded } from "../demo.ts"

export default padded((h) => StepPanel(h, {
	props: {
		id: "contact", title: "2. Create contact", can: ["test", "connect", "change"],
		app: { value: "crm", options: [{ value: "crm", label: "Pipeline CRM" }] },
		event: { value: "contact", options: [{ value: "contact", label: "Create contact" }] },
		account: { value: "sales", options: [{ value: "sales", label: "sales@northwind.example" }] },
		fields: [
			{ id: "email", label: "Email", kind: "text", value: "{{form.email}}", required: true },
			{ id: "note", label: "Note", kind: "long", value: "Asked about {{form.plan}} pricing" },
			{ id: "owner", label: "Owner", kind: "select", value: "ana", options: [{ value: "ana", label: "Ana Reyes" }, { value: "tariq", label: "Tariq Hassan" }] },
			{ id: "notify", label: "Tell the owner", kind: "boolean", value: "true" },
		],
		data: [{ step: "form", label: "1. New form response", fields: [{ path: "email", label: "Email", sample: "dana@halcyon.example" }, { path: "plan", label: "Plan", sample: "Team" }] }],
		test: { note: "Testing creates a real contact and uses 1 task." },
	},
}))
