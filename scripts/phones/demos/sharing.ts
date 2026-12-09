import { Share } from "../../../src/native/Share.ts"
import { padded } from "../demo.ts"

export default padded((h) => Share(h, {
	props: {
		objectName: "Q3 plan",
		roles: [{ value: "view", label: "Can view" }, { value: "comment", label: "Can comment" }, { value: "edit", label: "Can edit" }, { value: "full", label: "Full access" }],
		entries: [
			{ id: "ana", name: "Ana Ruiz", detail: "ana@acme.app", kind: "person", role: "full", lockedReason: "Owner", you: true },
			{ id: "kofi", name: "Kofi Mensah", detail: "kofi@acme.app", kind: "person", role: "edit" },
			{ id: "design", name: "Design team", detail: "8 people", kind: "group", role: "comment", source: "From Product" },
		],
		candidates: [{ id: "mei", name: "Mei Tanaka", detail: "mei@acme.app", kind: "person" }],
		inviteEmails: true,
		defaultRole: "edit",
		general: { value: "restricted", options: [{ value: "restricted", label: "Only people with access" }, { value: "workspace", label: "Everyone at Acme", description: "Anyone in the workspace can find and open it." }], role: "view" },
		link: "https://acme.app/p/q3-plan",
		can: ["manage"],
	},
}))
