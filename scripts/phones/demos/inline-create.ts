import { InlineCreate } from "../../../src/native/InlineCreate.ts"
import { padded } from "../demo.ts"

export default padded((h) => InlineCreate(h, {
	props: {
		id: "trip",
		label: "Add item",
		placeholder: "Item to pack",
		open: true,
		fields: [
			{ key: "bag", label: "Bag", kind: "select", options: [{ value: "pack", label: "Backpack" }, { value: "duffel", label: "Duffel" }] },
			{ key: "carrier", label: "Carrier", kind: "person", empty: "Anyone", options: [{ value: "noa", label: "Noa" }, { value: "sam", label: "Sam" }] },
		],
		values: { bag: "pack" },
	},
}))
