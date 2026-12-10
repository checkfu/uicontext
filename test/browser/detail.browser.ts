import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { Ring } from "../../src/Glyph.ts"
import { Detail } from "../../src/Detail.ts"
import { type Property, Value } from "../../src/Property.ts"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { color } from "../../src/tokens.stylex.ts"
import { mount } from "./harness.ts"

const done = { _tag: "Ring", color: color.done, progress: 1, mark: "check", label: "Done" } as const
const status: Property = {
	key: "status",
	label: "Status",
	kind: "select",
	options: [
		{ value: "backlog", label: "Backlog" },
		{
			value: "progress",
			label: "In Progress",
			glyph: { _tag: "Ring", color: color.caution, progress: 0.5, label: "In Progress" },
		},
		{ value: "done", label: "Done", glyph: done },
	],
}
const Host = Html.component({
	name: "DetailStatusHost",
	props: Schema.Struct({ appearance: Schema.Literals(["light", "dark"]) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs(sx(scheme[h.props.appearance])).children(
			Ring(h, done),
			Detail(h, {
				props: {
					record: { id: "issue", title: "Fix the export", values: { status: "backlog" } },
					fields: [status],
				},
				onEmit: {
					RequestedNewChoice: () => undefined,
					RequestedOpen: () => undefined,
					RequestedEdit: () => undefined,
					RequestedAction: () => undefined,
				},
			}),
		),
})

const priority: Property = { key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }] }
const Wide = Html.component({ name: "DetailWideHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Detail(h, {
			props: { record: { id: "issue", title: "Fix the export", values: { status: "backlog", priority: "high" } }, fields: [status, priority] },
			onEmit: { RequestedNewChoice: () => undefined, RequestedOpen: () => undefined, RequestedEdit: () => undefined, RequestedAction: () => undefined },
		}),
})

it("on a phone the title comes first, then the properties, then the body", async () => {
	const { root, dispose } = mount(Wide, {}, { width: 390 })
	try {
		await expect.element(page.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible()
		const title = root.querySelector("h1")!
		const aside = root.querySelector("aside")!
		expect(title.getBoundingClientRect().bottom).toBeLessThanOrEqual(aside.getBoundingClientRect().top)
		expect(aside.getBoundingClientRect().width).toBeGreaterThan(380)
	} finally {
		await dispose()
	}
})

it("wrapped under the body on a tablet-wide frame, the properties span the row in two columns", async () => {
	const { root, dispose } = mount(Wide, {}, { width: 700 })
	try {
		await expect.element(page.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible()
		const aside = root.querySelector("aside")!
		const groups = [...aside.querySelectorAll<HTMLElement>('[role="group"]')]
		expect(aside.getBoundingClientRect().width).toBeGreaterThan(650)
		expect(groups[0]!.getBoundingClientRect().top).toBe(groups[1]!.getBoundingClientRect().top)
	} finally {
		await dispose()
	}
})

it.each(["light", "dark"] as const)("uses the visible status labels as the menu names in %s mode", async (appearance) => {
	const { dispose } = mount(Host, { appearance })
	try {
		await expect.element(page.getByRole("img", { name: "Done", exact: true })).toBeVisible()
		await page.getByRole("button", { name: "Status: Backlog", exact: true }).click()
		const doneOption = page.getByRole("menuitem", { name: "Done", exact: true })
		const progressOption = page.getByRole("menuitem", { name: "In Progress", exact: true })
		await expect.element(doneOption).toBeVisible()
		await expect.element(progressOption).toBeVisible()
		await expect.element(doneOption.element().querySelector("svg")).toBeVisible()
		await expect.element(progressOption.element().querySelector("svg")).toBeVisible()
		const current = page.getByRole("menuitem", { name: "Backlog", exact: true })
		await expect.element(current).toHaveAttribute("aria-current", "true")
	} finally {
		await dispose()
	}
})

const EditMessage = UiSchema.TaggedEnum({ Edited: { request: Schema.String, key: Schema.String, value: Value } })
const Editable = Html.component({
	name: "DetailUndoHost",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Value), outcomes: Schema.Array(Outcome) }),
	message: EditMessage,
}).make({
	init: () => ({ values: { status: "backlog" }, outcomes: [] }),
	update: {
		Edited: ($, { request, key, value }) =>
			$.evolve({ values: (v) => ({ ...v, [key]: value }), outcomes: (o) => [...o, { _tag: "Accepted", request }] }),
	},
	view: (h, model) =>
		Detail(h, {
			props: { record: { id: "issue", title: "Fix the export", values: model.values }, fields: [status], outcomes: model.outcomes },
			onEmit: {
				RequestedNewChoice: () => undefined,
				RequestedOpen: () => undefined,
				RequestedEdit: ({ request, key, value }) => EditMessage.Edited({ request, key, value }),
				RequestedAction: () => undefined,
			},
		}),
})

it("Mod+Z takes back the last edit and Mod+Shift+Z puts it back", async () => {
	const { dispose } = mount(Editable, {})
	try {
		await page.getByRole("button", { name: "Status: Backlog", exact: true }).click()
		await page.getByRole("menuitem", { name: "Done", exact: true }).click()
		const done = page.getByRole("button", { name: "Status: Done", exact: true })
		await expect.element(done).toHaveFocus()
		await userEvent.keyboard("{Control>}z{/Control}")
		await expect.element(page.getByRole("button", { name: "Status: Backlog", exact: true })).toBeVisible()
		await expect.element(page.getByText("Undid the change to Status")).toBeInTheDocument()
		await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}")
		await expect.element(done).toBeVisible()
	} finally {
		await dispose()
	}
})
