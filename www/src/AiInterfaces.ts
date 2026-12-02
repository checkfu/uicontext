import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { blockHref } from "./BlockCatalog.ts"
import { componentHref } from "./components.ts"
import { aiInterfacesHref, DocHeader, docNeighbors } from "./Docs.ts"

const patterns = [
	{
		id: "conversation",
		title: "Build a conversation",
		description: "A place to ask, watch the reply arrive and scroll back.",
		links: [
			["Thread", componentHref("thread"), "Saved messages and their actions."],
			["Conversation", componentHref("conversation-viewport"), "Follows new replies, and brings people back to the latest."],
			["Composer", componentHref("composer"), "Collect a message and its attachments."],
			["Streaming Text", componentHref("stream"), "Show the current reply and tool activity as it arrives."],
			["Citations", componentHref("cite"), "Links claims in a reply to their sources."],
		],
	},
	{
		id: "decisions",
		title: "Ask for a decision",
		description: "Show what needs a person, the exact target and the choices. Keep the answer visible afterwards.",
		links: [
			["Question", componentHref("ask"), "Collect an answer before the work continues."],
			["Approval", componentHref("approval"), "Present a proposed action and show the recorded decision."],
			["Tool Confirmation", componentHref("agent-confirm"), "Confirms an agent’s action before it changes anything."],
			["Inbox", componentHref("inbox"), "Questions and approvals from background work, in one place."],
		],
	},
	{
		id: "runs",
		title: "Follow work and review outputs",
		description: "Show whether work is queued, running, waiting or done, and what it changed.",
		links: [
			["Run History", componentHref("runs"), "List runs and link to their details."],
			["AI Summary", componentHref("summary"), "The result, with any follow-up actions."],
			["Artifact", componentHref("artifact"), "Open a file or other output from the work."],
			["Diff", componentHref("diff"), "Review added and removed lines before applying a change."],
		],
	},
	{
		id: "context",
		title: "Manage agent context",
		description: "Let people see what an agent knows and correct it. Your app owns access, storage and outcomes.",
		links: [
			["Memory", componentHref("memory"), "Review, correct, forget, or reset saved context."],
			["Agent Settings", componentHref("agent-editor"), "Edit an agent’s instructions and settings."],
			["Agent Tools", componentHref("agent-tools"), "Let agents use the page actions your app allows."],
		],
	},
	{
		id: "app-starters",
		title: "Start from a working screen",
		description: "Blocks add the layout and working interactions around the pieces.",
		links: [
			["Agent workspace", blockHref("agent-workspace"), "Send instructions and review a proposed action in one place."],
			["Coding agent workspace", blockHref("coding-agent-workspace"), "Assign work in a session and inspect the resulting code and checks."],
			["Personal assistant", blockHref("personal-assistant"), "Read a brief, organize work, and review proposed actions."],
		],
	},
] as const

export const aiInterfaceLinks = patterns.map(({ id, title }) => [id, title] as const)

export function AiInterfaces<M>(h: Html.H<M>): View.Content<M> {
	const [previous, next] = docNeighbors(aiInterfacesHref)
	return h.article.attrs({ class: "doc-page", "data-copy-page": "" }).children(
		DocHeader(h, {
			trail: [{ href: "/docs", label: "Docs" }, { label: "AI interfaces" }],
			title: "AI interfaces",
			description: "Which pieces to use, from the first message to the result someone reviews.",
			previous,
			next,
		}),
		patterns.map(({ id, title, description, links }) =>
			h.section.key(id).attrs({ id, class: "doc-section" }).children(
				h.h2.children(title),
				h.p.children(description),
				h.dl.attr("class", "interface-links").children(
					links.map(([label, href, detail]) => h.div.key(href).children(
						h.dt.children(h.a.attr("href", href).children(label)),
						h.dd.children(detail),
					)),
				),
			),
		),
	)
}
