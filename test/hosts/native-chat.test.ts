import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect, Layer, Redacted, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CommentsEvents, type CommentsProps } from "../../src/Comments.core.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import { MembersEvents, type MembersProps } from "../../src/Members.core.ts"
import { Comments } from "../../src/native/Comments.ts"
import { ChannelEvents, type ChannelProps } from "../../src/Channel.core.ts"
import { Channel } from "../../src/native/Channel.ts"
import { ConversationViewEvents, type ConversationViewProps } from "../../src/Conversation.core.ts"
import { ConversationView } from "../../src/native/Conversation.ts"
import { Bubble, BubbleGroup, ThreadEvent, type ThreadEventOptions, TimeDivider } from "../../src/native/Messaging.ts"
import { Receipt, type ReceiptOptions, SeenBy, type SeenByOptions } from "../../src/native/ReadReceipts.ts"
import type { ThreadEventOptions as WebThreadEventOptions } from "../../src/Messaging.ts"
import type { ReceiptOptions as WebReceiptOptions, SeenByOptions as WebSeenByOptions } from "../../src/ReadReceipts.ts"
import { toggleReaction } from "../../src/Channel.core.ts"
import { Reaction } from "../../src/domain/Comment.ts"
import { Members } from "../../src/native/Members.ts"
import { type ReactionsOptions, Reactions } from "../../src/native/Reactions.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import type { ReactionsOptions as WebReactionsOptions } from "../../src/Reactions.ts"
import type { ViewingNowOptions } from "../../src/native/ViewingNow.ts"
import type { ViewingNowOptions as WebViewingNowOptions } from "../../src/ViewingNow.ts"
import { role, run, styleOf, type Accepts, parity } from "./native.ts"

// Family F on a phone: the stateful pieces that share a core with the browser, driven by touch.

const press = { x: 0, y: 0 }


// the same options; the picker's sheet takes the popover's place
parity<Accepts<ReactionsOptions<never>, WebReactionsOptions<never>>>(true)
// a phone opens a subject with onSelect; it has no href to follow
parity<Accepts<ThreadEventOptions<never>, Omit<WebThreadEventOptions<never>, "href">>>(true)
parity<Accepts<ReceiptOptions<never>, WebReceiptOptions<never>>>(true)
parity<Accepts<SeenByOptions, WebSeenByOptions>>(true)
parity<Accepts<ViewingNowOptions, Omit<WebViewingNowOptions, "style">>>(true)

const ReactMessage = UiSchema.TaggedEnum({ Reacted: { emoji: Schema.String, on: Schema.Boolean }, ToggledPicker: { open: Schema.Boolean } })

const ReactHarness = Native.component({
	name: "ReactHarness",
	props: Schema.Struct({ react: Schema.Boolean }),
	model: Schema.Struct({ reactions: Schema.Array(Reaction), open: Schema.Boolean }),
	message: ReactMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ reactions: [{ emoji: "👍", count: 2, mine: false, names: ["Ada", "Ben"] }], open: false }),
	update: {
		Reacted: ($, { emoji, on }) => $.evolve({ reactions: toggleReaction($.model.reactions, emoji, on), open: false }),
		ToggledPicker: ($, { open }) => $.evolve({ open }),
	},
	view: (h, model) =>
		h.view.children(
			Reactions(h, {
				reactions: model.reactions,
				onToggle: (emoji, on) => ReactMessage.Reacted({ emoji, on }),
				picker: { id: "react-m1", open: model.open, onOpenChange: (open) => ReactMessage.ToggledPicker({ open }) },
				...(h.props.react ? {} : { can: [] }),
			}),
		),
})

