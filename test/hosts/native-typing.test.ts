import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, it } from "vitest"
import { Channel } from "../../src/native/Channel.ts"
import { run } from "./native.ts"

// Who's typing, on a phone: one, two, and three at once, the third as "2 others".

const person = (id: string, name: string) => ({ id, name, kind: "person" as const })
const messages = [{ id: "m1", actor: person("alan", "Alan Turing"), at: "2026-06-01T10:00:00.000Z", body: "Morning" }]

describe("typing on native", () => {
	it("names one or two people, and counts the others past the first", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, { label: "#ops", me: "ada", messages, typing: [person("ben", "Ben Okafor"), person("mira", "Mira Patel"), person("dana", "Dana Ruiz")] })
				yield* play.expect(Locator.text("Ben Okafor and 2 others are typing…")).toExist()
				play.root.setProps({ label: "#ops", me: "ada", messages, typing: [person("ben", "Ben Okafor"), person("mira", "Mira Patel")] })
				yield* play.expect(Locator.text("Ben Okafor and Mira Patel are typing…")).toExist()
			}),
		))
})
