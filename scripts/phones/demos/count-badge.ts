import { CountBadge, CountOverlay } from "../../../src/native/CountBadge.ts"
import { Icon } from "../../../src/native/Icon.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h) => CountBadge(h, { count: 3, noun: "message" }),
	(h) => CountBadge(h, { count: 120, noun: "notification" }),
	(h) => CountOverlay(h, { dot: true, label: "New activity" }, Icon(h, "bell", 22)),
))
