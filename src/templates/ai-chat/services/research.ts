import type { Citation, ToolCall } from "../../../Conversation.core.ts"

// The sample assistant's research: the searches and reads it does, the sources it finds and a short
// report that cites them by number. Sources live on example domains, so nothing here points at a real
// publication. Delete this file once a model searches for real.

export interface Researched {
	/** the calls, finished, in the order they ran */
	readonly calls: ReadonlyArray<ToolCall>
	readonly citations: ReadonlyArray<Citation>
	readonly text: string
	readonly reasoning: string
}

const source = (n: number, title: string, host: string, snippet: string, path: string): Citation => ({
	id: `s${n}`,
	label: String(n),
	title,
	href: `https://${host}/${path}`,
	kind: "web",
	source: host,
	snippet,
})

const passkeys: ReadonlyArray<Citation> = [
	source(1, "Passkey adoption report: the first full year of sign-ins", "identity-research.example", "Sign-ins with passkeys rose from 9% to 31% of all sign-ins on sites that offer them.", "reports/passkeys-2026"),
	source(2, "Why people still pick passwords at the prompt", "ux-quarterly.example", "Two in five people skipped the passkey prompt because they weren't sure it would work on their other devices.", "passkey-prompt-study"),
	source(3, "Synced passkeys and account recovery", "standards-notes.example.org", "Synced passkeys remove most recovery tickets; device-bound keys still need a fallback.", "synced-passkeys"),
	source(4, "Checkout conversion after passkeys: a retailer case study", "commerce-weekly.example", "Sign-in success went from 87% to 98%, and checkout abandonment at sign-in fell by a quarter.", "case-study/passkeys-checkout"),
	source(5, "Enterprise rollout survey, 2026", "it-leaders.example", "68% of companies surveyed allow passkeys for staff; 22% require them for admin accounts.", "survey/2026-auth"),
	source(6, "Phishing incidents fell where passkeys are required", "security-digest.example", "Credential phishing reports dropped 89% in organizations that made passkeys mandatory.", "phishing-passkeys"),
]

const passkeyReport = `Passkeys went from an option most people skipped to a real share of sign-ins this year.

## What changed

- **Use roughly tripled.** On sites that offer them, passkeys went from 9% to 31% of sign-ins [1].
- **Sync made them practical.** Passkeys that sync across a person's devices removed most recovery tickets [3].
- **Companies followed.** 68% of surveyed companies now allow them for staff, and 22% require them for admins [5].

## Why it matters

| Measure | Before | With passkeys |
|---|---|---|
| Sign-in success | 87% | 98% [4] |
| Credential phishing reports | baseline | −89% [6] |

## What's holding it back

The prompt itself. Two in five people skipped it because they weren't sure it would work on their other devices [2]. Saying "works on all your devices" at the prompt is the cheapest fix.

**Bottom line:** offer passkeys at sign-up and after a password sign-in, keep a fallback for device-bound keys, and measure sign-in success, not just enrollment.`

const generic = (subject: string): ReadonlyArray<Citation> => {
	const slug = subject.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "").slice(0, 40) || "topic"
	return [
		source(1, `${subject}: an overview of the last twelve months`, "field-notes.example", `The biggest change in ${subject} this year came from cost, not capability.`, `${slug}/overview`),
		source(2, `A survey of practitioners on ${subject}`, "survey-desk.example", "Most respondents said the hard part is adoption, not the technology.", `${slug}/survey`),
		source(3, `Three teams on what worked in ${subject}`, "casebook.example", "Every team that succeeded started with one narrow use and a number to move.", `${slug}/cases`),
		source(4, `The open questions in ${subject}`, "review.example.org", "Estimates vary widely, and few studies measure results after the first year.", `${slug}/open-questions`),
	]
}

/** Searches, reads and a cited report on what `prompt` asks about. */
export const research = (prompt: string): Researched => {
	const asked = prompt.trim().replace(/[?.!]+$/u, "")
		.replace(/^(?:research|look up|find out|dig into|investigate)(?:\s+(?:on|about|into))?\s+/iu, "")
		.replace(/^(?:what(?:'s| is| has)|how (?:has|have|is|are))\s+(?:changed|new|happening|going on)\s+(?:in|with|for)\s+/iu, "")
	const subject = asked === "" ? "this topic" : /^[A-Z][a-z]/u.test(asked) && !/^[A-Z][a-z]+[A-Z]/u.test(asked) ? asked[0]!.toLowerCase() + asked.slice(1) : asked
	const known = /passkey/iu.test(prompt)
	const citations = known ? passkeys : generic(subject)
	const query = known ? "passkey adoption 2026" : subject.slice(0, 60)
	const calls: ReadonlyArray<ToolCall> = [
		{ id: "search-1", tool: "web", title: `Searched the web for “${query}”`, active: `Searching the web for “${query}”`, status: "succeeded", sources: citations.slice(0, Math.ceil(citations.length / 2) + 1), duration: "1.8s" },
		{ id: "read", tool: "read", title: `Read ${citations.length} pages`, active: `Reading ${citations.length} pages`, status: "succeeded", sources: citations, duration: "4.2s" },
		{ id: "search-2", tool: "web", title: known ? "Searched the web for “passkey phishing data”" : `Searched the web for “${query} data”`, active: "Checking the numbers", status: "succeeded", sources: citations.slice(-2), duration: "1.1s" },
	]
	return {
		calls,
		citations,
		text: known
			? passkeyReport
			: `Here's what the sources say about ${subject}.\n\n## What changed\n\n- The biggest shift this year came from cost, not capability [1].\n- Teams that succeeded started narrow, with one number to move [3].\n\n## Where people struggle\n\nAdoption, more than the technology itself: most practitioners name it as the hard part [2].\n\n## What's uncertain\n\nEstimates vary widely, and few studies follow results past the first year [4]. Treat any single number as a range.\n\nWant me to go deeper on one of these?`,
		reasoning: `Research ${subject}: search broadly, read the strongest sources, check the numbers against a second search, then write a short report that cites each claim.`,
	}
}

/** A single quick search for a question about what's current: one call, and the report. */
export const lookup = (prompt: string): Researched => {
	const full = research(prompt)
	return {
		calls: [{ ...full.calls[0]!, sources: full.citations }],
		citations: full.citations,
		text: full.text,
		reasoning: full.reasoning,
	}
}
