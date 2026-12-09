import { RecordChart } from "../../../src/native/RecordChart.ts"
import { fields, issues, padded } from "../demo.ts"

export default padded((h) => RecordChart(h, {
	props: { label: "Points by status", properties: fields, items: issues, config: { kind: "bar", groupBy: "status", stackBy: "labels", aggregate: "sum", field: "points" } },
}))
