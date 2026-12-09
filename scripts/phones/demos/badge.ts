import { Badge } from "../../../src/native/Badge.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h) => Badge(h, { label: "Paid", tone: "success", dot: true }),
	(h) => Badge(h, { label: "Beta", emphasis: "solid" }),
	(h) => Badge(h, { label: "Overdue", tone: "danger" }),
	(h) => Badge(h, { label: "Draft" }),
))
