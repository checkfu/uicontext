import { Ask } from "../../../src/native/Ask.ts"
import { padded } from "../demo.ts"

export default padded((h) => Ask(h, {
	props: {
		id: "post-where",
		question: "Where should I post the weekly numbers?",
		detail: "I'll post there every Monday at 9.",
		actor: { id: "tally", name: "Tally", kind: "agent" },
		options: [
			{ value: "ops", label: "#ops", description: "The whole team sees it" },
			{ value: "leads", label: "#leads", description: "Only the shift leads" },
			{ value: "dm", label: "Only to me" },
		],
		other: "Somewhere else",
		can: ["answer"],
		expires: "Waiting since 8:02 AM",
	},
}))
