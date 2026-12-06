import { Component, Query, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { FormField, Input } from "../../src/FormControls.ts"
import { fieldId, make } from "../../src/forms/Form.ts"
import { CreateWorkspaceForm } from "../../www/src/examples/form/demo.ts"
import { WorkspaceSettingsPage } from "../../www/src/examples/form-layout/demo.ts"
import { OnboardingWizard } from "../../www/src/examples/form-wizard/demo.ts"
import { InviteTeammates } from "../../www/src/examples/repeating-fields/demo.ts"
import { find, mount, until } from "./harness.ts"

// Forms by real input: keys, clicks and focus, asserting what the page then shows and says.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const text = (root: ParentNode, selector: string) => root.querySelector(selector)?.textContent ?? ""
const active = () => document.activeElement as HTMLElement | null

it("an empty submit moves focus to the first field, lists what to fix, and ties each error to its field", async () => {
	const m = mount(CreateWorkspaceForm, {}, { width: 520, height: 900 })
	mounted.push(m)
	const name = await find<HTMLInputElement>(m.root, "#create-name")
	await userEvent.click(name)
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.querySelector("[role=alert]") !== null, "the summary shows")
	expect(active()?.id).toBe("create-name")
	expect(name.getAttribute("aria-invalid")).toBe("true")
	expect(name.getAttribute("aria-describedby")).toBe("create-name-error")
	expect(text(m.root, "#create-name-error")).toBe("Name your workspace")
	const links = [...m.root.querySelectorAll<HTMLAnchorElement>("[role=alert] a")]
	expect(links.map((a) => a.textContent)).toEqual([
		"Workspace name: Name your workspace",
		"Workspace URL: Choose a URL for the workspace",
		"Data region: Choose where your data is kept",
	])
	// a summary link focuses its field
	await userEvent.click(links[2]!)
	expect(active()?.getAttribute("role")).toBe("radio")
})

it("the URL follows the name, is checked while typing, and the server's refusal lands on it", async () => {
	const m = mount(CreateWorkspaceForm, {}, { width: 520, height: 900 })
	mounted.push(m)
	const name = await find<HTMLInputElement>(m.root, "#create-name")
	const slug = await find<HTMLInputElement>(m.root, "#create-slug")
	await userEvent.click(name)
	await userEvent.keyboard("Acme")
	await until(() => slug.value === "acme", "the URL follows the name")
	await until(() => text(m.root, "#create-slug-error") === "acme is taken. Try acme-team or acme-hq.", "the check finds it taken")
	expect(slug.getAttribute("aria-invalid")).toBe("true")
	await userEvent.keyboard(" Design")
	await until(() => text(m.root, "#create-slug-error") === "Checking…", "a new value is checked again")
	await until(() => text(m.root, "#create-slug-error") === "app.northpeak.dev/acme-design is free", "and found free")
	expect(slug.getAttribute("aria-invalid")).toBeNull()
	await userEvent.click(m.root.querySelector<HTMLElement>("[role=radio]")!)
	const submit = m.root.querySelector<HTMLButtonElement>("button[type=submit]")!
	// "Creating…" lasts as long as the fake server's answer; note every label it shows, so a busy
	// machine that looks late still sees it
	const labels = new Set<string>()
	const watch = new MutationObserver(() => labels.add(submit.textContent ?? ""))
	watch.observe(submit, { childList: true, subtree: true, characterData: true })
	await userEvent.click(submit)
	await until(() => labels.has("Creating…"), "the submit is on its way")
	watch.disconnect()
	await until(() => text(m.root, "#create-slug-error") === "Someone took this URL a moment ago. Try another.", "the server refuses the URL")
	await until(() => active()?.id === "create-slug", "focus goes to the refused field")
})

