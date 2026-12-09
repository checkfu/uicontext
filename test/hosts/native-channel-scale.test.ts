import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { ChannelMessage } from "../../src/Channel.core.ts"
import { Channel } from "../../src/native/Channel.ts"
import { run } from "./native.ts"

// A long history on a phone: the list draws a screenful, and only what it draws is built.

const messages = (n: number): ReadonlyArray<ChannelMessage> =>
	Array.from({ length: n }, (_, i) => ({
		id: `m${i}`,
		actor: { id: i % 3 === 0 ? "ada" : "alan", name: i % 3 === 0 ? "Ada Lovelace" : "Alan Turing", kind: "person" as const },
		at: new Date(Date.UTC(2026, 5, 1) + i * 240_000).toISOString(),
		body: i % 7 === 0 ? "Here's the plan:\n\n1. Dual-write\n2. Backfill\n3. Switch reads" : `Message ${i}, with a few words in it.`,
		...(i % 11 === 0 ? { reactions: [{ emoji: "👍", count: 2, mine: false }] } : {}),
	}))

describe("channel on native at scale", () => {
	it("opens 20,000 messages at the newest, building only the rows it draws", () =>
		run(
			Effect.gen(function* () {
				const started = performance.now()
				const play = yield* Play.make(Channel, { label: "#firehose", messages: messages(20_000), me: "ada" })
				yield* play.expect(Locator.text("Message 19998, with a few words in it.")).toExist()
				// built whole, all 20,000 rows took over five seconds here
				expect(performance.now() - started).toBeLessThan(2_000)
				expect(Locator.elements(play.root.container).filter((n) => typeof n.props?.testID === "string" && n.props.testID.startsWith("message-")).length).toBeLessThan(60)
			}),
		))
})
