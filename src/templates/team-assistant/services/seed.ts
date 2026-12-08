import type { ChannelMessage } from "../../../Channel.core.ts"
import { type AssistantSettings, kofi, type ChannelApproval, type ChannelInfo, me, sasha, scout } from "../domain/Team.ts"

// The sample team the in-memory service starts from: a small product team, its channels, and Scout,
// the agent they mention to triage, summarize and route work. Delete this file once your backend
// serves real channels.

export const seedSettings: AssistantSettings = {
	name: "Scout",
	instructions: "Triage new bugs every morning. Route anything about checkout, invoices or refunds to #payments. Keep summaries short and link every issue you mention.",
	mentionsOnly: true,
	askBeforeChanges: true,
	privateReplies: true,
}

export const seedChannels: ReadonlyArray<ChannelInfo> = [
	{ id: "triage", name: "triage", topic: "New bugs land here. Mention @Scout to sort them." },
	{ id: "payments", name: "payments", topic: "Checkout, invoices and refunds." },
	{ id: "general", name: "general", topic: "Everything else." },
]

/** The approval Scout asks for in #triage, held by the message `t-approve`. */
export const seedApprovals: ReadonlyArray<ChannelApproval & { readonly channel: string }> = [{
	channel: "triage",
	message: "t-approve",
	id: "move-payments",
	title: "Move 3 issues to Payments",
	tool: "issues.update",
	fields: [
		{ label: "Issues", value: "PAY-412, PAY-415, PAY-418" },
		{ label: "Team", value: "Triage → Payments" },
		{ label: "Priority", value: "PAY-412 → Urgent, others → High" },
	],
	digest: "issues.update:PAY-412,415,418:7f3a",
	choices: [
		{ id: "deny", label: "Deny", dismiss: true },
		{ id: "approve", label: "Approve", primary: true },
	],
	state: { _tag: "Pending" },
}]

/** What Scout posts after a decision on an approval. */
export const afterDecision = (approved: boolean, id: string, at: string): ChannelMessage => approved
	? { id, actor: scout, onBehalfOf: me, at, status: { status: "succeeded", label: "Moved 3 issues to Payments" },
		body: "PAY-412 is **Urgent** and assigned to Kofi; PAY-415 and PAY-418 are **High** in the Payments backlog. I posted a summary in #payments." }
	: { id, actor: scout, at, ephemeral: true, body: "Okay, I left the three issues in Triage." }

export const seedMessages: Readonly<Record<string, ReadonlyArray<ChannelMessage>>> = {
	triage: [
		{ id: "t1", actor: kofi, at: "2026-11-29T17:52:00.000Z", body: "Heads up: checkout errors are up since the 5 PM deploy. Looking into it." },
		{
			id: "t2", actor: me, at: "2026-11-30T09:41:00.000Z",
			body: "@Scout can you triage the bugs that came in overnight? Anything that touches checkout goes to Payments.",
			replies: { count: 3, participants: [scout, kofi, me], lastAt: "2026-11-30T09:58:00.000Z" },
			reactions: [{ emoji: "👀", count: 2, mine: false, names: ["Kofi Boateng", "Sasha Ivanova"] }],
		},
		{
			id: "t3", actor: scout, onBehalfOf: me, at: "2026-11-30T09:43:00.000Z",
			status: { status: "succeeded", label: "Triaged 14 issues", detail: "9 duplicates closed" },
			reasoning: { seconds: 11, text: "Search issues opened after 18:00. Match titles and stack traces against open issues. Checkout bugs: payments, cart and invoice components." },
			body: "Three new bugs touch checkout:\n\n- **PAY-412** Card declined when retrying payment\n- **PAY-415** VAT shown twice on EU invoices\n- **PAY-418** Wallet pay button missing on tablets\n\nI'd like to move them to Payments.",
			reactions: [{ emoji: "🎉", count: 2, mine: false, names: ["Kofi Boateng", "Sasha Ivanova"] }],
		},
		{ id: "t-approve", actor: scout, onBehalfOf: me, at: "2026-11-30T09:43:00.000Z", body: "" },
		{
			id: "t4", actor: scout, at: "2026-11-30T09:44:00.000Z", ephemeral: true,
			body: "Two issues assigned to you were closed as duplicates: **ENG-88** and **ENG-91**. Their reporters were added to the originals.",
		},
		{ id: "t5", actor: sasha, at: "2026-11-30T09:46:00.000Z", body: "Thanks! I'll take PAY-415, VAT is mine." },
		{ id: "t6", actor: sasha, at: "2026-11-30T09:47:00.000Z", body: "The invoice template changed on Tuesday, I bet that's it." },
	],
	payments: [
		{ id: "p1", actor: kofi, at: "2026-11-30T08:15:00.000Z", body: "Refund volume is back to normal after Friday's fix." },
		{ id: "p2", actor: sasha, at: "2026-11-30T08:20:00.000Z", body: "Nice. I’m pairing with design on the new invoice layout next." },
	],
	general: [
		{ id: "g1", actor: sasha, at: "2026-11-30T09:00:00.000Z", body: "Standup moves 15 minutes later from now on ☀️" },
	],
}

