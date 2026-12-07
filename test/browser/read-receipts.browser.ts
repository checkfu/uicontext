import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Receipts } from "../../www/src/examples/messaging/receipts.ts"
import { TeamChannel } from "../../www/src/examples/channel/demo.ts"
import { mount, until } from "./harness.ts"

// Read receipts by real input: Retry walks a message from Not sent to Read; a channel shows who read where.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("retries a failed message and follows it to Read", async () => {
	const m = mount(Receipts, {}, { width: 600 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Not sent"), "the failed message")
	expect(m.root.querySelector("[role=alert]")).not.toBeNull()
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button")!)
	await until(() => text().includes("Sending…"), "sending")
	await until(() => text().includes("Read 2:41"), "read, with its time")
	expect(text()).toContain("Seen by Ben Okafor, Mira Patel, and 2 others")
})

it("puts Seen by under the last message each reader read", async () => {
	const m = mount(TeamChannel, {}, { width: 900, height: 700 })
	mounted.push(m)
	await until(() => (m.root.textContent ?? "").includes("Seen by Ben Okafor"), "Ben has read to the end")
	const row = [...m.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Seen by"))!
	expect(row.textContent).toContain("The invoice template changed")
	expect(row.textContent).not.toContain("Mira Patel, ")
})
