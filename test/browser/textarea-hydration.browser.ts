import { Html, HtmlHydrate, HtmlServer } from "effect/ui/html"
import { Effect, Fiber, Schema } from "effect"
import { expect, it } from "vitest"
import { ShowText } from "../../src/ShowText.ts"
import { until, frames } from "./harness.ts"

// A textarea with a starting value, drawn on the server and then hydrated, still shows its text.
// Hydration drops the server's text node, so without ShowText the field comes up empty.

const text = "Answer billing questions for {Customer} using the help center."

const Page = Html.component({ name: "TextareaHydrationPage", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) => h.div.children(h.textarea.attrs({ "aria-label": "Instructions" }).value(text).onMount(ShowText({ value: text }))),
})

it("keeps a server-drawn textarea's text after hydration", async () => {
	const rendered = await Effect.runPromise(HtmlServer.renderToHtml(Page, {}))
	const root = document.createElement("div")
	root.innerHTML = rendered.html
	document.body.append(root)
	const fiber = HtmlHydrate.hydrateEffect(Page, {}, root, rendered.state).pipe(Effect.andThen(Effect.never), Effect.scoped, Effect.runFork)
	try {
		const field = root.querySelector("textarea")!
		await until(() => field.childNodes.length === 0, "hydration took over the field")
		await frames()
		expect(field.value).toBe(text)
	} finally {
		await Effect.runPromise(Fiber.interrupt(fiber))
		root.remove()
	}
})
