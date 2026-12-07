import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { RecordChartConfig } from "../../../../src/domain/RecordChartConfig.ts"
import type { Item, Property } from "../../../../src/domain/Record.ts"
import { RecordChart } from "../../../../src/RecordChart.ts"
import { only } from "../../../../src/Emit.ts"
import { germanLabel, worstActors } from "../_shared/worst-data.ts"

// 10,000 records over twelve stages named in long words, Arabic, Chinese, one letter and emoji;
// owners with the longest names; amounts into the billions, some missing.

const stages = [germanLabel, "Qualified after the second discovery call with procurement", "عرض السعر", "提案", "x", "🧾", "Won", "Lost", "On hold", "Legal review", "Security review", "Renewal"]

const properties: ReadonlyArray<Property> = [
	{ key: "stage", label: "Stage of the deal in the sales process", kind: "select", options: stages.map((label, i) => ({ value: `s${i}`, label })) },
	{ key: "owner", label: "Owner", kind: "person", options: worstActors.map((a) => ({ value: a.id, label: a.name })) },
	{ key: "amount", label: "Amount", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
]

const items: ReadonlyArray<Item> = Array.from({ length: 10_000 }, (_, i) => ({
	id: `d${i}`,
	title: `Deal ${i}`,
	values: {
		stage: i % 13 === 0 ? null : `s${(i * 7) % stages.length}`,
		owner: i % 11 === 0 ? null : (worstActors[i % worstActors.length]?.id ?? null),
		amount: i % 17 === 0 ? null : ((i * 7919) % 1_000) * 1_000_000,
	},
}))

const Message = UiSchema.TaggedEnum({ ChangedChart: { config: RecordChartConfig } })

export const WorstChart = Html.component({
	name: "WorstRecordChart",
	model: Schema.Struct({ config: RecordChartConfig }),
	message: Message,
}).make({
	init: () => ({ config: { kind: "hbar", groupBy: "stage", stackBy: "owner", aggregate: "sum", field: "amount" } }),
	update: { ChangedChart: ($, { config }) => $.evolve({ config }) },
	view: (h, model) =>
		RecordChart(h, {
			props: { label: "Pipeline by stage", properties, items, config: model.config },
			onEmit: only({ RequestedConfig: ({ config }) => Message.ChangedChart({ config }) }),
		}),
})

export const example = { title: "Worst case" }
