import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ProductionEnv } from "../../www/src/examples/env-editor/demo.ts"
import { ToolSettings } from "../../www/src/examples/env-editor/paste.ts"
import { MobileNumber } from "../../www/src/examples/phone-input/demo.ts"
import { SavedPrompt } from "../../www/src/examples/prompt-template/free.ts"
import { EnvEditor } from "../../src/EnvEditor.ts"
import { PromptTemplate } from "../../src/PromptTemplate.ts"
import { find, mount, until } from "./harness.ts"

// Phone input, prompt template and env editor by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const paste = (target: HTMLElement, text: string) => {
	const data = new DataTransfer()
	data.setData("text/plain", text)
	target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
}

it("reads a number typed at home, and moves to the country a pasted code names", async () => {
	const m = mount(MobileNumber, {}, { width: 500 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "input[type=tel]")
	const picker = m.root.querySelector<HTMLSelectElement>("select")!
	expect(picker.value).toBe("GB")
	await userEvent.type(input, "07700 900123")
	await until(() => m.root.textContent?.includes("+447700900123") === true, "the number is handed over without its 0")
	input.blur()
	await until(() => input.value === "7700 900123", "leaving the field spaces it")
	await userEvent.fill(input, "+1 415 555 0142")
	await until(() => picker.value === "US" && input.value === "(415) 555-0142", "a code picks its country")
	expect(m.root.textContent).toContain("+14155550142")
	await userEvent.selectOptions(picker, "CA")
	await until(() => m.root.textContent?.includes("+14155550142") === true && picker.value === "CA", "a country picked keeps the number")
	await userEvent.fill(input, "415")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[type=submit]")!)
	await until(() => input.getAttribute("aria-invalid") === "true", "a short number is marked on submit")
})

it("puts a variable at the cursor and previews it with a sample", async () => {
	const m = mount(SavedPrompt, {}, { width: 700 })
	mounted.push(m)
	const area = await find<HTMLTextAreaElement>(m.root, "textarea")
	await until(() => area.value.startsWith("Summarize {{doc}}"), "the template shows in the field")
	area.focus()
	area.setSelectionRange(0, 0)
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Insert {{audience}}']")!)
	await until(() => area.value.startsWith("{{audience}}Summarize"), "the variable goes where the cursor was")
	await until(() => m.root.textContent?.includes("Used 2 times") === true, "the count follows")
	await userEvent.fill(m.root.querySelector<HTMLInputElement>("input[aria-label='Sample for doc']")!, "the Q3 plan")
	await until(() => m.root.querySelector("[role=region]")?.textContent?.includes("Summarize the Q3 plan") === true, "the preview fills it in")
})

it("splits a pasted .env file into rows and marks a bad name", async () => {
	const m = mount(ToolSettings, {}, { width: 700 })
	mounted.push(m)
	const key = await find<HTMLInputElement>(m.root, "input[data-env-key]")
	key.focus()
	paste(key, "# settings\nexport GITHUB_TOKEN=\"ghp_x\"\nMAX_RESULTS=25\nALLOWED-ORIGINS=*")
	await until(() => m.root.querySelectorAll("input[data-env-key]").length === 3, "one row a line")
	expect(m.root.textContent).toContain("3 variables · 1 secret")
	expect(m.root.querySelectorAll("input[type=password]")).toHaveLength(1)
	expect(m.root.textContent).toContain("Use letters, digits and _ only")
	const save = [...m.root.querySelectorAll("button")].find((b) => b.textContent === "Save settings")!
	expect(save.disabled).toBe(true)
	const bad = [...m.root.querySelectorAll<HTMLInputElement>("input[data-env-key]")].find((i) => i.value === "ALLOWED-ORIGINS")!
	await userEvent.fill(bad, "ALLOWED_ORIGINS")
	await until(() => !save.disabled, "fixing the name lets it save")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Add variable")!)
	const fresh = await find<HTMLInputElement>(m.root, "input[data-env-key='3']")
	await userEvent.type(fresh, "REGION")
	await until(() => m.root.textContent?.includes("4 variables") === true && document.activeElement === fresh, "a name typed in a new row adds it, and the field keeps focus")
	await userEvent.keyboard("{Tab}eu")
	await until(() => m.root.querySelector<HTMLInputElement>("input[aria-label='Value, REGION']")?.value === "eu", "its value follows")
})

it("shows a secret only while its eye is pressed", async () => {
	const m = mount(ProductionEnv, {}, { width: 700 })
	mounted.push(m)
	const eye = await find<HTMLButtonElement>(m.root, "button[aria-label='Show DATABASE_URL']")
	expect(m.root.querySelectorAll("input[type=password]")).toHaveLength(2)
	await userEvent.click(eye)
	await until(() => m.root.querySelectorAll("input[type=password]").length === 1 && eye.getAttribute("aria-pressed") === "true", "the eye shows it")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Remove LOG_LEVEL']")!)
	await until(() => m.root.textContent?.includes("4 variables · 2 secrets") === true, "remove takes the row away")
})

const Asked = UiSchema.TaggedEnum({ Asked: {} })

// a host that hears each request and keeps the value it had
const Kept = Html.component({ name: "Kept", model: Schema.Struct({ asked: Schema.Number }), message: Asked }).make({
	init: () => ({ asked: 0 }),
	update: { Asked: ($) => $.evolve({ asked: $.model.asked + 1 }) },
	view: (h, model) =>
		h.div.children(
			h.output.children(`asked ${model.asked}`),
			PromptTemplate(h, { props: { label: "Prompt", value: "Hi {{name}}" }, onEmit: { RequestedChange: () => Asked.Asked() } }),
			EnvEditor(h, { props: { label: "Env", value: [{ key: "PORT", value: "80" }] }, onEmit: { RequestedChange: () => Asked.Asked() } }),
		),
})

it("shows the app's prompt and variables when the app keeps them", async () => {
	const m = mount(Kept, {}, { width: 700 })
	mounted.push(m)
	const area = await find<HTMLTextAreaElement>(m.root, "textarea")
	await userEvent.type(area, "!")
	await until(() => m.root.querySelector("output")?.textContent === "asked 1", "the prompt asks")
	await until(() => area.value === "Hi {{name}}", "the prompt shows the app's text")
	const port = m.root.querySelector<HTMLInputElement>("input[aria-label='Value, PORT']")!
	await userEvent.type(port, "8")
	await until(() => m.root.querySelector("output")?.textContent === "asked 2", "the env editor asks")
	await until(() => port.value === "80", "the env editor shows the app's value")
})
