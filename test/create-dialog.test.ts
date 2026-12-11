import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CreateDialog as WebCreateDialog, type CreateDialogOptions as WebCreateDialogOptions } from "../src/Dialog.ts"
import { CreateDialog, type CreateDialogOptions } from "../src/native/Dialog.ts"
import { themeSource } from "../src/native/Theme.ts"
import { ssr, textOf } from "./kit-harness.ts"
import { type Accepts, parity, role, run } from "./hosts/native.ts"

// A create dialog as a composer: no heading or labels on screen, a name and a description, and a
// primary button that waits for a name.

parity<Accepts<Omit<CreateDialogOptions<never>, "chips" | "more" | "editor">, Omit<WebCreateDialogOptions<never>, "trigger" | "chips" | "more" | "editor">>>(true)

const Message = UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean }, Typed: { title: Schema.String }, Wrote: { text: Schema.String }, Submitted: {} })
const Model = Schema.Struct({ open: Schema.Boolean, title: Schema.String, text: Schema.String, made: Schema.Array(Schema.String) })

const options = (model: typeof Model.Type) => ({
	open: model.open,
	onOpenChange: (open: boolean) => Message.Toggled({ open }),
	label: "New issue",
	title: model.title,
	titlePlaceholder: "Issue title",
	onTitle: (title: string) => Message.Typed({ title }),
	description: model.text,
	onDescription: (text: string) => Message.Wrote({ text }),
	submitLabel: "Create issue",
	onSubmit: Message.Submitted(),
})

const update = {
	Toggled: ($: any, { open }: { open: boolean }) => $.evolve({ open: () => open }),
	Typed: ($: any, { title }: { title: string }) => $.evolve({ title: () => title }),
	Wrote: ($: any, { text }: { text: string }) => $.evolve({ text: () => text }),
	Submitted: ($: any) => $.evolve({ made: (made: ReadonlyArray<string>) => [...made, $.model.title], open: () => false, title: () => "" }),
}

const Web = Html.component({ name: "NewIssueWeb", model: Model, message: Message }).make({
	init: () => ({ open: true, title: "", text: "", made: [] }),
	update,
	view: (h, model) => WebCreateDialog(h, options(model)),
})

const Phone = Native.component({ name: "NewIssuePhone", model: Model, message: Message, reads: { theme: themeSource } }).make({
	init: () => ({ open: true, title: "", text: "", made: [] }),
	update,
	view: (h, model) => h.view.children(CreateDialog(h, options(model))),
})

const WithEditor = Html.component({ name: "NewIssueEditor", model: Model, message: Message }).make({
	init: () => ({ open: true, title: "Offline mode", text: "", made: [] }),
	update,
	view: (h, model) => WebCreateDialog(h, { ...options(model), onSubmitAndStay: Message.Submitted(), editor: h.div.attrs({ "data-editor-slot": "" }).children("@Ada") }),
})

describe("create dialog", () => {
	it("takes an editor in place of the description box, and offers Mod+Shift+Enter to stay open", async () => {
		const html = await ssr(WithEditor, {})
		expect(html).toContain("data-editor-slot")
		expect(html).not.toContain('placeholder="Add description…"')
		expect(html).toMatch(/title="Create issue \([^)]*\) · Create and keep open \([^)]*\)"/u)
		expect(html).toContain("Meta+Shift+Enter")
	})

	it("shows no heading or labels in the browser, and the button waits for a title", async () => {
		const html = await ssr(Web, {})
		expect(html).toContain('placeholder="Issue title"')
		expect(html).toContain('placeholder="Add description…"')
		expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled[^>]*>/u)
		expect(textOf(html)).not.toContain("Cancel")
	})

	it("creates from the phone's sheet once there's a title", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Phone, {})
			// no title yet: the button waits
			yield* play.expect(Locator.make("waiting", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Create issue" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
			const title = Locator.make("title", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Issue title"))
			yield* play.fire(title, "input", { value: "Offline mode" })
			yield* play.fire(role("button", { name: "Create issue" }), "press", { x: 0, y: 0 })
			expect(play.root.model()?.made).toEqual(["Offline mode"])
			expect(play.root.model()?.open).toBe(false)
		})))
})
