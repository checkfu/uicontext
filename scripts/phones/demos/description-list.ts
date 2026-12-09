import { DescriptionList } from "../../../src/native/DescriptionList.ts"
import { none, screen } from "../demo.ts"

export default screen((h) => DescriptionList(h, {
	label: "Order",
	onCopy: none,
	items: [
		{ term: "Order", value: "#10482", copy: "10482" },
		{ term: "Total", value: "$1,284.00", hint: "Paid by card" },
		{ term: "Placed", value: "Nov 30, 2026" },
	],
}))
