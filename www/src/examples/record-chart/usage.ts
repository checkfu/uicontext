import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { RecordChart } from "../../../../src/RecordChart.ts"
import { RecordChartConfig } from "../../../../src/domain/RecordChartConfig.ts"
import type { Item, Property } from "../../../../src/domain/Record.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ ChangedChart: { config: RecordChartConfig } })

// keep the settings on the view, so the chart opens the same way next time
export const DealsChart = (h: Html.H<typeof Message.Type>, deals: ReadonlyArray<Item>, properties: ReadonlyArray<Property>, config: RecordChartConfig | undefined) =>
	RecordChart(h, {
		props: { label: "Deals by stage", properties, items: deals, ...(config === undefined ? {} : { config }) },
		onEmit: only({ RequestedConfig: ({ config }) => Message.ChangedChart({ config }) }),
	})