// a check that answers only when the test says so, and counts the answers it never gave
let started = 0
let interrupted = 0
let release = () => {}
let answered = Promise.resolve()
class SlowCheck extends Query.Service<SlowCheck>()("test/SlowCheck", { args: { slug: Schema.String }, success: Schema.Boolean, staleTime: "1 minute" }) {
	static readonly layer = this.toLayer(() =>
		Effect.sync(() => started++).pipe(
			Effect.andThen(Effect.promise(() => answered)),
			Effect.as(false),
			Effect.onInterrupt(() => Effect.sync(() => interrupted++)),
		))
}
const Slug = make(Schema.Struct({ slug: Schema.String.check(Schema.isMinLength(2)) }))
const SlowMessage = UiSchema.TaggedEnum({ Typed: { value: Schema.String } })
const SlowForm = Html.component({
	name: "SlowForm",
	model: Schema.Struct({ form: Slug.State }),
	message: SlowMessage,
	queries: { taken: { query: SlowCheck, args: ({ model }) => (Slug.passes(model.form, "slug") ? { slug: model.form.values.slug } : undefined) } },
}).make({
	init: () => ({ form: Slug.init({ slug: "" }) }),
	update: { Typed: ($, { value }) => $.evolve({ form: (form) => Slug.change(form, "slug", value) }) },
	view: (h, model) => {
		const field = Slug.validate(model.form, { slug: AsyncResult.map(h.queries.taken, (t) => (t ? ["Taken"] : [])) }).field("slug")
		return h.div.children(
			h.input.attrs({ id: fieldId("slow", "slug") }).value(model.form.values.slug).on("input", ({ value }) => SlowMessage.Typed({ value })),
			h.p.attrs({ id: "slow-status" }).children(field.checking ? "Checking…" : field.checked ? "Free" : ""),
		)
	},
}).pipe(Component.provide(SlowCheck.layer))

it("a newer keystroke interrupts the check still running for the older value", async () => {
	started = 0
	interrupted = 0
	answered = new Promise<void>((resolve) => {
		release = resolve
	})
	const m = mount(SlowForm, {}, { width: 400, height: 200 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "#slow-slug")
	await userEvent.click(input)
	await userEvent.keyboard("ab")
	await until(() => started === 1, "the first check starts")
	await userEvent.keyboard("c")
	await until(() => started === 2 && interrupted === 1, "the newer value's check replaces the older one")
	expect(text(m.root, "#slow-status")).toBe("Checking…")
	release()
	await until(() => text(m.root, "#slow-status") === "Free", "the last value is answered")
	expect(started).toBe(2)
	expect(interrupted).toBe(1)
})

it("invites: Add focuses the new row, arrows reorder by the handle, Remove hands focus on, a duplicate is caught", async () => {
	const m = mount(InviteTeammates, {}, { width: 640, height: 700 })
	mounted.push(m)
	const add = await find<HTMLButtonElement>(m.root, "[data-rows-add]")
	await userEvent.click(add)
	await until(() => active()?.getAttribute("aria-label") === "Email, teammate 3", "the new row's email takes focus")
	await userEvent.keyboard("Maya@Northwind.example")
	await userEvent.tab()
	await until(() => text(m.root, "#invite-invites-r3-email-error") === "This address is already in the list", "the duplicate is caught on leaving")
	const handle = m.root.querySelector<HTMLButtonElement>("[data-row-handle='r3']")!
	handle.focus()
	await userEvent.keyboard("{ArrowUp}{ArrowUp}")
	const emails = () => [...m.root.querySelectorAll<HTMLInputElement>("input[type=email]")].map((i) => i.value)
	await until(() => emails()[0] === "Maya@Northwind.example", "the row moved to the top")
	expect(active()?.getAttribute("data-row-handle")).toBe("r3")
	expect(text(m.root, "[data-rows-live]")).toBe("Moved teammate 2 to position 1 of 3")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("[data-row-remove='r3']")!)
	await until(() => emails().length === 2, "the row is gone")
	expect(active()?.tagName).toBe("INPUT")
	expect(m.root.querySelector("[data-row-remove]")?.hasAttribute("disabled")).toBe(false)
})

it("settings: the save bar counts changes, a link with changes unsaved asks first, and Discard restores", async () => {
	const m = mount(WorkspaceSettingsPage, {}, { width: 900, height: 800 })
	mounted.push(m)
	const name = await find<HTMLInputElement>(m.root, "#settings-name")
	expect(m.root.querySelector("[role=region][aria-label='Unsaved changes']")).toBeNull()
	await userEvent.clear(name)
	await userEvent.type(name, "Northwind")
	await until(() => m.root.querySelector("[role=region][aria-label='Unsaved changes']")?.textContent?.includes("Unsaved changes") === true, "the bar rises")
	await userEvent.click(m.root.querySelector<HTMLAnchorElement>("nav a[href='#/settings/members']")!)
	await until(() => document.querySelector("[role=alertdialog]") !== null && document.getElementById(document.querySelector("[role=alertdialog]")?.getAttribute("aria-labelledby") ?? "")?.textContent === "Discard unsaved changes?", "leaving asks first")
	await userEvent.keyboard("{Escape}")
	await until(() => m.root.querySelector("#settings-name") !== null && name.value === "Northwind", "Escape keeps editing")
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Discard")!)
	await until(() => name.value === "Northwind Freight", "Discard puts the saved name back")
	expect(m.root.querySelector("[role=region][aria-label='Unsaved changes']")).toBeNull()
})

