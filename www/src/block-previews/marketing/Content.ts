import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BlogPost } from "../../../../src/blocks/marketing/Article.ts"
import { ContactForm } from "../../../../src/blocks/marketing/Contact.ts"
import { BlogIndex, Changelog, type Post } from "../../../../src/blocks/marketing/Content.ts"
import { ProductShot } from "../../../../src/blocks/marketing/Section.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { AutomationRunsPreview } from "../AutomationRuns.ts"
import { Settle } from "../saas/sample.ts"
import { still, worstCase } from "./sample.ts"
import { buildingIcon, chatIcon, mailIcon } from "../../../../src/blocks/saas/Icons.ts"

export const ChangelogPreview = still("ChangelogPreview", (h) =>
	Changelog(h, {
		title: "Changelog",
		lede: "What’s new in Tidewater, every two weeks.",
		subscribe: { label: "Get it by email", href: "#newsletter" },
		entries: [
			{
				id: "2026-11-26",
				date: "2026-11-26",
				version: "4.12",
				title: "Replay a run from the step that failed",
				body: "A failed automation run now shows each step’s input and output, and a Replay button that starts again from the failed step with the same data.",
				media: ProductShot(h, { label: "A failed run with its steps and the Replay button", size: "laptop", bare: true, children: AutomationRunsPreview(h, { key: "runs" }) }),
				changes: [
					{ kind: "Added", text: "Replay from the failed step, keeping the run’s original trigger." },
					{ kind: "Improved", text: "Errors from other services read as sentences, with the status code beside them." },
					{ kind: "Fixed", text: "Runs started by a webhook no longer show the wrong time zone." },
				],
			},
			{
				id: "2026-11-12",
				date: "2026-11-12",
				version: "4.11",
				title: "Saved views for everyone",
				body: "Anyone can save a filter and sort as a view, and pin it to the sidebar. Views you share update for everyone when you change them.",
				changes: [
					{ kind: "Added", text: "Personal and shared views, with a pin to the sidebar." },
					{ kind: "Improved", text: "Search returns in under 100 ms on workspaces with a million issues." },
				],
			},
			{
				id: "2026-10-29",
				date: "2026-10-29",
				version: "4.10",
				title: worstCase ? "A very long release title that keeps going to check how the heading wraps at narrow widths without breaking the layout" : "Faster imports",
				body: "Imports from a CSV now run in the background, so you can keep working while 50,000 rows come in. We email you when they’re done.",
				changes: [{ kind: "Fixed", text: "Dates in day-month-year order import as the right day." }],
			},
		],
	}))

const posts: ReadonlyArray<Post> = [
	{ href: "#post-1", category: "Engineering", title: "How we made search return in under 100 milliseconds", excerpt: "A million issues, a hundred filters and one input box. What we tried, what we measured, and the index we ended up with.", date: "2026-11-24", minutes: 9, author: { name: "Sofia Lindqvist" } },
	{ href: "#post-2", category: "Product", title: "Why the agent asks before it acts", excerpt: "An agent that changes your work without asking saves a minute and costs an afternoon. Here is how we drew the line.", date: "2026-11-12", minutes: 6, author: { name: "Chloé Martin" } },
	{ href: "#post-3", category: "Guides", title: "Run a weekly triage in 20 minutes", excerpt: "One saved view, three shortcuts and a rule that assigns new bugs. A routine from a team of twelve.", date: "2026-10-30", minutes: 5, author: { name: "Arjun Mehta" } },
	{ href: "#post-4", category: "Company", title: "We’re now in the European Union", excerpt: "New workspaces can keep their data in Frankfurt. Existing ones can move with one request.", date: "2026-10-15", minutes: 3, author: { name: "Omar Haddad" } },
]

export const BlogIndexPreview = still("BlogIndexPreview", (h) =>
	BlogIndex(h, {
		title: "Blog",
		lede: "Notes from the people who build Tidewater: how it works, and how teams use it.",
		posts: worstCase ? [...posts, { href: "#post-5", category: "Engineering", title: "Ünïcödé, 日本語のタイトル, and a title long enough to wrap three or four times in a narrow card", excerpt: "x", date: "2025-01-02", minutes: 42, author: { name: "Bartholomew Featherstonehaugh-Oyelaran" } }] : posts,
		more: { label: "All posts", href: "#archive" },
	}))

