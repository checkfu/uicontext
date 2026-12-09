import { Locator } from "effect/ui/testing"
import { DateRangePicker } from "../../../src/native/DateRangePicker.ts"
import { padded } from "../demo.ts"

// open, with the period's last day picked and the comparison on
export default padded(
	(h) => DateRangePicker(h, { props: { label: "Period", value: { start: "2026-03-01", end: "2026-03-14" }, today: "2026-03-14", locale: "en-US", offerCompare: true, compare: true } }),
	(play) => play.fire(Locator.make("Period", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && String(n.props?.["accessibilityLabel"]).startsWith("Period,"))), "press", { x: 0, y: 0 }),
)
