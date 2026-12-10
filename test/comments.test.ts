import { HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Actor } from "../src/domain/Actor.ts"
import {
	Comments,
	CommentsEvents,
	CommentsMessage,
	type CommentsProps,
	mentionMatches,
	insertMention,
	mentionQuery,
	mentionsIn,
} from "../src/Comments.ts"

// K-COMMENTS: mentions, posting as a request with a refusal that gives the draft back, own-comment
// edits and deletes, resolve, stop, and the server-rendered thread.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

const props = (extra: Partial<CommentsProps> = {}): CommentsProps => ({
	label: "Comments",
	me: ada,
	mentionables: [ada, alan, scout],
	threads: [
		{
			id: "t1",
			comments: [
				{ id: "c1", actor: alan, body: "Paging is off by one.", at: "2026-11-29T09:00:00Z" },
				{ id: "c2", actor: ada, body: "Agreed.", at: "2026-11-29T09:05:00Z", mine: true },
				{ id: "c3", actor: scout, body: "Looking…", at: "2026-11-29T09:06:00Z", streaming: true },
			],
		},
	],
	...extra,
})

describe("mentions", () => {
	it("finds the query being typed and the actors a body names", () => {
		expect(mentionQuery("ping @Sc")).toBe("Sc")
		expect(mentionQuery("mail me@example")).toBeNull()
		expect(mentionMatches([ada, alan, scout], "tu").map((a) => a.id)).toEqual(["alan"])
		expect(mentionsIn("@Scout and @Alan Turing, look", [ada, alan, scout]).map((a) => a.id)).toEqual(["alan", "scout"])
	})

	it("reads and fills the mention at the caret, not at the end", () => {
		const draft = "ask @Sc about the export"
		expect(mentionQuery(draft)).toBeNull()
		expect(mentionQuery(draft, 7)).toBe("Sc")
		expect(insertMention(draft, 7, scout)).toEqual({ text: "ask @Scout about the export", caret: 11 })
	})
})

