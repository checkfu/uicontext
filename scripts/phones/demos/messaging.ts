import { Bubble, BubbleGroup, ThreadEvent, TimeDivider } from "../../../src/native/Messaging.ts"
import { noop, screen } from "../demo.ts"

export default screen(
	(h) => TimeDivider(h, "Today, 2:41 PM"),
	(h) => BubbleGroup(h, { children: [Bubble(h, { text: "Can @Scout sort the queue?", mentions: ["Scout"] })] }),
	(h) => ThreadEvent(h, { text: "Created routine", subject: "Morning briefing", icon: "routine", onSelect: noop }),
	(h) => BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Thanks, on it." })] }),
)
