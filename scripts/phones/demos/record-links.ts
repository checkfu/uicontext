import { RecordLinks } from "../../../src/native/RecordLinks.ts"
import { padded } from "../demo.ts"

export default padded((h) => RecordLinks(h, {
	props: {
		id: "ENG-42",
		can: ["attach", "detach"],
		links: [
			{ id: "l1", url: "https://code.example/acme/checkout/pull/311", title: "Round each line before the sum" },
			{ id: "l2", url: "https://www.design.example/file/k2/checkout-totals" },
			{ id: "l3", url: "https://docs.example.com/checkout/rounding", title: "How totals are rounded" },
		],
	},
}))
