import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { type Viewer, viewingNow } from "../src/domain/Viewers.ts"
import { ViewingNow as NativeViewingNow } from "../src/native/ViewingNow.ts"
import { themeSource } from "../src/native/Theme.ts"
import { textOf } from "./kit-harness.ts"
import { run } from "./hosts/native.ts"
import { Html, HtmlServer } from "effect/ui/html"
import { ViewingNow } from "../src/ViewingNow.ts"

// Viewing now: who else is here, those changing the page first, and nothing at all when alone.

const ana: Viewer = { id: "ana", name: "Ana Lima" }
const bo: Viewer = { id: "bo", name: "Bo Chen", doing: "replying" }
const many: ReadonlyArray<Viewer> = ["Ana", "Bo", "Cy", "Di", "Eli"].map((name) => ({ id: name, name }))

const Web = Html.component({ name: "Web", props: Schema.Struct({ viewers: Schema.Array(Schema.Any) }), model: Schema.Struct({}), message: Schema.Never })
	.make({ init: () => ({}), update: ($) => $.model, view: (h) => h.div.children(ViewingNow(h, { viewers: h.props.viewers as ReadonlyArray<Viewer> })) })
const web = (viewers: ReadonlyArray<Viewer>) => Effect.runPromise(HtmlServer.renderToHtml(Web, { viewers })).then((r) => textOf(r.html))

const Phone = Native.component({ name: "Phone", props: Schema.Struct({ viewers: Schema.Array(Schema.Any) }), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } })
	.make({ init: () => ({}), update: ($) => $.model, view: (h) => h.view.children(NativeViewingNow(h, { viewers: h.props.viewers as ReadonlyArray<Viewer> })) })

describe("viewing now", () => {
	it("someone changing the page comes first", () => {
		expect(viewingNow([ana, bo])).toMatchObject({ doing: "replying", names: ["Bo Chen"], faces: [bo, ana] })
		expect(viewingNow([ana])).toMatchObject({ doing: "viewing", names: ["Ana Lima"] })
	})

	it("the browser says who, counting past two", async () => {
		expect(await web([ana])).toBe("Ana Lima is viewing")
		expect(await web([ana, bo])).toBe("Bo Chen is replying")
		expect(await web(many)).toContain("Ana, Bo, and 3 others are viewing")
		expect(await web([])).toBe("")
	})

	it("a phone reads the same words once", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Phone, { viewers: [ana, { ...ana, id: "cy", name: "Cy Park" }] })
			yield* play.expect(Locator.testId("viewing-now")).toExist()
			const node = play.root.get(Locator.testId("viewing-now")) as { readonly props?: Record<string, unknown> }
			expect(node.props?.["accessibilityLabel"]).toBe("Ana Lima and Cy Park are viewing")
		})))
})