describe("reactions on native", () => {
	it("adds the reader's reaction from a chip and from the sheet, and takes it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ReactHarness, { react: true })
				yield* play.fire(role("button", { name: "👍 2: Ada and Ben reacted" }), "press", press)
				yield* play.expect(role("button", { name: "👍 3: Ada and Ben reacted, including you" })).toExist()
				yield* play.fire(role("button", { name: "Add a reaction" }), "press", press)
				yield* play.fire(role("button", { name: "React with 🚀" }), "press", press)
				yield* play.expect(role("button", { name: "React with 🚀" })).toBeAbsent()
				yield* play.expect(Locator.text("🚀")).toExist()
				yield* play.fire(role("button", { name: /^👍 3/u }), "press", press)
				expect(play.root.model()?.reactions[0]).toMatchObject({ emoji: "👍", count: 2, mine: false })
			}),
		))

	it("shows chips a reader without `react` can't press, and no picker", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ReactHarness, { react: false })
				yield* play.expect(role("button", { name: "Add a reaction" })).toBeAbsent()
				const chip = play.root.get(role("button", { name: /^👍 2/u }))
				expect(chip.props?.accessibilityState).toMatchObject({ disabled: true })
			}),
		))
})

const members: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", role: "member", gone: "Removed" },
	],
	roles: [
		{ value: "owner", label: "Owner" },
		{ value: "admin", label: "Admin", description: "Manages people and billing" },
		{ value: "member", label: "Member" },
	],
	me: "u1",
	editable: ["u2"],
	removable: ["u1", "u2"],
	removeNote: "Their work goes to you.",
	invitations: [{ id: "i1", email: "di@example.com", role: "member", sent: "Sent Nov 28" }],
	invite: { roles: ["member", "admin"], note: "A link works once, for a week." },
}

describe("members on native", () => {
	it("changes a role from a sheet, and removes someone only after Keep or Remove", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, members)
				yield* play.expect(Locator.text("Ana Lima (you)")).toExist()
				yield* play.expect(Locator.text("2 members")).toExist()
				// you can't remove yourself here, and Cy is gone
				yield* play.expect(Locator.testId("remove-u1")).toBeAbsent()
				yield* play.fire(role("button", { name: "Bo Chen's role: Member" }), "press", press)
				yield* play.expect(Locator.text("Manages people and billing")).toExist()
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRole({ person: "u2", role: "admin" }))
				yield* play.expect(Locator.text("Manages people and billing")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toExist()
				yield* play.fire(role("button", { name: "Keep" }), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.fire(role("button", { name: "Remove Bo Chen" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRemove({ person: "u2" }))
			}),
		))

	it("invites with a role, resends and revokes, and shows the link once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, { ...members, invitation: Redacted.make("https://example.com/join/abc") })
				yield* play.fire(Locator.testId("invite-email"), "input", { value: "eve@example.com" })
				yield* play.fire(role("button", { name: "Role: Member" }), "press", press)
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				yield* play.fire(role("button", { name: "Send invitation" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedInvite({ email: "eve@example.com", role: "admin" }))
				yield* play.fire(Locator.testId("resend-i1"), "press", press)
				yield* play.fire(Locator.testId("revoke-i1"), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedResend({ invitation: "i1" }))
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRevoke({ invitation: "i1" }))
				yield* play.expect(Locator.text("https://example.com/join/abc")).toExist()
				yield* play.expect(role("button", { name: "Share link" })).toExist()
			}),
		))

	it("lines an invitation's Resend up with its email, past the button's padding", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, members)
				const resend = play.root.get(Locator.testId("resend-i1"))
				const row = Locator.elements(play.root.container).find((n) => n.children?.some((c) => c.props?.["testID"] === "resend-i1") === true)!
				const line = Locator.elements(play.root.container).find((n) => styleOf(n)["flexDirection"] === "row" && Number(styleOf(n)["gap"]) > 0 && n.children?.[0] !== undefined && styleOf(n.children[0])["borderStyle"] === "dashed")!
				const emailStart = Number(styleOf(line.children![0]!)["width"]) + Number(styleOf(line)["gap"])
				expect(Number(styleOf(row)["paddingStart"]) + Number(styleOf(resend)["paddingHorizontal"])).toBe(emailStart)
			}),
		))

	it("draws placeholders while people load, and searches a long list", () =>
		run(
			Effect.gen(function* () {
				const loading = yield* Play.make(Members, { ...members, people: null })
				yield* loading.expect(Locator.text("Ana Lima (you)")).toBeAbsent()
				const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, kind: "person" as const, role: "member" }))
				const play = yield* Play.make(Members, { ...members, people: many })
				yield* play.fire(Locator.testId("member-search"), "input", { value: "person 11" })
				yield* play.expect(Locator.text("1 of 12 match")).toExist()
				yield* play.fire(Locator.testId("member-search"), "input", { value: "zz" })
				yield* play.fire(role("button", { name: "Clear search" }), "press", press)
				yield* play.expect(Locator.text("12 members")).toExist()
			}),
		))
})

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

