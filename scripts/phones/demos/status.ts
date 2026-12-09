import { StatusBadge } from "../../../src/native/StatusBadge.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h) => StatusBadge(h, { label: "Running", tone: "success" }),
	(h) => StatusBadge(h, { label: "Queued", tone: "info" }),
	(h) => StatusBadge(h, { label: "Failed", tone: "danger" }),
))