describe("Comments logic", () => {
	it("picks a mention with the keyboard and posts with Mod+Enter, naming who was mentioned", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.UpdatedDraft({ box: "t1", text: "On it, @sc" }))
		expect(s.model.mention).toEqual({ box: "t1", index: 0 })
		s.send(CommentsMessage.PressedBoxKey({ box: "t1", key: "Enter", mod: false }))
		expect(s.model.drafts.t1).toBe("On it, @Scout ")
		s.resolve(HtmlCommand.Select, { found: true })
		s.send(CommentsMessage.PressedBoxKey({ box: "t1", key: "Enter", mod: true }))
		const request = s.model.pending[0]!.request
		s.emitted(CommentsEvents.RequestedPost({ request, thread: "t1", body: "On it, @Scout", mentions: ["scout"] }))
		expect(s.model.drafts.t1).toBe("")
	})

	it("gives a refused comment back to its box", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.UpdatedDraft({ box: ":new", text: "the secret is 42" }))
		s.send(CommentsMessage.PostedComment({ thread: null }))
		const request = s.model.pending[0]!.request
		s.emitted(CommentsEvents.RequestedPost({ request, thread: null, body: "the secret is 42", mentions: [] }))
		const refused = Story.start(Comments, props({ outcomes: [{ _tag: "Refused", request, reason: "No secrets in comments." }] }))
		expect(refused.model.pending).toEqual([])
		s.send(CommentsMessage.ClickedDismiss({ request }))
		expect(s.model.drafts[":new"]).toBe("the secret is 42")
	})

	it("edits and deletes only the reader's own comments, asking before a delete", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.ClickedEdit({ comment: "c1" }))
		expect(s.model.editing).toBeNull()
		s.send(CommentsMessage.ClickedEdit({ comment: "c2" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.resolve(HtmlCommand.Select, { found: true })
		s.send(CommentsMessage.UpdatedEditDraft({ text: "Agreed, and fixed." })).send(CommentsMessage.SavedEdit())
		const edit = s.model.changes[0]!.request
		s.emitted(CommentsEvents.RequestedEdit({ request: edit, comment: "c2", body: "Agreed, and fixed." }))
		s.send(CommentsMessage.ClickedDelete({ comment: "c1" }))
		expect(s.current.emitted).toEqual([])
		expect(s.model.deleting).toBeNull()
		s.send(CommentsMessage.ClickedDelete({ comment: "c2" }))
		expect(s.model.deleting).toBe("c2")
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.current.emitted).toEqual([])
		s.send(CommentsMessage.CanceledDelete())
		expect(s.model.deleting).toBeNull()
		// focus goes back to the Delete button
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(CommentsMessage.ClickedDelete({ comment: "c2" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(CommentsMessage.ConfirmedDelete({ comment: "c2" }))
		const remove = s.model.changes.at(-1)!.request
		expect(remove).not.toBe(edit)
		s.emitted(CommentsEvents.RequestedDelete({ request: remove, comment: "c2" }))
	})

	it("gives a refused edit back to the editor", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.EditedComment({ comment: "c2", body: "Agreed, shipping Friday." }))
		const request = s.model.changes[0]!.request
		s.emitted(CommentsEvents.RequestedEdit({ request, comment: "c2", body: "Agreed, shipping Friday." }))
		s.props(props({ outcomes: [{ _tag: "Refused", request, reason: "The thread is locked." }] }))
		s.send(CommentsMessage.ClickedEditAgain({ request }))
		expect(s.model.editing).toEqual({ comment: "c2", draft: "Agreed, shipping Friday." })
		expect(s.model.changes).toEqual([])
	})

	it("retries a refused comment with a new request", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.PostedComment({ thread: "t1", body: "Ship it" }))
		const first = s.model.pending[0]!.request
		s.emitted(CommentsEvents.RequestedPost({ request: first, thread: "t1", body: "Ship it", mentions: [] }))
		s.props(props({ outcomes: [{ _tag: "Refused", request: first, reason: "Try again in a moment." }] }))
		s.send(CommentsMessage.UpdatedDraft({ box: "t1", text: "half-typed" }))
		s.send(CommentsMessage.ClickedRetry({ request: first }))
		const second = s.model.pending.at(-1)!.request
		expect(second).not.toBe(first)
		expect(s.model.pending.map((p) => p.request)).toEqual([second])
		expect(s.model.drafts.t1).toBe("half-typed")
		s.emitted(CommentsEvents.RequestedPost({ request: second, thread: "t1", body: "Ship it", mentions: [] }))
	})

	it("reacts only with `react` in `can`, and folds a long thread", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.PickedReaction({ comment: "c1", emoji: "👍", on: true }))
		s.emitted(CommentsEvents.RequestedReaction({ comment: "c1", emoji: "👍", on: true }))
		const readOnly = Story.start(Comments, props({ can: [] }))
		readOnly.send(CommentsMessage.PickedReaction({ comment: "c1", emoji: "👍", on: true }))
		readOnly.send(CommentsMessage.ClickedResolve({ thread: "t1", resolved: true }))
		readOnly.send(CommentsMessage.PostedComment({ thread: "t1", body: "hi" }))
		expect(readOnly.current.emitted).toEqual([])
		s.send(CommentsMessage.ClickedShowReplies({ thread: "t1" }))
		expect(s.model.unfolded).toEqual(["t1"])
	})

	it("asks for a comment's menu action with the comment and its thread, and draws the menu only with `more`", async () => {
		const more = [{ _tag: "Item" as const, value: "copy-link", label: "Copy link" }]
		const s = Story.start(Comments, props({ more }))
		s.send(CommentsMessage.PickedMore({ comment: "c1", action: "copy-link" }))
		s.emitted(CommentsEvents.RequestedAction({ action: "copy-link", comment: "c1", thread: "t1" }))
		s.send(CommentsMessage.PickedMore({ comment: "gone", action: "copy-link" }))
		expect(s.current.emitted).toEqual([])
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Comments, props({ more })))
		expect(html).toContain("Actions for Alan Turing's comment")
		expect(html).toContain('id="comment-c1"')
		const { html: plain } = await Effect.runPromise(HtmlServer.renderToHtml(Comments, props()))
		expect(plain).not.toContain("Actions for")
	})

	it("resolves a thread and stops a streaming reply", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.ClickedResolve({ thread: "t1", resolved: true }))
		s.emitted(CommentsEvents.RequestedResolve({ thread: "t1", resolved: true }))
		// the thread leaves the list, so focus goes to the resolved threads' toggle
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(CommentsMessage.ClickedStop({ comment: "c3" }))
		s.emitted(CommentsEvents.RequestedStop({ comment: "c3" }))
		s.send(CommentsMessage.ClickedStop({ comment: "c1" }))
		expect(s.current.emitted).toEqual([])
	})

	it("posts a rich box's Markdown as written, naming who it mentions, with no list of its own", () => {
		const s = Story.start(Comments, props())
		s.send(CommentsMessage.WroteDraft({ box: "t1", text: "- ask @Scout\n- **today**" }))
		expect(s.current.model.mention).toBeNull()
		s.send(CommentsMessage.PostedComment({ thread: "t1" }))
		const request = s.current.model.pending[0]!.request
		s.emitted(CommentsEvents.RequestedPost({ request, thread: "t1", body: "- ask @Scout\n- **today**", mentions: ["scout"] }))
		expect(s.current.model.drafts.t1).toBe("")
	})

	it("posts nothing for a reader who can't comment", () => {
		const s = Story.start(Comments, props({ cannotComment: "You can view this page." }))
		s.send(CommentsMessage.PostedComment({ thread: "t1", body: "hi" }))
		expect(s.current.emitted).toEqual([])
	})
})

