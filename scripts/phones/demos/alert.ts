import { Callout } from "../../../src/native/Callout.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => Callout(h, { tone: "danger", title: "Payment failed", href: "/billing", linkLabel: "Update payment" }, "The card was declined."),
	(h) => Callout(h, {}, "Only admins can change this."),
)
