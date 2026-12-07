import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { AskForFeedback } from "../../www/src/examples/feedback-survey/demo.ts"
import { mount, spokenName, until } from "./harness.ts"

// Feedback survey by real input: arrow through the scores, answer the follow-up, send, and close.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("picks a score, answers why, sends, thanks, and closes with Escape", async () => {
	const m = mount(AskForFeedback, {}, { width: 800 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Net Promoter Score 38, from 8 answers."), "the score so far")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[type=radio][value='8']")!)
	await until(() => text().includes("What would make it a 10?"), "a score opens the follow-up")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelector<HTMLInputElement>("input[value='9']")!.checked && document.activeElement === m.root.querySelector("input[value='9']"), "the arrows move through the scores")
	await userEvent.type(m.root.querySelector("textarea")!, "Faster exports")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => spokenName(b) === "Send")!)
	await until(() => text().includes("Thanks for telling us.") && text().includes("from 9 answers"), "Send thanks and counts the answer")
	expect(m.root.querySelector("textarea")).toBeNull()
	m.root.querySelector<HTMLButtonElement>("button[aria-label=Close]")!.focus()
	await userEvent.keyboard("{Escape}")
	await until(() => !text().includes("Thanks for telling us."), "Escape closes it")
})