export const BlogPostPreview = Html.component({ name: "BlogPostPreview", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) =>
		BlogPost(h, {
			props: {
				back: { label: "All posts", href: "#blog" },
				category: { label: "Engineering", href: "#engineering" },
				title: "How we made search return in under 100 milliseconds",
				dek: "A million issues, a hundred filters and one input box. What we tried, what we measured, and the index we ended up with.",
				author: { name: "Sofia Lindqvist", role: "Engineering, Search" },
				date: "2026-11-24",
				minutes: 9,
				body: [
					{ _tag: "Paragraph", text: ["Last spring, search on our largest workspace took 1.8 seconds at the 95th percentile. People had stopped using it; they scrolled instead. This is how we got it under 100 milliseconds, and what we’d do differently."] },
					{ _tag: "Heading", id: "what-we-measured", text: "What we measured", level: 2 },
					{ _tag: "Paragraph", text: ["We logged every query for two weeks, with its filters and the time each stage took. Three things stood out:"] },
					{ _tag: "List", ordered: true, items: [["Most queries were two words or fewer."], ["Nine in ten had at least one filter, usually ", { text: "status", code: true }, " or ", { text: "assignee", code: true }, "."], ["Half the time went to sorting results we never showed."]] },
					{ _tag: "Heading", id: "the-index", text: "The index", level: 2 },
					{ _tag: "Paragraph", text: ["We moved from one big index to one per workspace, with the common filters stored beside each word. A query now reads only the rows that can match:"] },
					{ _tag: "Code", language: "TypeScript", code: "const hits = index.search(words, {\n  filter: { status: [\"todo\", \"doing\"] },\n  limit: 50,\n})" },
					{ _tag: "Note", text: ["Filters stored beside the words cost 12% more disk. We decided that was worth it; ", { text: "see the numbers", href: "#numbers" }, "."] },
					{ _tag: "Heading", id: "ranking", text: "Ranking without a second pass", level: 3 },
					{ _tag: "Paragraph", text: ["Sorting moved into the index too: each list of matches is kept in order of last update, so the first 50 are the 50 we show. ", { text: "No second pass", strong: true }, "."] },
					{ _tag: "Quote", text: "I typed half a word and it was there. I thought I’d hit a cached page.", cite: "A customer, the week it shipped" },
					{ _tag: "Heading", id: "what-next", text: "What we’d do differently", level: 2 },
					{ _tag: "Paragraph", text: ["Measure first. We spent a month on a faster tokenizer before we learned that tokenizing took 3% of the time."] },
				],
			},
		}),
})

const ContactMessage = UiSchema.TaggedEnum({ RequestedContact: { request: Schema.String, email: Schema.String }, Settled: { request: Schema.String } })

// An email at "fail.example" is refused, as a server error would be.
export const ContactPreview = Html.component({ name: "ContactPreview", model: Schema.Struct({ outcome: Schema.NullOr(Outcome), email: Schema.String }), message: ContactMessage }).make({
	init: () => ({ outcome: null, email: "" }),
	update: {
		RequestedContact: ($, { request, email }) => $.evolve({ outcome: pending(request), email }).run(Settle.make({ request, ms: 1000 }).pipe(Command.map((request) => ContactMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcome: $.model.email.endsWith("fail.example") ? refused(request, "We couldn’t send your message. Try again, or write to sales@tidewater.example.") : accepted(request) }),
	},
	view: (h, { outcome }) =>
		ContactForm(h, {
			props: {
				title: "Talk to us",
				lede: "Questions about plans, a demo for your team, or help moving your work over. A person reads every message.",
				topics: ["A demo for my team", "Plans and pricing", "Moving from another tool", "Security review", "Something else"],
				channels: [
					{ icon: mailIcon, label: "Sales", value: "sales@tidewater.example", href: "mailto:sales@tidewater.example", detail: "Replies within a business day" },
					{ icon: chatIcon, label: "Support", value: "help@tidewater.example", href: "mailto:help@tidewater.example", detail: "For customers, around the clock" },
					{ icon: buildingIcon, label: "Office", value: "Rua das Flores 28, 1200-195 Lisbon" },
				],
				reply: "within one business day",
				outcome,
			},
			onEmit: { RequestedContact: ({ request, email }) => ContactMessage.RequestedContact({ request, email }) },
		}),
})
