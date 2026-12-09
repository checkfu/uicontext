import { Bubble, BubbleGroup } from "../../../src/native/Messaging.ts"
import { Receipt, SeenBy } from "../../../src/native/ReadReceipts.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Sent the draft." })] }),
	(h) => Receipt(h, { status: "read", at: "2026-12-04T14:41:00Z", locale: "en-US", timeZone: "UTC" }),
	(h) => SeenBy(h, { people: [{ id: "maya", name: "Maya" }, { id: "tom", name: "Tom" }, { id: "ana", name: "Ana" }, { id: "li", name: "Li" }], locale: "en" }),
)
