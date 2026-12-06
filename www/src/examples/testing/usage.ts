// in a browser test, pass your runner's user events (Vitest's `userEvent`) as `user`
import { Effect } from "effect"
import { testAgents } from "../../../../src/testing/Agents.ts"
import { screen, type ScreenUser } from "../../../../src/testing/Screen.ts"

// find pieces by role and name, and work them like a person
export const mergeATicket = async (user: ScreenUser) => {
	const ui = screen(document, { user })
	await ui.table("Tickets").row("#4744").click()
	await ui.button("Merge").click()
	const merge = ui.dialog("Merge #4744 into another ticket")
	await merge.searchList("Find a ticket").pick("#4819")
	await merge.button("Merge into #4819").click()
	await ui.waitForText("Merged #4744 into #4819")
}

// in a browser or on TestHost, read and act through the pieces' agent contracts;
// provide `agents.layer` when mounting the app
export const agents = testAgents()

export const setTheStatus = Effect.gen(function* () {
	const status = agents.find("Picker", "Status")
	yield* status.act("PickedOption", { value: "done" })
	return yield* status.snapshot
})
