import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { EnvironmentPicker } from "../../../../src/EnvironmentPicker.ts"
import type { Environment } from "../../../../src/domain/Environment.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A long name on a long repository, a device that's gone, a failed setup, 20 environments; one with nothing set up yet and only New environment.",
}

const many: ReadonlyArray<Environment> = [
	{ id: "long", name: longTitle, repo: `fieldwork/${germanLabel}`, location: "cloud" },
	{ id: "gone", name: "fieldwork/robot", repo: "fieldwork/robot", location: "device", device: "missing" },
	{ id: "failed", name: "fieldwork/payments", repo: "fieldwork/payments", location: "cloud", state: "failed" },
	{ id: "ja", name: "フィールドワーク", repo: "fieldwork/ja", location: "cloud" },
	...Array.from({ length: 16 }, (_, i): Environment => ({ id: `e${i}`, name: `fieldwork/service-${i + 1}`, repo: `fieldwork/service-${i + 1}`, location: "cloud" })),
]

const Message = UiSchema.TaggedEnum({ Picked: { at: Schema.Number, id: Schema.NullOr(Schema.String) }, AskedNew: {} })

const styles = stylex.create({ rows: { display: "grid", gap: space.lg, minWidth: 0 } })

export const Worst = Html.component({
	name: "EnvironmentPickerWorst",
	model: Schema.Struct({ ids: Schema.Array(Schema.NullOr(Schema.String)) }),
	message: Message,
}).make({
	init: () => ({ ids: ["long", null] }),
	update: { Picked: ($, { at, id }) => $.evolve({ ids: $.model.ids.map((x, i) => (i === at ? id : x)) }), AskedNew: ($) => $.model },
	view: (h, model) => h.div.attrs(sx(styles.rows)).children(
		h.div.key("many").children(EnvironmentPicker(h, { key: "many", environments: many, value: model.ids[0] ?? null, allowNone: true, onChange: (id) => Message.Picked({ at: 0, id }) })),
		h.div.key("empty").children(EnvironmentPicker(h, { key: "empty", environments: [], value: model.ids[1] ?? null, onChange: (id) => Message.Picked({ at: 1, id }), onCreate: Message.AskedNew() })),
	),
})