/** Each thread's replies, by the message that started it. */
export const seedThreads: Readonly<Record<string, ReadonlyArray<ChannelMessage>>> = {
	t2: [
		{
			id: "r1", actor: scout, onBehalfOf: me, at: "2026-11-30T09:42:00.000Z",
			status: { status: "succeeded", label: "Searched issues opened since 6 PM", detail: "14 found" },
			body: "On it. 14 issues came in overnight; I'm checking them against open reports.",
		},
		{ id: "r2", actor: kofi, at: "2026-11-30T09:55:00.000Z", body: "PAY-412 is from the 5 PM deploy. I'm rolling it back now." },
		{ id: "r3", actor: me, at: "2026-11-30T09:58:00.000Z", body: "Thanks Kofi 🙏" },
	],
}

/** What Scout says when it's mentioned, by what it was asked; the sample stands in for a real agent. */
export const replyTo = (text: string, channel: string) =>
	/summar/iu.test(text)
		? `Here's #${channel} since yesterday:\n\n- **14 bugs** came in overnight; 3 touch checkout and are waiting to move to Payments\n- **ENG-88** and **ENG-91** were closed as duplicates\n- **PAY-412** came from the 5 PM deploy; Kofi is rolling it back\n- Sasha took **PAY-415** (VAT on EU invoices)`
		: /assign|owner|who/iu.test(text)
			? "Kofi is on call for Payments this week, and Sasha owns invoices. I'd assign PAY-418 to Kofi."
			: "I can summarize a channel, triage new bugs, or assign and close issues. Try “@Scout assign PAY-418 to Kofi”."

/**
 * What Scout does when it's asked in a thread to change an issue: "assign PAY-418 to Kofi" becomes a
 * request to approve, with what it'll say once someone answers. Undefined when the text asks for
 * no change.
 */
export const actionFor = (text: string, id: string) => {
	const issue = /\b([A-Z]{2,}-\d+)\b/u.exec(text)?.[1]
	if (issue === undefined) return undefined
	const person = [kofi, sasha, me].find((p) => new RegExp(`\\bto (@?${p.name.split(" ")[0]})\\b`, "iu").test(text))
	if (/assign/iu.test(text) && person !== undefined) {
		return {
			approval: {
				message: id, id: `assign-${issue}`, title: `Assign ${issue} to ${person.name}`, tool: "issues.update",
				fields: [{ label: "Issue", value: issue }, { label: "Assignee", value: `Unassigned → ${person.name}` }],
				digest: `issues.update:${issue}:assignee:${person.id}`,
				choices: [{ id: "deny", label: "Deny", answered: "Denied", dismiss: true }, { id: "approve", label: "Approve", answered: "Approved", primary: true }],
				state: { _tag: "Pending" as const },
			},
			done: `${issue} is assigned to ${person.name}.`,
			declined: `Okay, I left ${issue} unassigned.`,
		}
	}
	if (/\bclose\b/iu.test(text)) {
		return {
			approval: {
				message: id, id: `close-${issue}`, title: `Close ${issue}`, tool: "issues.update",
				fields: [{ label: "Issue", value: issue }, { label: "Status", value: "Open → Closed" }],
				digest: `issues.update:${issue}:closed`,
				choices: [{ id: "deny", label: "Deny", answered: "Denied", dismiss: true }, { id: "approve", label: "Approve", answered: "Approved", primary: true }],
				state: { _tag: "Pending" as const },
			},
			done: `${issue} is closed.`,
			declined: `Okay, ${issue} stays open.`,
		}
	}
	return undefined
}