it("onboarding: Continue checks only this step, Skip goes to the review, and a remount picks up the draft", async () => {
	localStorage.removeItem("uicontext:draft:onboarding-example")
	const m = mount(OnboardingWizard, {}, { width: 640, height: 800 })
	mounted.push(m)
	const workspace = await find<HTMLInputElement>(m.root, "#onboarding-workspace")
	await userEvent.click(workspace)
	await userEvent.keyboard("{Enter}")
	await until(() => text(m.root, "#onboarding-workspace-error") === "Name your workspace", "the step's own errors show")
	expect(m.root.querySelector("#onboarding-name")).toBeNull()
	await userEvent.keyboard("Northwind")
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("#onboarding-size")!, "2-10")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[type=submit]")!)
	await until(() => text(m.root, "#onboarding-step-title") === "About you", "on to the next step")
	expect(active()?.id).toBe("onboarding-step-title")
	await userEvent.type(m.root.querySelector<HTMLInputElement>("#onboarding-name")!, "Maya Chen")
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("#onboarding-role")!, "design")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[type=submit]")!)
	await until(() => text(m.root, "#onboarding-step-title") === "Invite teammates", "on to the invites")
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Skip for now")!)
	await until(() => text(m.root, "#onboarding-step-title") === "Review", "skipped to the review")
	expect(m.root.textContent).toContain("Skipped")
	expect(m.root.querySelector("button[type=submit]")?.textContent).toBe("Create workspace")
	await m.dispose()
	mounted.splice(0)
	const again = mount(OnboardingWizard, {}, { width: 640, height: 800 })
	mounted.push(again)
	await until(() => text(again.root, "#onboarding-step-title") === "Review" && (again.root.textContent ?? "").includes("Picked up where you left off."), "the draft is picked up")
	localStorage.removeItem("uicontext:draft:onboarding-example")
})

// Leaving a field for Save shows its error on blur. The error must not push Save away mid-press, or
// the press lands beside the button and the form never submits.
const Pressed = make(Schema.Struct({ name: Schema.Trim.check(Schema.isNonEmpty({ message: "Name the plant" })) }))
const PressedMessage = UiSchema.TaggedEnum({ Typed: { value: Schema.String }, Blurred: {}, Submitted: {} })
const PressedForm = Html.component({
	name: "PressedForm",
	model: Schema.Struct({ form: Pressed.State, submits: Schema.Number }),
	message: PressedMessage,
}).make({
	init: () => ({ form: Pressed.init({ name: "" }), submits: 0 }),
	update: {
		Typed: ($, { value }) => $.evolve({ form: (form) => Pressed.change(form, "name", value) }),
		Blurred: ($) => $.evolve({ form: (form) => Pressed.blur(form, "name") }),
		Submitted: ($) => $.evolve({ form: (form) => Pressed.submit(form), submits: (n) => n + 1 }),
	},
	view: (h, { form, submits }) => {
		const name = Pressed.validate(form).field("name")
		return h.form.attrs({ novalidate: "", "data-submits": String(submits) }).on("submit", PressedMessage.Submitted()).children(
			FormField(h, { id: fieldId("pressed", "name"), label: "Name", required: true, ...(name.error === undefined ? {} : { error: name.error }) }, (attrs) =>
				Input(h, { invalid: name.error !== undefined }).attrs(attrs).value(form.values.name)
					.on("input", ({ value }) => PressedMessage.Typed({ value }))
					.on("blur", PressedMessage.Blurred())),
			h.button.attrs({ type: "submit" }).children("Save"),
		)
	},
})

it("a press on Save that blurs an empty required field still submits", async () => {
	const m = mount(PressedForm, {}, { width: 420, height: 300 })
	mounted.push(m)
	const name = await find<HTMLInputElement>(m.root, "#pressed-name")
	await userEvent.click(name)
	const save = await find<HTMLButtonElement>(m.root, "button[type=submit]")
	const before = save.getBoundingClientRect().top
	await userEvent.click(save)
	await until(() => text(m.root, "#pressed-name-error") === "Name the plant", "the blur shows the error")
	expect(save.getBoundingClientRect().top).toBe(before)
	await until(() => m.root.querySelector("form")?.getAttribute("data-submits") === "1", "the press submits")
})