describe("resolved threads", () => {
	const settled = (extra: Partial<CommentsProps> = {}) =>
		props({
			threads: [
				{
					id: "t0",
					resolved: true,
					summary: "Paging starts at zero from now on.",
					comments: [
						{ id: "r1", actor: alan, body: "Page one shows twice.", at: "2026-11-28T09:00:00Z" },
						{ id: "r2", actor: ada, body: "Fixed in the export.", at: "2026-11-28T10:00:00Z", mine: true },
						{ id: "r3", actor: alan, body: "Confirmed.", at: "2026-11-28T11:00:00Z" },
					],
				},
				...props().threads,
			],
			...extra,
		})

	it("folds a resolved thread in its place to one line: count, who, summary", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Comments, settled()))
		expect(html).toContain("Resolved · 3 comments")
		expect(html).toContain("Alan Turing and Ada Lovelace")
		expect(html).toContain("Paging starts at zero from now on.")
		expect(html).toContain('aria-expanded="false"')
		expect(html).not.toContain("Page one shows twice.")
		expect(html).not.toContain("Show 1 resolved")
		// in its place: before the open thread
		expect(html.indexOf("Resolved · 3 comments")).toBeLessThan(html.indexOf("Paging is off by one."))
	})

	it("opens a folded thread and closes it again; resolving folds it", () => {
		const s = Story.start(Comments, settled())
		s.send(CommentsMessage.ToggledThread({ thread: "t0" }))
		expect(s.model.opened).toEqual(["t0"])
		s.send(CommentsMessage.ToggledThread({ thread: "t0" }))
		expect(s.model.opened).toEqual([])
		const open = Story.start(Comments, props())
		open.send(CommentsMessage.ToggledThread({ thread: "t1" }))
		open.send(CommentsMessage.ClickedResolve({ thread: "t1", resolved: true }))
		expect(open.model.opened).toEqual([])
		open.emitted(CommentsEvents.RequestedResolve({ thread: "t1", resolved: true }))
	})

	it("names two people and a count past three", async () => {
		const many = settled()
		const grace: Actor = { id: "grace", name: "Grace Hopper", kind: "person" }
		const thread = many.threads[0]!
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(Comments, {
				...many,
				threads: [{ ...thread, comments: [...thread.comments, { id: "r4", actor: grace, body: "+1", at: "2026-11-28T12:00:00Z" }, { id: "r5", actor: scout, body: "Done.", at: "2026-11-28T12:05:00Z" }] }],
			}),
		)
		expect(html).toContain("Alan Turing, Ada Lovelace, and 2 more")
	})

	it("moves them behind a toggle at the end with `resolved: \"hide\"`", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Comments, settled({ resolved: "hide" })))
		expect(html).toContain("Show 1 resolved")
		expect(html).not.toContain("Paging starts at zero from now on.")
	})
})

describe("Comments on the server", () => {

	it("renders the thread, a mention chip, a Stop for a streaming reply, and the reply box", async () => {
		const withMention = props()
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(Comments, {
				...withMention,
				threads: [
					{
						...withMention.threads[0]!,
						comments: [
							...withMention.threads[0]!.comments,
							{ id: "c4", actor: alan, body: "Thanks @Ada Lovelace", at: "2026-11-29T09:07:00Z" },
						],
					},
				],
			}),
		)
		expect(html).toContain("Paging is off by one.")
		expect(html).toContain(">@Ada Lovelace<")
		expect(html).toContain(">Stop<")
		expect(html).toContain("Reply…")
		// the boxes are the editor; `rich: false` keeps the plain box
		expect(html).toContain("data-editor-static")
		expect(html).not.toContain("<textarea")
		const { html: plain } = await Effect.runPromise(HtmlServer.renderToHtml(Comments, props({ rich: false })))
		expect(plain).toContain('<textarea')
		expect(plain).toContain('placeholder="Reply…"')
		expect(html).toMatch(/aria-label="Alan Turing(&#39;|'|&#x27;)s comment"/u)
	})
})
