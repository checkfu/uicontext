import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { DirectionProvider } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { type TransferItem, TransferList } from "../../../../src/TransferList.ts"
import { germanLabel, longEmail, worstActors } from "../_shared/worst-data.ts"

const styles = stylex.create({ stack: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 44rem)" } })

// 2,000 people with the longest names and emails, one that can't move, a title with nowhere to
// break, German labels, and the same list in Arabic, right to left
const people: ReadonlyArray<TransferItem> = [
	{ id: "owner", label: "Workspace owner (can't be removed)", description: longEmail, disabled: true },
	...worstActors.map((a) => ({ id: a.id, label: a.name, description: longEmail })),
	...Array.from({ length: 2000 }, (_, i) => ({ id: `p${i}`, label: `${germanLabel} ${i + 1}`, description: `person-${i + 1}@example.com` })),
]
const arabic: ReadonlyArray<TransferItem> = [
	{ id: "a1", label: "عرض الطلبات", description: "رؤية الطلبات وتفاصيلها" },
	{ id: "a2", label: "تعديل الطلبات" },
	{ id: "a3", label: "إدارة الفواتير", description: "تغيير الخطة وطريقة الدفع" },
	{ id: "a4", label: "سجل التدقيق" },
]

const Message = UiSchema.TaggedEnum({ Changed: { which: Schema.String, chosen: Schema.Array(Schema.String) } })

export const TransferListWorstCase = Html.component({
	name: "TransferListWorstCase",
	model: Schema.Struct({ team: Schema.Array(Schema.String), ar: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ team: ["owner", "christopher"], ar: ["a1"] }),
	update: { Changed: ($, { which, chosen }) => (which === "ar" ? $.evolve({ ar: chosen }) : $.evolve({ team: chosen })) },
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			TransferList(h, {
				key: "de",
				props: { items: people, chosen: model.team, titles: ["Alle Personen in diesem Arbeitsbereich", "Mitglieder"], id: "worst-team", locale: "de-DE" },
				onEmit: { RequestedChange: ({ chosen }) => Message.Changed({ which: "de", chosen }) },
			}),
			DirectionProvider(h, {
				props: { direction: "rtl" },
				view: () => h.div.attrs({ dir: "rtl", lang: "ar" }).children(
					TransferList(h, {
						key: "ar",
						props: { items: arabic, chosen: model.ar, titles: ["المتاح", "الممنوح"], id: "worst-ar", locale: "ar-EG" },
						onEmit: { RequestedChange: ({ chosen }) => Message.Changed({ which: "ar", chosen }) },
					}),
				),
			}),
		),
})

export const example = { title: "Worst case" }