const comments: CommentsProps = {
	label: "Comments on ENG-12",
	me: ada,
	mentionables: [ada, alan, scout],
	now: "2026-12-04T10:00:00Z",
	locale: "en",
	timeZone: "UTC",
	threads: [
		{
			id: "th1",
			comments: [
				{ id: "c1", actor: alan, body: "Can @Scout check the export?", at: "2026-12-04T09:00:00Z", reactions: [{ emoji: "👍", count: 1, mine: false }] },
				{ id: "c2", actor: ada, body: "On it.", at: "2026-12-04T09:30:00Z", mine: true },
			],
		},
		{ id: "th2", resolved: true, comments: [{ id: "c3", actor: alan, body: "Fixed.", at: "2026-12-03T09:00:00Z" }] },
	],
}

describe("comments on native", () => {
	it("replies with a mention picked from the list, and shows the reply at once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Comments, { ...comments, rich: false })
				yield* play.expect(Locator.text("Can @Scout check the export?")).toExist()
				yield* play.expect(Locator.text("1 hour ago")).toExist()
				yield* play.fire(Locator.testId("comment-box-th1"), "input", { value: "@sc" })
				yield* play.fire(role("button", { name: "Scout" }), "press", press)
				expect((play.root.get(Locator.testId("comment-box-th1")) as { readonly props?: { readonly value?: unknown } }).props?.value).toBe("@Scout ")
				yield* play.expect(Locator.text("Scout will start work when you post.")).toExist()
				yield* play.fire(Locator.testId("comment-box-th1"), "input", { value: "@Scout go ahead" })
				yield* play.fire(Locator.testId("post-th1"), "press", press)
				const post = play.root.emitted.find((e) => e._tag === "RequestedPost")
				expect(post).toMatchObject({ thread: "th1", body: "@Scout go ahead", mentions: ["scout"] })
				yield* play.expect(Locator.text("Posting…")).toExist()
			}),
		))

	it("draws a body's Markdown, with its mentions picked out", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Comments, {
					...comments,
					threads: [{ id: "th1", comments: [{ id: "c1", actor: alan, body: "**Ship** it, @Scout\n\n- one", at: "2026-12-04T09:00:00Z" }] }],
				})
				yield* play.expect(Locator.text("Ship")).toExist()
				yield* play.expect(Locator.text("@Scout")).toExist()
				yield* play.expect(Locator.text("**Ship** it, @Scout", { exact: false })).toBeAbsent()
				yield* play.expect(Locator.text("one")).toExist()
			}),
		))

	it("edits and deletes your own comment, asking before a delete", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Comments, comments)
				yield* play.expect(Locator.testId("edit-c1")).toBeAbsent()
				yield* play.fire(Locator.testId("edit-c2"), "press", press)
				yield* play.fire(Locator.testId("comment-edit"), "input", { value: "On it, today." })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				expect(play.root.emitted.find((e) => e._tag === "RequestedEdit")).toMatchObject({ comment: "c2", body: "On it, today." })
				yield* play.expect(Locator.text("Saving…")).toExist()
				const again = yield* Play.make(Comments, comments)
				yield* again.fire(Locator.testId("delete-c2"), "press", press)
				yield* again.expect(Locator.text("Delete this comment? This can't be undone.")).toExist()
				yield* again.fire(role("button", { name: "Keep" }), "press", press)
				yield* again.expect(Locator.text("Delete this comment? This can't be undone.")).toBeAbsent()
				yield* again.fire(Locator.testId("delete-c2"), "press", press)
				yield* again.fire(role("button", { name: "Delete" }), "press", press)
				expect(again.root.emitted.find((e) => e._tag === "RequestedDelete")).toMatchObject({ comment: "c2" })
			}),
		))

	it("folds a resolved thread in its place, and opens it with a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Comments, { ...comments, threads: [{ ...comments.threads[1]!, summary: "Shipped in the morning build." }, comments.threads[0]!] })
				yield* play.expect(Locator.text("Fixed.")).toBeAbsent()
				yield* play.expect(Locator.text("Shipped in the morning build.")).toExist()
				yield* play.expect(Locator.text("Alan Turing")).toExist()
				yield* play.fire(Locator.testId("fold-th2"), "press", press)
				yield* play.expect(Locator.text("Fixed.")).toExist()
				yield* play.fire(role("button", { name: "Reopen" }), "press", press)
				expect(play.root.emitted).toContainEqual(CommentsEvents.RequestedResolve({ thread: "th2", resolved: false }))
			}),
		))

	it("resolves a thread, shows resolved ones on request, and reacts", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Comments, { ...comments, resolved: "hide" })

				yield* play.expect(Locator.text("Fixed.")).toBeAbsent()
				yield* play.fire(role("button", { name: "Show 1 resolved" }), "press", press)
				yield* play.expect(Locator.text("Fixed.")).toExist()
				yield* play.fire(Locator.testId("resolve-th1"), "press", press)
				expect(play.root.emitted).toContainEqual(CommentsEvents.RequestedResolve({ thread: "th1", resolved: true }))
				yield* play.fire(role("button", { name: /^👍 1/u }), "press", press)
				expect(play.root.emitted).toContainEqual(CommentsEvents.RequestedReaction({ comment: "c1", emoji: "👍", on: true }))
			}),
		))
})

