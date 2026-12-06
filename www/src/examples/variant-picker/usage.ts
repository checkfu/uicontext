import type { Html } from "effect/ui/html"
import type { VariantSet } from "../../../../src/VariantEditor.ts"
import { type Picks, VariantPicker } from "../../../../src/VariantPicker.ts"

export const Options = <M>(h: Html.H<M>, value: VariantSet, picked: Picks, onPick: (picked: Picks) => M) =>
	VariantPicker(h, { id: "product", value, picked, onPick, swatches: { Black: "#18181b", Sand: "#d6c7a1" } })
