import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Call } from "../src/native/Call.ts"
import { themeSource } from "../src/native/Theme.ts"
import { run } from "./hosts/native.ts"

// A call opened full screen on a phone: clear of the status bar, and the faces scroll between the
// title and the controls when more people join than fit.

const people = ["Mira Patel", "Dana Ruiz", "Priya Nair", "Maya Chen", "Theo Grant", "Ben Okafor", "Sam Lee", "Lena Fischer"]
	.map((name, i) => ({ id: `p${i}`, name }))

const Phone = Native.component({ name: "Phone", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } })
	.make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.view.children(Call(h, {
			props: { layout: "stage", title: "#design-crit", noun: "huddle", now: "2026-12-09T10:04:00Z", startedAt: "2026-12-09T10:00:00Z", participants: people, muted: false, video: false, sharing: false, problem: "Camera access is off for this app." },
		})),
	})

const path = (root: Locator.Node, want: (n: Locator.Node) => boolean): ReadonlyArray<Locator.Node> | null => {
	if (want(root)) return [root]
	for (const child of root.children ?? []) {
		const found = path(child, want)
		if (found !== null) return [root, ...found]
	}
	return null
}

describe("call stage on a phone", () => {
	it("sits inside the safe area, with the faces in a scroll and the controls outside it", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Phone, {})
			yield* play.expect(Locator.testId("call-stage")).toExist()
			const tags = (testID: string) => (path(play.root.container as Locator.Node, (n) => n.props?.["testID"] === testID) ?? []).map((n) => n.tag)
			expect(tags("call-stage")).toContain("safeArea")
			const face = path(play.root.container as Locator.Node, (n) => n.props?.["accessibilityLabel"] === "Lena Fischer") ?? []
			expect(face.map((n) => n.tag)).toContain("scroll")
			expect(tags("call-leave")).not.toContain("scroll")
			expect(tags("call-problem")).not.toContain("scroll")
		})))
})