const ThreadMessage = UiSchema.TaggedEnum({ Retried: {}, OpenedRoutine: {} })

const ThreadHarness = Native.component({
	name: "ThreadHarness",
	props: Schema.Struct({ status: Schema.Literals(["sending", "sent", "delivered", "read", "failed"]) }),
	model: Schema.Struct({ retried: Schema.Number, opened: Schema.Boolean }),
	message: ThreadMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ retried: 0, opened: false }),
	update: {
		Retried: ($) => $.evolve({ retried: $.model.retried + 1 }),
		OpenedRoutine: ($) => $.evolve({ opened: true }),
	},
	view: (h) =>
		h.view.children(
			TimeDivider(h, "Today, 2:41 PM"),
			BubbleGroup(h, { children: [Bubble(h, { text: "Ask @Inbox Triage to sort it", mentions: ["Inbox", "Inbox Triage"], testID: "theirs" })] }),
			ThreadEvent(h, { text: "Created routine", subject: "Morning briefing", icon: "routine", onSelect: ThreadMessage.OpenedRoutine() }),
			BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Thanks", testID: "mine" })] }),
			Receipt(h, { status: h.props.status, at: "2026-12-04T14:41:00Z", locale: "en-US", timeZone: "UTC", onRetry: ThreadMessage.Retried() }),
			SeenBy(h, { people: [{ id: "maya", name: "Maya" }, { id: "tom", name: "Tom" }, { id: "ana", name: "Ana" }, { id: "li", name: "Li" }], locale: "en" }),
		),
})

