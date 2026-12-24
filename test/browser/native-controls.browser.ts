import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { NativeControls } from "./NativeControls.ts"
import { find, mount, until } from "./harness.ts"

let cleanup = async () => {}
afterEach(() => cleanup())

it("associates a filter's label and error, and keeps native table semantics after filtering", async () => {
	const { root, dispose } = mount(NativeControls, {}, { width: 480 })
	cleanup = dispose

	const input = await find<HTMLInputElement>(root, "#run-filter-name")
	const label = await find(root, 'label[for="run-filter-name"]')
	await userEvent.click(label)
	expect(document.activeElement).toBe(input)
	expect(input.getAttribute("aria-describedby")).toBe("run-filter-name-description")
	expect(root.querySelector("caption")?.textContent).toBe("Workflow runs")
	expect(root.querySelectorAll('thead th[scope="col"]')).toHaveLength(3)
	expect(root.querySelectorAll('tbody th[scope="row"]')).toHaveLength(3)

	await userEvent.fill(input, "D")
	await userEvent.keyboard("{Enter}")
	await until(() => input.getAttribute("aria-invalid") === "true", "the field exposes its error")
	expect(input.getAttribute("aria-describedby")).toBe("run-filter-name-description run-filter-name-error")
	expect(root.querySelector("#run-filter-name-error")?.textContent).toBe("Enter at least two characters.")

	await userEvent.fill(input, "Daily")
	await userEvent.keyboard("{Enter}")
	await until(() => root.querySelectorAll('tbody th[scope="row"]').length === 1, "the table filters to one row")
	expect(root.querySelector('tbody th[scope="row"]')?.textContent).toBe("Daily digest")
	expect(input.hasAttribute("aria-invalid")).toBe(false)

	await userEvent.fill(input, "Missing")
	await userEvent.keyboard("{Enter}")
	await until(() => root.querySelector('tbody td[colspan="3"]') !== null, "the empty row spans the table")
})
