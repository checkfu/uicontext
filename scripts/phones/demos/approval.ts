import { Approval } from "../../../src/native/Approval.ts"
import { padded } from "../demo.ts"

export default padded((h) => Approval(h, {
	props: {
		id: "refund-1042",
		title: "Refund order #1042",
		digest: "refund-1042:payments.refund",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		tool: "payments.refund",
		fields: [
			{ label: "Amount", value: "$84.00 to Dana Wu" },
			{ label: "Why", value: "The parcel arrived damaged; photos are on the ticket." },
			{ label: "Call", value: "refund(order: 1042, amount: 8400)", kind: "code" },
		],
		choices: [
			{ id: "deny", label: "Deny", answered: "Denied", dismiss: true },
			{ id: "edit", label: "Edit" },
			{ id: "approve", label: "Approve", answered: "Approved", primary: true },
		],
		can: ["answer"],
		expires: "Expires in 30 minutes",
		state: { _tag: "Pending" },
	},
}))