describe("messaging and read receipts on native", () => {
	it("draws bubbles with mentions, an event to open, and who has read it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ThreadHarness, { status: "read" })
				yield* play.expect(Locator.text("Today, 2:41 PM")).toExist()
				yield* play.expect(Locator.text("@Inbox Triage")).toExist()
				yield* play.fire(role("link", { name: "Morning briefing" }), "press", press)
				expect(play.root.model()?.opened).toBe(true)
				yield* play.expect(Locator.text("Read 2:41 PM")).toExist()
				yield* play.expect(Locator.text("Seen by Maya, Tom, and 2 others")).toExist()
			}),
		))

	it("says a message wasn't sent and retries it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ThreadHarness, { status: "failed" })
				yield* play.expect(Locator.text("Not sent")).toExist()
				yield* play.fire(role("button", { name: "Retry" }), "press", press)
				expect(play.root.model()?.retried).toBe(1)
			}),
		))
})

const helper: Actor = { id: "helper", name: "Helper", kind: "agent" }

const chat: ConversationViewProps = {
	me: "ada",
	locale: "en-US",
	timeZone: "UTC",
	actionsBelow: true,
	messages: [
		{ id: "q1", actor: ada, body: "Summarize the launch notes", at: "2026-12-04T10:00:00Z", actions: [{ id: "edit", label: "Edit" }, { id: "copy", label: "Copy" }] },
		{
			id: "a1",
			actor: helper,
			body: "Three things changed.",
			at: "2026-12-04T10:00:05Z",
			reasoning: { seconds: 12 },
			steps: [{ id: "s1", title: "Read launch-notes.md", status: "succeeded" }],
			citations: [{ id: "c1", label: "1", title: "Launch notes" }, { id: "c2", label: "2", title: "Changelog" }],
			artifacts: [{ id: "doc", kind: "document", title: "Launch summary" }],
			branch: { index: 2, count: 2 },
			actions: [
				{ id: "copy", label: "Copy" },
				{ id: "retry", label: "Retry", choices: [{ id: "fast", label: "Fast model" }] },
				{ id: "good", label: "Good" },
				{ id: "bad", label: "Bad" },
			],
		},
	],
}

describe("conversation on native", () => {
	it("shows a reply's reasoning, steps, sources and artifacts, and asks for each", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConversationView, chat)
				yield* play.expect(Locator.text("Thought for 12s")).toExist()
				yield* play.expect(Locator.text("✓ Read launch-notes.md")).toExist()
				yield* play.fire(role("button", { name: "2 sources" }), "press", press)
				yield* play.fire(role("button", { name: "Launch summary" }), "press", press)
				yield* play.fire(role("button", { name: "Previous version" }), "press", press)
				expect(play.root.emitted.filter((e) => e._tag === "RequestedAction").map((e) => [e.action, e.choice])).toEqual([
					["sources", undefined],
					["open-artifact", "doc"],
					["previous-branch", undefined],
				])
			}),
		))

	it("retries with another model from the sheet, and asks what went wrong after a thumbs down", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConversationView, chat)
				yield* play.fire(Locator.testId("action-a1-retry"), "press", press)
				yield* play.fire(role("menuitem", { name: "Fast model" }), "press", press)
				expect(play.root.emitted).toContainEqual(ConversationViewEvents.RequestedAction({ message: "a1", action: "retry", choice: "fast" }))
				yield* play.fire(Locator.testId("action-a1-bad"), "press", press)
				yield* play.expect(Locator.text("What went wrong?")).toExist()
				yield* play.fire(role("button", { name: "Too long" }), "press", press)
				yield* play.fire(role("button", { name: "Send feedback" }), "press", press)
				expect(play.root.emitted).toContainEqual(ConversationViewEvents.RequestedAction({ message: "a1", action: "feedback", reasons: ["long"] }))
				yield* play.expect(Locator.text("What went wrong?")).toBeAbsent()
			}),
		))

	it("edits the reader's own message in place from a long press", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConversationView, chat)
				yield* play.fire(Locator.testId("hold-q1"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Edit" }), "press", press)
				yield* play.fire(Locator.testId("conversation-edit"), "input", { value: "Summarize the launch notes in one line" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				expect(play.root.emitted).toContainEqual(ConversationViewEvents.RequestedAction({ message: "q1", action: "edit", body: "Summarize the launch notes in one line" }))
			}),
		))
})

