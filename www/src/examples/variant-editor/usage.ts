import type { Html } from "effect/ui/html"
import { VariantEditor, type VariantSet } from "../../../../src/VariantEditor.ts"

export const Variants = <M>(h: Html.H<M>, value: VariantSet, price: number, changed: (value: VariantSet) => M) =>
	VariantEditor(h, {
		props: { label: "Variants", value, price },
		onEmit: { RequestedChange: ({ value }) => changed(value) },
	})
