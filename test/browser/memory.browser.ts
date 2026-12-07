import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { MemoryViewer } from "../../src/Memory.ts"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { find, mount, spokenName, until } from "./harness.ts"

const Correction = Schema.Struct({
	entry: Schema.String,
	text: Schema.String,
	request: Schema.optional(Schema.String),
	baseRevision: Schema.optional(Schema.String),
})
const Message = UiSchema.TaggedEnum({
	Correction: Correction.fields,
	CompetingEdit: {},
	StaleSuccess: {},
	Refused: {},
	Accepted: {},
	Reset: {},
	NextPage: {},
	PreviousPage: {},
})
const Host = Html.component({
	name: "MemoryOutcomeHost",
	props: Schema.Struct({ appearance: Schema.Literals(["light", "dark"]) }),
	model: Schema.Struct({
		entryText: Schema.String,
		revision: Schema.String,
		corrections: Schema.Array(Correction),
		outcome: Schema.NullOr(Outcome),
		resets: Schema.Number,
		nextPage: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({ entryText: "Original note", revision: "revision-one", corrections: [], outcome: null, resets: 0, nextPage: false }),
	update: {
		Correction: ($, { entry, text, request, baseRevision }) =>
			$.evolve({ corrections: (all) => [...all, { entry, text, request, baseRevision }] }),
		CompetingEdit: ($) => $.evolve({ entryText: "Competing note", revision: "revision-two" }),
		StaleSuccess: ($) =>
			$.evolve({ outcome: { _tag: "Accepted", request: $.model.corrections.at(-2)?.request ?? "old-request" } }),
		Refused: ($) =>
			$.evolve({ outcome: { _tag: "Refused", request: $.model.corrections.at(-1)?.request ?? "", reason: "This memory changed." } }),
		Accepted: ($) => {
			const correction = $.model.corrections.at(-1)
			return correction?.request === undefined
				? $.model
				: $.evolve({
						entryText: correction.text,
						revision: "revision-three",
						outcome: { _tag: "Accepted", request: correction.request },
					})
		},
		Reset: ($) => $.evolve({ resets: (count) => count + 1 }),
		NextPage: ($) => $.evolve({ nextPage: true }),
		PreviousPage: ($) => $.evolve({ nextPage: false }),
	},
	view: (h, model) =>
		h.div.attrs(sx(scheme[h.props.appearance])).children(
			h.button.attrs({ id: "compete", type: "button" }).on("click", Message.CompetingEdit()).children("Compete"),
			h.button.attrs({ id: "stale-success", type: "button" }).on("click", Message.StaleSuccess()).children("Stale success"),
			h.button.attrs({ id: "refuse", type: "button" }).on("click", Message.Refused()).children("Refuse"),
			h.button.attrs({ id: "accept", type: "button" }).on("click", Message.Accepted()).children("Accept"),
			MemoryViewer(h, {
				props: {
					id: "account",
					label: "Saved memories",
					entries: model.nextPage
						? [{ id: "second", text: "Another page", state: "remembered", revision: "second-revision" }]
						: [{ id: "note", text: model.entryText, state: "remembered", revision: model.revision }],
					can: ["correct", "reset"],
					timeZone: "UTC",
					outcome: model.outcome,
					resetScope: { count: 26 },
				},
				onEmit: {
					RequestedCorrect: ({ entry, text, request, baseRevision }) => Message.Correction({ entry, text, request, baseRevision }),
					RequestedForget: () => undefined,
					RequestedApprove: () => undefined,
					RequestedReject: () => undefined,
					RequestedMemory: () => undefined,
					RequestedImport: () => undefined,
					RequestedReset: () => Message.Reset(),
				},
			}),
			h.button.attr("type", "button").on("click", Message.PreviousPage()).children("Previous page"),
			h.button.attr("type", "button").on("click", Message.NextPage()).children("Next page"),
			h.output.attrs({ id: "corrections" }).children(JSON.stringify(model.corrections)),
			h.output.attrs({ id: "resets" }).children(String(model.resets)),
		),
})

const answer = async (root: HTMLElement, selector: string) => (await find<HTMLButtonElement>(root, selector)).click()

it.each(["light", "dark"] as const)("retains the same correction draft on a stale-base refusal in %s", async (appearance) => {
	const { root, dispose } = mount(Host, { appearance })
	try {
		const corrections = await find(root, "#corrections")
		const read = () => JSON.parse(corrections.textContent ?? "[]") as Array<typeof Correction.Type>
		await page.getByRole("button", { name: "Correct: Original note" }).click()
		const draft = await find<HTMLTextAreaElement>(root, "textarea")
		const save = await find<HTMLButtonElement>(root, 'button[type="submit"]')
		await userEvent.fill(draft, "  My unsaved draft  ")
		await answer(root, "#compete")
		await until(() => root.querySelector("textarea") === draft && !save.disabled, "the draft can save after the update")
		save.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => read().length === 1, "the correction was submitted")
		expect(root.querySelector("textarea")).toBe(draft)
		expect(read()[0]).toMatchObject({ text: "My unsaved draft", baseRevision: "revision-one" })
		expect(read()[0]?.request).toBeTypeOf("string")
		expect(document.activeElement).toBe(save)
		await userEvent.keyboard("{Enter}")
		await answer(root, "#stale-success")
		await until(() => spokenName(save) === "Saving…", "an unrelated success keeps this attempt pending")
		expect(read()).toHaveLength(1)
		await answer(root, "#refuse")
		await expect.element(page.getByRole("alert")).toHaveTextContent("This memory changed.")
		expect(root.querySelector("textarea")).toBe(draft)
		expect(document.activeElement).toBe(save)
		expect(draft.value).toBe("  My unsaved draft  ")
		expect(draft.readOnly).toBe(false)

		await page.getByRole("button", { name: "Cancel" }).click()
		await expect.element(page.getByRole("button", { name: "Correct: Competing note" })).toBeVisible()
		expect(read()).toHaveLength(1)
		await page.getByRole("button", { name: "Correct: Competing note" }).click()
		const retryDraft = await find<HTMLTextAreaElement>(root, "textarea")
		await userEvent.fill(retryDraft, "Reviewed correction")
		await page.getByRole("button", { name: "Save", exact: true }).click()
		await until(() => read().length === 2, "the reviewed correction was submitted")
		expect(read()[1]).toMatchObject({ text: "Reviewed correction", baseRevision: "revision-two" })
		expect(read()[1]?.request).not.toBe(read()[0]?.request)
		await answer(root, "#stale-success")
		await expect.element(page.getByRole("button", { name: "Saving…" })).toBeVisible()
		expect(root.querySelector("textarea")).toBe(retryDraft)
		await answer(root, "#accept")
		await expect.element(page.getByRole("button", { name: "Correct: Reviewed correction" })).toBeVisible()
		expect(root.querySelector("textarea")).toBeNull()
	} finally {
		await dispose()
	}
})

it.each(["light", "dark"] as const)("lets the user resume or cancel a correction across pages in %s", async (appearance) => {
	const { root, dispose } = mount(Host, { appearance })
	try {
		const first = page.getByRole("button", { name: "Correct: Original note" })
		const second = page.getByRole("button", { name: "Correct: Another page" })
		const next = page.getByRole("button", { name: "Next page" })
		const previous = page.getByRole("button", { name: "Previous page" })
		const status = page.getByRole("region", { name: "Saved memories" }).getByRole("status")
		const cancel = page.getByRole("button", { name: "Cancel correction" })

		await first.click()
		await userEvent.fill(await find<HTMLTextAreaElement>(root, "textarea"), "Unsent correction")
		await next.click()
		await expect.element(second).toBeDisabled()
		await expect.element(status, { timeout: 2000 }).toHaveTextContent("Return to the original entry to continue editing your draft.")
		await expect.element(cancel).toBeEnabled()
		expect(root.querySelector("textarea")).toBeNull()
		expect(root.textContent).not.toContain("Unsent correction")

		await previous.click()
		const draft = page.getByRole("textbox", { name: "What it should remember" })
		await expect.element(draft).toHaveValue("Unsent correction")
		await expect.element(cancel).not.toBeInTheDocument()
		await next.click()
		const cancelButton = (await cancel.element()) as HTMLButtonElement
		cancelButton.focus()
		await userEvent.keyboard("{Enter}")
		await expect.element(second).toBeEnabled()
		await expect.element(page.getByRole("heading", { name: "Saved memories" })).toHaveFocus()
		expect(root.querySelector("#corrections")?.textContent).toBe("[]")
		await previous.click()
		await expect.element(first).toBeEnabled()
		expect(root.querySelector("textarea")).toBeNull()

		await first.click()
		await userEvent.fill(await find<HTMLTextAreaElement>(root, "textarea"), "Submitted correction")
		await page.getByRole("button", { name: "Save", exact: true }).click()
		await until(() => root.querySelector("#corrections")?.textContent?.includes("Submitted correction") === true, "one write request")
		await next.click()
		await expect.element(status).toHaveTextContent("Saving correction…")
		await expect.element(cancel).toBeDisabled()
		await answer(root, "#refuse")
		await expect.element(cancel).toBeEnabled()
		await previous.click()
		await expect.element(draft).toHaveValue("Submitted correction")
		await expect.element(page.getByRole("alert")).toHaveTextContent("This memory changed.")
	} finally {
		await dispose()
	}
})

it.each(["light", "dark"] as const)("confirms the full reset scope with native keyboard interaction in %s", async (appearance) => {
	const { root, dispose } = mount(Host, { appearance })
	try {
		const action = page.getByRole("button", { name: "Reset memory", exact: true })
		await expect.element(action).toBeVisible()
		const opener = [...root.querySelectorAll("button")].find((button) => spokenName(button) === "Reset memory")
		expect(opener).toBeDefined()
		await action.click()
		const questions = page.getByRole("dialog", { name: "Reset all memory?" })
		await questions.getByRole("button", { name: "Continue" }).click()
		const final = page.getByRole("dialog", { name: /Are you sure/u })
		await expect.element(final.getByText("Removes 26 entries for good.", { exact: true })).toBeVisible()
		await userEvent.keyboard("{Escape}")
		await expect.element(action).toHaveFocus()
		expect(document.activeElement).toBe(opener)
		expect(root.querySelector("#resets")?.textContent).toBe("0")
		await userEvent.keyboard("{Enter}")
		await questions.getByRole("button", { name: "Continue" }).click()
		const commit = final.getByRole("button", { name: "Reset memory" })
		await commit.click()
		await until(() => root.querySelector("#resets")?.textContent === "1", "only the final confirmation emits")
	} finally {
		await dispose()
	}
})