const scoutAgent: Actor = { id: "scout", name: "Scout", kind: "agent" }

const channel: ChannelProps = {
	label: "#triage",
	me: "ada",
	now: "2026-12-04T12:00:00Z",
	locale: "en-US",
	timeZone: "UTC",
	can: ["react", "reply", "edit", "delete", "save"],
	lastRead: "m1",
	start: "This is the start of #triage.",
	typing: [alan],
	readers: [{ actor: alan, lastRead: "m3" }],
	messages: [
		{ id: "m0", actor: alan, body: "Yesterday's note", at: "2026-12-03T09:00:00Z" },
		{ id: "m1", actor: alan, body: "Export is broken", at: "2026-12-04T09:00:00Z", reactions: [{ emoji: "👀", count: 1, mine: false }], replies: { count: 2, participants: [scoutAgent], lastAt: "2026-12-04T10:00:00Z" } },
		{ id: "m2", actor: scoutAgent, body: "Build finished", at: "2026-12-04T10:30:00Z", card: { title: "Build #42", tone: "success", actions: [{ id: "deploy", label: "Deploy", primary: true }] } },
		{ id: "m3", actor: ada, body: "Thanks!", at: "2026-12-04T11:00:00Z" },
		{ id: "m4", actor: ada, body: "Shipping now", at: "2026-12-04T11:01:00Z", delivery: "failed" },
	],
}

