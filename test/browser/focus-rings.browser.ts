import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { MyActivity } from "../../www/src/examples/activity-inbox/demo.ts"
import { DesignCritHeader } from "../../www/src/examples/channel-header/demo.ts"
import { IssueBoard } from "../../www/src/examples/board/demo.ts"
import { BranchChecks } from "../../www/src/examples/ci-checks/demo.ts"
import { PickAnEmoji } from "../../www/src/examples/emoji-picker/demo.ts"
import { TeamDrive } from "../../www/src/examples/file-browser/demo.ts"
import { TeamFiles } from "../../www/src/examples/file-library/demo.ts"
import { AddAStep } from "../../www/src/examples/step-picker/demo.ts"
import { Inbox } from "../../www/src/examples/swipe-list/demo.ts"
import { OpenTabs } from "../../www/src/examples/tab-strip/demo.ts"
import { ProjectTabs } from "../../www/src/examples/tabs/demo.ts"
import { RolePermissions } from "../../www/src/examples/transfer-list/demo.ts"
import { IssueViews } from "../../www/src/examples/view-toolbar/demo.ts"
import { find, mount } from "./harness.ts"

// A box that scrolls or cuts what overflows it cuts a focus ring too: a tab in a scrolling row showed
// two loose curves. Every control wholly inside such a box shows its whole ring there.

let dispose = async () => {}
afterEach(() => dispose())

/** How far `el`'s ring passes the nearest box that clips it, when `el` itself is wholly inside. */
const past = (el: HTMLElement) => {
	const style = getComputedStyle(el)
	if (style.outlineStyle === "none") return 0
	// the site's own `:focus-visible` rule sets a 2px gap where a control names none
	const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
	const box = el.getBoundingClientRect()
	for (let a = el.parentElement; a !== null; a = a.parentElement) {
		const { overflowX, overflowY } = getComputedStyle(a)
		if (overflowX === "visible" && overflowY === "visible") continue
		const outer = a.getBoundingClientRect()
		const left = outer.left + a.clientLeft
		const top = outer.top + a.clientTop
		const right = left + a.clientWidth
		const bottom = top + a.clientHeight
		if (box.left < left - 1 || box.right > right + 1 || box.top < top - 1 || box.bottom > bottom + 1) return 0
		return Math.max(left - box.left + ring, box.right + ring - right, top - box.top + ring, box.bottom + ring - bottom)
	}
	return 0
}

it.each(Object.entries({ MyActivity, DesignCritHeader, IssueBoard, BranchChecks, PickAnEmoji, TeamDrive, TeamFiles, AddAStep, Inbox, OpenTabs, ProjectTabs, RolePermissions, IssueViews }))("%s shows its focus rings whole", async (_name, component) => {
	const gap = document.createElement("style")
	gap.textContent = "@layer { :focus-visible { outline-offset: 2px } }"
	document.head.prepend(gap)
	const mounted = mount(component, {}, { width: 900 })
	dispose = async () => {
		gap.remove()
		await mounted.dispose()
	}
	await find(mounted.root, "button, a[href], [tabindex='0']")
	await userEvent.keyboard("{Tab}")
	const cut: Array<string> = []
	for (const el of [...mounted.root.querySelectorAll<HTMLElement>("button, a[href], [tabindex='0']")].slice(0, 40)) {
		el.focus({ focusVisible: true } as FocusOptions)
		if (document.activeElement === el && past(el) >= 1) cut.push(`${(el.getAttribute("aria-label") ?? el.textContent ?? "").slice(0, 40)}: ${past(el).toFixed(1)}px`)
	}
	expect(cut).toEqual([])
})
