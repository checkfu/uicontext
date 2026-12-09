import { SearchList } from "../../../src/native/SearchList.ts"
import { padded } from "../demo.ts"

const tickets = [
	{ value: "1042", key: "#1042", label: "Refund not received", detail: "Open" },
	{ value: "1043", key: "#1043", label: "Login loop", detail: "Pending" },
	{ value: "1044", key: "#1044", label: "Card declined twice", detail: "Open" },
]

export default padded((h) => SearchList(h, { props: { label: "Find a ticket", items: tickets } }))
