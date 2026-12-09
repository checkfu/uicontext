import { ConversationViewport } from "../../../src/native/ConversationViewport.ts"
import { Prose } from "../../../src/native/Prose.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { scene, styles } from "../demo.ts"

export default scene((h) => ConversationViewport(h, {
	key: "chat",
	props: { label: "Conversation with the agent", latest: "m4" },
	slots: {
		content: h.view.style(styles(themeOf(h)).body).children(
			...[
				"Retries should back off. Can you look at send.ts?",
				"Retries fire at once today. I'll add a backoff that doubles from one second, capped at a minute.",
				"Make the cap configurable.",
				"Done: `retry.maxDelay` in the config, one minute by default. The tests cover the cap and the doubling.",
				"Run the tests once more.",
				"All 318 pass.",
			].map((text, i) => Prose(h, { key: `m${i}`, props: { text, size: "reading" } })),
		),
	},
}))