describe("channel on native", () => {
	it("shows days, the New line, threads, cards, who read it and who is typing", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, channel)
				yield* play.expect(Locator.text("This is the start of #triage.")).toExist()
				yield* play.expect(Locator.text("Today")).toExist()
				yield* play.expect(Locator.text("Yesterday", { exact: false })).toExist()
				yield* play.expect(Locator.text("New")).toExist()
				yield* play.expect(Locator.text("Seen by Alan Turing")).toExist()
				yield* play.expect(Locator.text("Alan Turing is typing…")).toExist()
				yield* play.fire(Locator.testId("replies-m1"), "press", press)
				yield* play.fire(role("button", { name: "Deploy" }), "press", press)
				yield* play.fire(role("button", { name: /^👀 1/u }), "press", press)
				yield* play.fire(role("button", { name: "Retry" }), "press", press)
				expect(play.root.emitted).toEqual([
					ChannelEvents.RequestedOpenThread({ message: "m1" }),
					ChannelEvents.RequestedAction({ message: "m2", action: "deploy" }),
					ChannelEvents.RequestedReaction({ message: "m1", emoji: "👀", on: true }),
					ChannelEvents.RequestedRetry({ message: "m4" }),
				])
			}),
		))

	it("draws the sheet's quick reactions on discs that stand off the sheet in light and dark", () => {
		for (const scheme of ["light", "dark"] as const) {
			const value = { name: "default", scheme, reduceMotion: false, fonts: {} }
			const s = Scene.start(Channel, channel)
			s.shared(themeSource.provider, value)
			s.fire(Locator.testId("message-m3"), "longPress", press)
			const disc = s.get(role("button", { name: "React with 🎉" }))
			expect(disc.props?.backgroundColor).not.toBe(themeFor(value).color.overlay)
		}
	})

	it("reacts, saves and edits from a message's sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, channel)
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("button", { name: "React with 🎉" }), "press", press)
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Save for later" }), "press", press)
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				// without `pin` in `can`, there's nothing to pin with
				yield* play.expect(role("menuitem", { name: "Pin to channel" })).toBeAbsent()
				yield* play.fire(role("menuitem", { name: "Edit message" }), "press", press)
				yield* play.fire(Locator.testId("channel-edit"), "input", { value: "Thanks, all!" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				expect(play.root.emitted).toEqual([
					ChannelEvents.RequestedReaction({ message: "m3", emoji: "🎉", on: true }),
					ChannelEvents.RequestedSave({ message: "m3", on: true }),
					ChannelEvents.RequestedEdit({ message: "m3", body: "Thanks, all!" }),
				])
			}),
		))

	it("copies a link to a message, forwards it, and marks the one a link led to", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, { ...channel, can: [...channel.can!, "link", "forward"], focus: "m0" })
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Copy link" }), "press", press)
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Forward" }), "press", press)
				expect(play.root.emitted).toEqual([ChannelEvents.RequestedCopyLink({ message: "m3" }), ChannelEvents.RequestedForward({ message: "m3" })])
			}),
		))

	it("copies a message's text from its sheet; the text itself isn't selectable, so the press is the sheet's", () => {
		const copied: Array<string> = []
		const device = Layer.succeed(Native.Device, { os: "ios", on: () => () => {}, module: (name: string) => (name === "Clipboard" ? { setString: (text: string) => copied.push(text) } : undefined), blur: () => {}, color: (c: unknown) => c } as Native.Device)
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, channel)
				expect(Locator.elements(play.root.container).filter((n) => n.props?.["selectable"] === true)).toEqual([])
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Copy text" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Copy text" })).toBeAbsent()
				expect(copied).toEqual(["Thanks!"])
				expect(play.root.emitted).toEqual([])
			}).pipe(Effect.provide(device)),
		)
	})

	it("keeps the newest message in view when the keyboard shortens the list, but not after scrolling back", () =>
		run(
			Effect.gen(function* () {
				const many = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, actor: alan, body: `Note ${i}`, at: `2026-12-04T09:${String(i).padStart(2, "0")}:00Z` }))
				const play = yield* Play.make(Channel, { label: "#t", messages: many, lastRead: "n26", locale: "en-US", timeZone: "UTC" })
				const device = yield* TestDevice.TestDevice
				const list = Locator.make("list", (root) => Locator.elements(root).filter((n) => n.tag === "scroll"))
				const toEnd = () => device.log().filter((e) => e._tag === "Command" && (e.name === "scrollToEnd" || e.name === "scrollTo")).length
				const at = (y: number, height: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height, contentWidth: 390, contentHeight: 2000 })
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
				yield* play.fire(list, "contentSizeChange", { width: 390, height: 2000 })
				yield* at(1400, 600)
				const before = toEnd()
				// the composer grows a row: the list's top would stay put and the newest drop out of view
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 520 } })
				expect(toEnd()).toBeGreaterThan(before)
				yield* at(1480, 520)
				// then the keyboard comes up and takes 300 more, in two steps as it rises, the second before
				// the first scroll lands: it follows each
				const once = toEnd()
				device.showKeyboard(300)
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 370 } })
				const first = toEnd()
				expect(first).toBeGreaterThan(once)
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 220 } })
				const followed = toEnd()
				expect(followed).toBeGreaterThan(first)
				yield* at(1780, 220)
				// reading back, then the keyboard goes and comes again: the place is kept
				device.hideKeyboard()
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 520 } })
				yield* play.fire(list, "scrollBeginDrag", {})
				yield* at(200, 520)
				yield* play.fire(list, "scrollEndDrag", {})
				device.showKeyboard(300)
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 220 } })
				expect(toEnd()).toBe(followed)
			}),
		))

	it("pins and unpins from a message's sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, { ...channel, can: [...channel.can!, "pin"], messages: channel.messages.map((m) => (m.id === "m1" ? { ...m, pinned: true } : m)) })
				yield* play.fire(Locator.testId("message-m3"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Pin to channel" }), "press", press)
				yield* play.fire(Locator.testId("message-m1"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Unpin" }), "press", press)
				expect(play.root.emitted).toEqual([
					ChannelEvents.RequestedPin({ message: "m3", on: true }),
					ChannelEvents.RequestedPin({ message: "m1", on: false }),
				])
			}),
		))
})
