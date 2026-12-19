export const contracts = {
	editor: {
		slug: "editor",
		fixture: "contracts",
		file: "notes.ts",
		guidance: [
			"Keep the blocks in your app, and pass them straight back on each Changed event. The editor handles typing, selection and composition itself.",
			"If saves can finish out of order, set sync.revision on the first mount and echo each change token as sync.acknowledged. Apply a saved result only while its revision, session and sequence still match. To restore a saved version, advance the revision and clear the acknowledgement.",
		],
	},
	"data-grid": {
		slug: "data-grid",
		fixture: "contracts",
		file: "workflows.ts",
		guidance: [
			"The grid handles the active cell, selection and showing an edit before it saves. Handle RequestedEdit with an app command, and reply through outcomes with the request's ID.",
			"On success, pass the saved row with an Accepted outcome. On refusal, pass a Refused outcome with the reason and leave the row unchanged. Edits from people and agents can share the same command and rules.",
		],
	},
	composer: {
		slug: "composer",
		fixture: "composer",
		file: "entry.ts",
		guidance: [
			"Key the composer to the conversation and start with outcome set to null. Sent carries the draft and a request ID; send it through your app command.",
			"Return Accepted with that ID once your app accepts or queues the message. For a refusal, return Refused with a reason that says what to do next: the words and files go back in the box, or are offered above it with Put it back when new words were typed meanwhile.",
			"If the connection drops before you hear back, the message may have saved anyway. Keep the draft and check for it. To retry, reuse the original command ID and payload.",
		],
	},
	"agent-tools": {
		slug: "agent-tools",
		fixture: "contracts",
		file: "entry.ts",
		guidance: [
			"Give each component agents can use a stable ID, and list the actions they may take. Agents find actions with page_snapshot, read their inputs with page_query, then call page_act.",
			"Mount one AgentConfirm dialog, with its policy, below the page layer. A task that must confirm its target takes the action's input and the target it saw separately. Pass an AbortSignal to cancel a pending tool call.",
		],
	},
} as const

export type ContractSlug = keyof typeof contracts

export const contractOf = (slug: string) => Object.hasOwn(contracts, slug) ? contracts[slug as ContractSlug] : undefined
