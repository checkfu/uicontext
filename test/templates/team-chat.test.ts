import { Effect, Fiber, Layer, Stream } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it, vi } from "vitest"
import { parseSearchQuery } from "../../src/Search.ts"
import { changesData, channelNameOf, type ChatEvent } from "../../src/templates/team-chat/domain/Chat.ts"
import { huddleText, presenceLine } from "../../src/templates/team-chat/domain/Presence.ts"
import { isQuiet, keywordIn, unreadBadge } from "../../src/templates/team-chat/domain/Notifications.ts"
import { anyFile, fileKind, filterFiles, imageItems, kindChoices, noFilesText, sharedFiles, sharerChoices } from "../../src/templates/team-chat/domain/Files.ts"
import { Chat, ChatFixture } from "../../src/templates/team-chat/services/Chat.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { TeamChat } from "../../src/templates/team-chat/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { ChannelsPage } from "../../src/templates/team-chat/pages/channels/ChannelsPage.ts"
import { ssr, textOf } from "../kit-harness.ts"

// The team chat's sample service: unread counts that only direct attention earns, activity with real
// counts, threads sent to the channel too, mark unread, search scopes, and the worst-case fixture.

const at = "2026-12-02T12:00:00.000Z"
const run = <A, E>(effect: Effect.Effect<A, E, Chat>, fixture: "sample" | "worst" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Chat.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, fixture)))))))

describe("team chat: the sample workspace", () => {
	it("counts DMs and mentions, and keeps muted channels quiet", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const workspace = yield* chat.workspace
			const rows = workspace.sections.flatMap((s) => s.rows)
			const row = (id: string) => rows.find((r) => r.id === id)!
			expect(workspace.dms).toBe(3)
			expect(row("design-crit")).toMatchObject({ unread: true, mentions: 1 })
			expect(row("eng-platform").mentions).toBeUndefined()
			expect(row("random")).toMatchObject({ muted: true, unread: true })
			expect(row("dm-mira").unread).toBeUndefined()
		})))

	it("runs slash commands: topic, rename, invite, status, dnd, and a reminder the Reminders app says when due", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const slash = (conversation: string, command: string, rest: string) => chat.slash({ conversation, command, rest, at })
			expect(yield* slash("design-crit", "topic", "Wednesday crit at 2")).toBe("Set the topic.")
			expect(yield* slash("design-crit", "rename", "Design Review")).toBe("Renamed the channel #design-review.")
			expect((yield* Effect.flip(slash("design-crit", "rename", "random"))).reason).toBe("#random already exists.")
			expect((yield* Effect.flip(slash("dm-ben", "topic", "x"))).reason).toBe("/topic works in a channel.")
			expect(yield* slash("design-crit", "invite", "@Sam Lee and @Ben Okafor")).toMatch(/^Added .*Sam Lee/u)
			const channel = (yield* chat.workspace).conversations.find((c) => c.id === "design-crit")!
			expect(channel).toMatchObject({ name: "design-review", topic: "Wednesday crit at 2" })
			expect(channel.members).toContain("sam")
			expect(yield* slash("general", "status", "🌮 Lunch")).toBe("Set your status.")
			expect((yield* chat.me).person.status).toMatchObject({ emoji: "🌮", text: "Lunch" })
			expect(yield* slash("general", "dnd", "30 minutes")).toMatch(/^Notifications paused until /u)
			expect((yield* chat.me).pausedUntil).toBe("2026-12-02T12:30:00.000Z")
			expect(yield* slash("general", "remind", "me to stretch in 20 minutes")).toMatch(/^I'll remind you to stretch, /u)
			expect((yield* Effect.flip(slash("general", "remind", "me to stretch"))).reason).toMatch(/^Say what and when/u)
			yield* chat.deliverDue("2026-12-02T12:21:00.000Z")
			const said = yield* chat.conversation("app-reminders", 20)
			expect(said.messages.map((m) => m.body)).toEqual(["Reminder: stretch"])
		})))

	it("notifies on keywords, keeps quiet hours, and counts the badge", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const before = unreadBadge((yield* chat.workspace).sections)
			const prefs = (yield* chat.me).prefs
			yield* chat.setPrefs({ ...prefs, keywords: [] })
			expect(unreadBadge((yield* chat.workspace).sections)).toBeLessThanOrEqual(before)
			expect((yield* chat.activity).items.some((i) => i.keyword !== undefined)).toBe(false)
			// all day long: quiet now, and the reader shows as do not disturb
			yield* chat.setPrefs({ ...prefs, quiet: { on: true, from: "00:00", to: "23:59" } })
			const me = yield* chat.me
			expect(me.person.presence).toBe("dnd")
		})))

	it("keeps the workspace's settings: suspends someone, makes a team, and refuses what isn't the reader's to change", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.changeSettings({ _tag: "Suspend", person: "sam", suspended: true })
			yield* chat.changeSettings({ _tag: "CreateTeam", name: "Support" })
			const settings = yield* chat.settings
			expect(settings.members.find((m) => m.id === "sam")?.suspended).toBe(true)
			expect(settings.teams.map((t) => t.name)).toContain("Support")
			const refused = yield* Effect.flip(chat.changeSettings({ _tag: "Role", person: "dana", role: "member" }))
			expect(refused.reason).toBe("Only an owner can change an owner, or make someone owner.")
		})))

	it("says who else has a canvas open: its last writer editing, with a teammate", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const [first] = yield* Stream.runCollect(Stream.take(chat.canvasViewers("launch-q3"), 1))
			expect(first?.[0]).toMatchObject({ name: "Priya Nair", doing: "editing" })
			expect(first?.length).toBe(2)
			expect(yield* Stream.runCollect(Stream.take(chat.canvasViewers("general"), 1))).toEqual([[]])
		})))

	it("marks a DM whose person is in the huddle", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const rows = (yield* chat.workspace).sections.flatMap((s) => s.rows)
			expect(rows.find((r) => r.id === "dm-mira")?.inCall).toBe(true)
			expect(rows.find((r) => r.id === "dm-ben")?.inCall).toBeUndefined()
		})))

	it("lists 4 mentions, 3 keyword hits, 2 threads and 2 reacted-to messages as activity", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const { items } = yield* chat.activity
			const count = (kind: string) => items.filter((i) => i.kind === kind).length
			expect([count("mention"), count("thread"), count("reaction")]).toEqual([7, 2, 2])
			// three of the mentions are the reader's keyword, said without naming them
			expect(items.filter((i) => i.keyword === "pricing page")).toHaveLength(3)
			yield* chat.markActivityRead(items.filter((i) => i.kind === "thread").map((i) => i.id))
			expect((yield* chat.activity).items.filter((i) => i.kind === "thread" && i.unread)).toHaveLength(0)
		})))

	it("follows a thread to hear its replies, unfollows one to stop, and a reply follows again", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const threads = Effect.map(chat.activity, ({ items }) => items.filter((i) => i.kind === "thread").map((i) => i.id).sort())
			expect(yield* threads).toEqual(["thread:design-crit-2", "thread:eng-platform-2"])
			expect((yield* chat.thread("incidents", "incidents-2")).following).toBe(false)
			expect((yield* chat.thread("design-crit", "design-crit-2")).following).toBe(true)
			yield* chat.followThread({ parent: "design-crit-2", on: false })
			yield* chat.followThread({ parent: "incidents-2", on: true })
			expect(yield* threads).toEqual(["thread:eng-platform-2", "thread:incidents-2"])
			expect((yield* chat.thread("incidents", "incidents-2")).following).toBe(true)
			yield* chat.post({ id: "m-follow", conversation: "design-crit", parent: "design-crit-2", body: "Back on this one.", at: "2026-12-01T10:00:00.000Z" })
			expect((yield* chat.thread("design-crit", "design-crit-2")).following).toBe(true)
		})))

	it("lists followed threads newest reply first, counts what's new, and reads them all", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const threads = yield* chat.threads
			expect(threads.map((t) => [t.parent.id, t.replies, t.unread])).toEqual([["eng-platform-2", 6, 2], ["design-crit-2", 3, 1]])
			expect(threads[0]!.people.map((p) => p.id)).toEqual(["dana", "ben", "maya"])
			expect((yield* chat.workspace).threads).toBe(2)
			// replying reads the thread
			yield* chat.post({ id: "m-threads", conversation: "design-crit", parent: "design-crit-2", body: "On it.", at: "2026-12-01T10:00:00.000Z" })
			expect((yield* chat.threads).map((t) => [t.parent.id, t.unread])).toEqual([["design-crit-2", 0], ["eng-platform-2", 2]])
			yield* chat.markAllThreadsRead
			expect((yield* chat.threads).every((t) => t.unread === 0)).toBe(true)
			expect((yield* chat.workspace).threads).toBe(0)
		})))

	it("rings the people asked into a huddle, keeps its chat in a thread, and starts a new one with its own", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const call = (yield* chat.workspace).call!
			expect(call).toMatchObject({ conversation: "design-crit", invited: ["theo"], chat: "design-crit-huddle", said: 2 })
			expect((yield* Effect.flip(chat.inviteToCall(["theo"]))).reason).toBe("They're already in the huddle.")
			yield* chat.inviteToCall(["ben", "mira"])
			expect((yield* chat.workspace).call!.invited).toEqual(["theo", "ben"])
			yield* chat.joinCall("design-crit", "2026-11-30T13:46:00.000Z")
			expect((yield* chat.workspace).call!.participants.map((p) => p.id)).toContain("maya")
			yield* chat.leaveCall
			// a fresh huddle elsewhere posts its start, and that message holds its chat
			yield* chat.joinCall("general", "2026-11-30T13:50:00.000Z")
			const fresh = (yield* chat.workspace).call!
			expect(fresh).toMatchObject({ conversation: "general", said: 0 })
			const started = (yield* chat.conversation("general", 60)).messages.find((m) => m.id === fresh.chat)
			expect(started?.body).toBe("Started a huddle")
		})))

	it("knows how far the others have read: their mark, or what they last wrote", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const detail = yield* chat.conversation("design-crit", 60)
			const at = Object.fromEntries(detail.readers.map((r) => [r.actor.id, r.lastRead]))
			expect(at).toMatchObject({ theo: "design-crit-3", mira: "design-crit-huddle", dana: "design-crit-6", priya: "design-crit-6" })
			expect(at).not.toHaveProperty("maya")
			expect((yield* chat.conversation("dm-mira", 60)).readers).toEqual([{ actor: { id: "mira", name: "Mira Patel", kind: "person" }, lastRead: "dm-mira-2" }])
		})))

	it("sends a thread reply to the channel too, and marks it read", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.post({ conversation: "eng-platform", parent: "eng-platform-2", broadcast: true, id: "x1", body: "On it", at })
			const detail = yield* chat.conversation("eng-platform", 60)
			expect(detail.messages.at(-1)).toMatchObject({ id: "x1-c", body: "On it", fromThread: { parent: "eng-platform-2" } })
			expect(detail.messages.find((m) => m.id === "eng-platform-2")?.replies?.count).toBe(7)
			expect(detail.lastRead).toBe("x1-c")
		})))

	it("marks a message unread, and deletes a message that started a thread into a placeholder", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.markUnread({ conversation: "general", message: "general-2" })
			expect((yield* chat.conversation("general", 60)).lastRead).toBe("general-1")
			yield* chat.remove("eng-platform-2")
			const kept = (yield* chat.conversation("eng-platform", 60)).messages.find((m) => m.id === "eng-platform-2")
			expect(kept).toMatchObject({ deleted: true, body: "" })
		})))

	it("pins a message for everyone, and unpins it", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const pinned = (yield* chat.conversation("design-crit", 60)).messages.filter((m) => m.pinned === true).map((m) => m.id)
			expect(pinned).toEqual(["design-crit-5"])
			yield* chat.pin({ message: "design-crit-2", on: true })
			yield* chat.pin({ message: "design-crit-5", on: false })
			expect((yield* chat.conversation("design-crit", 60)).messages.filter((m) => m.pinned === true).map((m) => m.id)).toEqual(["design-crit-2"])
		})))

	it("loads a window around a linked message far back, both ways, and reaches the newest as it grows", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			// read to the end, so the page doesn't reach back to a "New" line
			yield* chat.markRead({ conversation: "general", message: null })
			const newest = yield* chat.conversation("general", 2)
			expect(newest.messages.some((m) => m.id === "general-1")).toBe(false)
			const linked = yield* chat.conversation("general", 2, "general-1", 1)
			expect(linked.messages.map((m) => m.id)).toEqual(["general-1", "general-2"])
			expect(linked.later).toBe(true)
			const grown = yield* chat.conversation("general", 2, "general-1", 1_000)
			expect(grown.messages.some((m) => m.id === "general-1")).toBe(true)
			expect(grown.messages.at(-1)?.id).toBe(newest.messages.at(-1)?.id)
			expect(grown.later).toBeUndefined()
		})))

	it("forwards a message with a note, quoting it with a link back", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.post({ conversation: "design-crit", id: "fwd-1", body: "Worth a look", at, forward: "general-1" })
			const sent = (yield* chat.conversation("design-crit", 200)).messages.find((m) => m.id === "fwd-1")
			expect(sent?.body).toBe("Worth a look")
			expect(sent?.forwarded).toMatchObject({ where: "#general", href: "/c/general?m=general-1" })
			yield* chat.post({ conversation: "general", id: "fwd-2", body: "", at, forward: "fwd-1" })
			const again = (yield* chat.conversation("general", 200)).messages.find((m) => m.id === "fwd-2")
			expect(again?.forwarded?.where).toBe("#design-crit")
			yield* chat.remove("general-1")
			expect(yield* Effect.flip(chat.post({ conversation: "random", id: "fwd-3", body: "", at, forward: "general-1" }))).toMatchObject({ reason: "That message is gone, so it can’t be forwarded." })
		})))

	it("joins, leaves and creates channels, and keeps posting for members", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const inSidebar = (id: string) => Effect.map(chat.workspace, (w) => w.sections.some((sec) => sec.rows.some((r) => r.id === id)))
			expect(yield* inSidebar("data-science")).toBe(false)
			expect(yield* Effect.flip(chat.post({ conversation: "data-science", id: "ds-x", body: "hi", at }))).toMatchObject({ reason: "Join #data-science to post in it." })
			yield* chat.join("data-science")
			expect(yield* inSidebar("data-science")).toBe(true)
			yield* chat.post({ conversation: "data-science", id: "ds-y", body: "hi", at })
			yield* chat.leave("data-science")
			expect(yield* inSidebar("data-science")).toBe(false)
			expect(yield* Effect.flip(chat.leave("general"))).toMatchObject({ reason: "Everyone is in #general." })
			expect(yield* Effect.flip(chat.join("hiring"))).toMatchObject({ reason: "Only invited people can join that channel." })
			const id = yield* chat.createChannel({ name: "Launch Q4", private: true, topic: " The Q4 launch " })
			expect(id).toBe("launch-q4")
			expect((yield* chat.workspace).conversations.find((c) => c.id === id)).toMatchObject({ name: "launch-q4", kind: "private", topic: "The Q4 launch", memberCount: 1 })
			expect(yield* inSidebar(id)).toBe(true)
			expect(yield* Effect.flip(chat.createChannel({ name: "#launch-q4", private: false, topic: "" }))).toMatchObject({ reason: "#launch-q4 already exists." })
			expect(channelNameOf("  #Big News_2027!! ")).toBe("big-news-2027")
			yield* chat.addMembers("eng-platform", ["rosa", "ben", "nobody"])
			expect((yield* chat.workspace).conversations.find((c) => c.id === "eng-platform")).toMatchObject({ memberCount: 24 })
			expect(yield* Effect.flip(chat.addMembers("general", ["rosa"]))).toMatchObject({ reason: "Everyone is in #general." })
			expect(yield* Effect.flip(chat.addMembers("book-club", ["rosa"]))).toMatchObject({ reason: "Join #book-club to add people." })
		})))

	it("edits a channel's name, topic and purpose, archives and unarchives it, and deletes it", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const find = (id: string) => Effect.map(chat.workspace, (w) => w.conversations.find((c) => c.id === id))
			const inSidebar = (id: string) => Effect.map(chat.workspace, (w) => w.sections.some((sec) => sec.rows.some((r) => r.id === id)))
			yield* chat.changeChannel("design-crit", { _tag: "Edit", name: "Design Review", topic: " Wednesdays at 2 ", purpose: "" })
			expect(yield* find("design-crit")).toMatchObject({ name: "design-review", topic: "Wednesdays at 2" })
			expect((yield* find("design-crit"))?.purpose).toBeUndefined()
			expect(yield* Effect.flip(chat.changeChannel("design-crit", { _tag: "Edit", name: "random", topic: "", purpose: "" }))).toMatchObject({ reason: "#random already exists." })
			expect(yield* Effect.flip(chat.changeChannel("general", { _tag: "Edit", name: "everyone", topic: "", purpose: "" }))).toMatchObject({ reason: "#general keeps its name." })
			expect(yield* Effect.flip(chat.changeChannel("book-club", { _tag: "Archive", archived: true }))).toMatchObject({ reason: "Join the channel to change it." })
			expect(yield* Effect.flip(chat.changeChannel("general", { _tag: "Delete" }))).toMatchObject({ reason: "#general stays: everyone is in it." })

			yield* chat.changeChannel("eng-platform", { _tag: "Archive", archived: true })
			expect(yield* inSidebar("eng-platform")).toBe(false)
			expect(yield* Effect.flip(chat.post({ conversation: "eng-platform", id: "ep-x", body: "hi", at }))).toMatchObject({ reason: "#eng-platform is archived." })
			expect((yield* chat.conversation("eng-platform", 60)).messages.length).toBeGreaterThan(0)
			yield* chat.changeChannel("eng-platform", { _tag: "Archive", archived: false })
			expect(yield* inSidebar("eng-platform")).toBe(true)
			expect((yield* find("offsite-2026"))?.archived).toBe(true)
			yield* chat.changeChannel("offsite-2026", { _tag: "Archive", archived: false })
			expect(yield* inSidebar("offsite-2026")).toBe(true)

			yield* chat.changeChannel("sales-deals", { _tag: "Delete" })
			expect(yield* find("sales-deals")).toBeUndefined()
			expect(yield* inSidebar("sales-deals")).toBe(false)
			expect((yield* chat.saved).some((s) => s.conversation === "sales-deals")).toBe(false)
		})))

	it("archiving a channel ends its huddle, and nobody starts one there", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			expect((yield* chat.workspace).call?.conversation).toBe("design-crit")
			yield* chat.changeChannel("design-crit", { _tag: "Archive", archived: true })
			expect((yield* chat.workspace).call).toBeNull()
			yield* chat.joinCall("design-crit", at)
			expect((yield* chat.workspace).call).toBeNull()
			yield* chat.changeChannel("design-crit", { _tag: "Archive", archived: false })
			yield* chat.joinCall("design-crit", at)
			expect((yield* chat.workspace).call?.conversation).toBe("design-crit")
		})))

	it("asks about a conversation: offers wait for Confirm, a confirmed post can be undone, a declined one never happens", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const thread = () => chat.askThread("launch-q3")
			expect((yield* thread()).messages).toEqual([])
			yield* chat.ask({ conversation: "launch-q3", parent: null, question: "Post: Hero shots are final", at })
			const offered = (yield* thread()).changes[0]!
			expect(offered).toMatchObject({ title: "Post in #launch-q3", status: "proposed", target: { id: "launch-q3" } })
			const before = (yield* chat.conversation("launch-q3", 60)).messages.length
			yield* chat.answerAsk({ conversation: "launch-q3", changes: [offered.id], answer: "accept", at })
			expect((yield* chat.conversation("launch-q3", 60)).messages.at(-1)).toMatchObject({ body: "Hero shots are final" })
			expect(yield* Effect.flip(chat.answerAsk({ conversation: "launch-q3", changes: [offered.id], answer: "accept", at }))).toMatchObject({ reason: "That was already answered." })
			yield* chat.answerAsk({ conversation: "launch-q3", changes: [offered.id], answer: "undo", at })
			expect((yield* chat.conversation("launch-q3", 60)).messages.filter((m) => m.deleted !== true).length).toBe(before)
			expect((yield* thread()).changes[0]!.status).toBe("undone")

			yield* chat.ask({ conversation: "launch-q3", parent: null, question: "Remind me about this", at })
			const remind = (yield* thread()).changes[1]!
			yield* chat.answerAsk({ conversation: "launch-q3", changes: [remind.id], answer: "dismiss", at })
			expect((yield* thread()).changes[1]!.status).toBe("dismissed")
			expect((yield* thread()).messages.filter((m) => m.actor.id === "scout")).toHaveLength(2)
			expect(yield* Effect.flip(chat.ask({ conversation: "launch-q3", parent: null, question: "  ", at }))).toMatchObject({ reason: "Write a question." })
		})))

	it("opens the DM or group that exists, or starts one", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			expect(yield* chat.openDm(["ben"])).toBe("dm-ben")
			expect(yield* chat.openDm(["dana", "mira"])).toBe("group-review")
			const id = yield* chat.openDm(["rosa", "sam", "rosa"])
			expect((yield* chat.workspace).conversations.find((c) => c.id === id)).toMatchObject({ kind: "group", name: "Rosa Alvarez, Sam Lee", memberCount: 3 })
			expect(yield* chat.openDm(["sam", "rosa"])).toBe(id)
			expect(yield* Effect.flip(chat.openDm([]))).toMatchObject({ reason: "Pick at least one person." })
		})))

	it("refuses a post where only admins write", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const refused = yield* Effect.flip(chat.post({ conversation: "announcements", id: "x2", body: "hi", at }))
			expect(refused.reason).toBe("Only admins can post here.")
		})))

	it("searches with scopes", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			expect(parseSearchQuery("launch from:@maya has:file")).toEqual({ text: "launch", scopes: { "from:": ["@maya"], "has:": ["file"] } })
			const byMira = yield* chat.search("pricing from:@mira")
			expect(byMira.results.every((r) => r.source !== "Messages" || r.title.startsWith("Mira Patel"))).toBe(true)
			const files = yield* chat.search("has:file in:#design-crit")
			expect(files.results.filter((r) => r.source === "Files").map((r) => r.title)).toContain("pricing-v4-desktop.png")
		})))

	it("schedules a message, edits it, and sends it when its time comes", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.schedule({ id: "s1", conversation: "general", parent: null, body: "Lunch at noon", at: "2099-01-01T12:00:00.000Z" })
			yield* chat.reschedule({ id: "s1", body: "Lunch at one", at: "2099-01-01T13:00:00.000Z" })
			expect((yield* chat.workspace).scheduled).toBe(3)
			expect(yield* chat.deliverDue("2000-01-01T00:00:00.000Z")).toBe(false)
			expect(yield* chat.deliverDue("2099-01-01T13:00:00.000Z")).toBe(true)
			const general = yield* chat.conversation("general", 60)
			expect(general.messages.at(-1)).toMatchObject({ id: "s1-sent", body: "Lunch at one" })
			expect((yield* chat.scheduled).some((s) => s.id === "s1")).toBe(false)
			const refused = yield* Effect.flip(chat.schedule({ id: "s2", conversation: "announcements", parent: null, body: "hi", at }))
			expect(refused.reason).toBe("Only admins can post here.")
		})))

	it("answers an agent where it was asked, citing messages, and files a list item", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.askAgent({ conversation: "sales-deals", parent: null, agent: "scout", question: "@Scout what discount can a two-year deal get?", id: "a1", at })
			const answer = (yield* chat.conversation("sales-deals", 60)).messages.at(-1)!
			expect(answer).toMatchObject({ id: "a1", actor: { id: "scout", kind: "agent" } })
			expect(answer.body).toContain("up to 10%")
			expect(answer.body).toMatch(/Sources: \[1\. /u)
			yield* chat.askAgent({ conversation: "launch-q3", parent: "launch-q3-4", agent: "dispatch", question: "@Dispatch add press kit review", id: "a2", at })
			expect((yield* chat.thread("launch-q3", "launch-q3-4")).replies.at(-1)?.actor.id).toBe("dispatch")
			expect((yield* chat.tools("launch-q3")).list?.items.at(-1)?.title).toBe("Press kit review")
		})))

	it("counts the same conversations in the sidebar's Unreads as on the Unreads page", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const groups = yield* chat.unreads
			expect(groups.length).toBeGreaterThan(0)
			expect((yield* chat.workspace).unreads).toBe(groups.length)
		})))

	it("summarizes a channel and everything unread, citing each point", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const recap = yield* chat.recap({ conversation: "eng-platform", parent: null })
			expect(recap.title).toBe("Summary of #eng-platform")
			expect(recap.points.every((p) => p.cites.every((n) => recap.citations[n - 1] !== undefined))).toBe(true)
			const all = yield* chat.recap({ conversation: null, parent: null })
			expect(all.scope).toMatch(/unread messages from \d+ people in \d+ conversations/u)
			yield* chat.markAllRead
			expect((yield* chat.unreads)).toHaveLength(0)
		})))

	it("tells the reader as someone in a DM comes back, reacts, types, then writes back", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const heard = yield* Effect.forkChild(Stream.runCollect(Stream.take(chat.events, 5)))
			yield* Effect.yieldNow
			yield* chat.post({ conversation: "dm-ben", id: "p1", body: "Quick call?", at })
			yield* Effect.yieldNow
			expect((yield* chat.conversation("dm-ben", 60)).messages.at(-1)?.id).toBe("p1")
			yield* TestClock.adjust("3 seconds")
			const events = yield* Fiber.join(heard)
			const said = (e: ChatEvent) => {
				switch (e._tag) {
					case "Typing": return `${e.actor.name} ${e.on ? "typing" : "stopped"}`
					case "Posted": return `${e.actor.name} posted ${e.message}`
					case "Reacted": return `${e.actor.name} reacted ${e.emoji} to ${e.message}`
					case "PresenceChanged": return `${e.person} is ${e.presence}`
					default: return e._tag
				}
			}
			expect(Array.from(events, said)).toEqual([
				"ben is active", "Ben Okafor reacted 👀 to p1", "Ben Okafor typing", "Ben Okafor stopped", "Ben Okafor posted p1-re",
			])
			const messages = (yield* chat.conversation("dm-ben", 60)).messages
			expect(messages.at(-1)).toMatchObject({ id: "p1-re", body: "Great, starting one now." })
			expect(messages.at(-2)?.reactions).toMatchObject([{ emoji: "👀", count: 1, names: ["Ben Okafor"] }])
			expect((yield* chat.workspace).people.find((p) => p.id === "ben")?.presence).toBe("active")
			expect(events.filter(changesData)).toHaveLength(3)
		}).pipe(Effect.provide(Chat.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise))

	it("holds a placeholder for each link while its preview loads, then the preview", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.post({ id: "m-link", conversation: "design-crit", body: "See https://example.com/pricing-v5 and https://docs.example.com/specs", at: "2026-12-01T10:00:00.000Z" })
			const posted = () => chat.conversation("design-crit", 60).pipe(Effect.map((c) => c.messages.find((m) => m.id === "m-link")!))
			yield* TestClock.adjust("10 millis")
			expect(yield* posted()).toMatchObject({ unfurling: ["https://example.com/pricing-v5", "https://docs.example.com/specs"] })
			expect((yield* posted()).links).toBeUndefined()
			yield* TestClock.adjust("1 second")
			const loaded = yield* posted()
			expect(loaded.unfurling).toBeUndefined()
			expect(loaded.links?.map((l) => l.site)).toEqual(["example.com", "docs.example.com"])
		}).pipe(Effect.provide(Chat.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise))

	it("calls a person: busy in a huddle, no answer when away and a call back, picked up when free", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const ring = () => Effect.map(chat.workspace, (w) => w.ring)
			// Mira is in the huddle
			yield* chat.callPerson({ conversation: "dm-mira", video: false, at })
			expect(yield* ring()).toMatchObject({ direction: "outgoing", person: "mira", status: "busy" })
			yield* chat.endRing
			expect(yield* ring()).toBeNull()
			expect(yield* Effect.flip(chat.callPerson({ conversation: "general", video: false, at }))).toMatchObject({ reason: "Calls are between two people." })

			// the camera is off until the reader turns it on: the first video call fails and says so
			yield* chat.callPerson({ conversation: "dm-ben", video: true, at })
			expect(yield* ring()).toMatchObject({ status: "failed", reason: expect.stringContaining("Camera access is off") })
			yield* chat.endRing

			// Ben is away: it rings out, and he calls back once it's put away
			yield* chat.callPerson({ conversation: "dm-ben", video: true, at })
			expect(yield* ring()).toMatchObject({ status: "ringing", video: true })
			yield* TestClock.adjust("8 seconds")
			expect(yield* ring()).toMatchObject({ status: "missed" })
			yield* chat.endRing
			yield* TestClock.adjust("8 seconds")
			expect(yield* ring()).toMatchObject({ direction: "incoming", person: "ben", status: "ringing" })
			yield* chat.answerRing({ accept: true, video: true, at })
			const call = (yield* chat.workspace).call
			expect(call).toMatchObject({ conversation: "dm-ben", participants: [{ id: "maya", video: true }, { id: "ben", video: true }] })
			expect(yield* ring()).toBeNull()
			expect(yield* Effect.flip(chat.callPerson({ conversation: "dm-theo", video: false, at }))).toMatchObject({ reason: "Leave the call you're in first." })
			// sharing the screen is off at first too, then works once turned on
			expect(yield* Effect.flip(chat.useDevice("screen"))).toMatchObject({ reason: expect.stringContaining("Screen sharing is off") })
			yield* chat.useDevice("screen")
			yield* chat.useDevice("camera")
			yield* chat.leaveCall
			expect((yield* chat.workspace).call).toBeNull()

			// someone free picks up after a few rings
			const lena = yield* chat.openDm(["lena"])
			yield* chat.callPerson({ conversation: lena, video: false, at })
			yield* TestClock.adjust("3 seconds")
			expect((yield* chat.workspace).call).toMatchObject({ conversation: lena })
		}).pipe(Effect.provide(Chat.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise))

	it("previews up to three links a moment after posting, until the author removes them", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const body = "Specs: https://design.northwind.dev/files/pricing-v4 and https://docs.northwind.dev/launch/q3, again https://docs.northwind.dev/launch/q3. Also https://a.example/x https://b.example/y"
			const last = Effect.map(chat.conversation("general", 60), (d) => d.messages.find((m) => m.id === "lp1"))
			yield* chat.post({ conversation: "general", id: "lp1", body, at })
			yield* Effect.yieldNow
			expect((yield* last)?.links).toBeUndefined()
			yield* TestClock.adjust("1 second")
			const shown = yield* last
			expect(shown?.links?.map((l) => l.title)).toEqual(["Pricing v4: mobile", "Q3 launch plan", "x"])
			expect(shown?.actions?.map((a) => a.id)).toEqual(["remove-preview"])
			yield* chat.act({ message: "lp1", action: "remove-preview", at })
			expect((yield* last)?.links).toBeUndefined()
			yield* chat.edit({ id: "lp1", body: `${body} https://c.example/z` })
			expect((yield* last)?.links).toBeUndefined()
			// someone else's previews stay
			const theirs = (yield* chat.conversation("general", 60)).messages.find((m) => m.actor.id !== "maya" && (m.links ?? []).length > 0)
			if (theirs !== undefined) {
				expect(theirs.actions?.some((a) => a.id === "remove-preview") ?? false).toBe(false)
				yield* chat.act({ message: theirs.id, action: "remove-preview", at })
				expect((yield* chat.conversation("general", 60)).messages.find((m) => m.id === theirs.id)?.links).toEqual(theirs.links)
			}
		}).pipe(Effect.provide(Chat.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise))

	it("reads a conversation in English, with each message's original a press away", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const message = (id: string) => Effect.map(chat.conversation("office-lisbon", 60), (d) => d.messages.find((m) => m.id === id))
			const before = yield* chat.conversation("office-lisbon", 60)
			expect(before).toMatchObject({ translating: false, foreign: "Portuguese" })
			expect((yield* message("office-lisbon-3"))?.translated).toBeUndefined()
			yield* chat.translate({ conversation: "office-lisbon", on: true })
			expect(yield* message("office-lisbon-3")).toMatchObject({ body: "Good morning! The coffee machine on the third floor works again.", translated: { from: "Portuguese" }, actions: [{ id: "show-original" }] })
			// English stays as written
			expect((yield* message("office-lisbon-2"))?.translated).toBeUndefined()
			yield* chat.act({ message: "office-lisbon-3", action: "show-original", at })
			expect(yield* message("office-lisbon-3")).toMatchObject({ body: "Bom dia! A máquina de café do terceiro piso voltou a funcionar.", actions: [{ id: "show-translation" }] })
			yield* chat.translate({ conversation: "office-lisbon", on: false })
			yield* chat.translate({ conversation: "office-lisbon", on: true })
			expect((yield* message("office-lisbon-3"))?.translated).toEqual({ from: "Portuguese" })
			expect((yield* chat.conversation("general", 60)).foreign).toBeNull()
		})))

	it("answers a question at the top of search, with the messages it read", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const { answer } = yield* chat.search("when does the press embargo lift")
			expect(answer?.text).toContain("9 AM Eastern")
			expect(answer?.citations.length).toBeGreaterThan(0)
			expect((yield* chat.search("embargo")).answer).toBeNull()
		})))
})

describe("team chat: presence", () => {
	it("says where a DM's other person is, and their local time", () =>
		run(Effect.gen(function* () {
			const { people, call, conversations } = yield* (yield* Chat).workspace
			const person = (id: string) => people.find((p) => p.id === id)!
			const now = "2026-11-30T15:00:00.000Z"
			expect(presenceLine(person("ben"), call, conversations, now, "en-US")).toBe("Away · 3:00 PM their time")
			expect(presenceLine(person("mira"), call, conversations, now, "en-US")).toBe("In a huddle in #design-crit · 10:00 AM their time")
			expect(presenceLine(person("sam"), null, conversations, now, "en-US")).toBe("Offline · 8:00 AM their time")
			expect(huddleText("ben", call, conversations)).toBeNull()
			expect(presenceLine({ ...person("dana"), presence: "dnd", timeZone: undefined }, null, conversations, now)).toBe("Do not disturb")
		})))
})

describe("team chat: the worst case", () => {
	it("holds 1,000 messages, a crowd and long names, a page at a time", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const workspace = yield* chat.workspace
			expect(workspace.conversations.find((c) => c.id === "general")?.memberCount).toBe(1284)
			// the page reaches back to the "New" line, 100 back, and ten before it
			const page = yield* chat.conversation("load-test", 60)
			expect(page.messages).toHaveLength(111)
			expect(page.messages[0]?.id).toBe("load-890")
			expect(page.more).toBe(true)
			expect((yield* chat.conversation("load-test", 1000)).more).toBe(false)
		}), "worst"))
})

describe("team chat: the huge sample", () => {
	// 50,000 messages in #firehose and 500 channels: the sidebar's counts and Activity are read after
	// every post, so a post reads only what is new, not every message again
	it("reads the sidebar and Activity after a post in a few milliseconds, and finds what the post brought", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const timed = <A, E>(read: Effect.Effect<A, E>) => Effect.gen(function* () {
				const start = performance.now()
				yield* read
				return performance.now() - start
			})
			const prefs = (yield* chat.me).prefs
			yield* chat.setPrefs({ ...prefs, keywords: [...prefs.keywords, "drained"] })
			yield* chat.workspace
			const keywordHits = Effect.map(chat.activity, ({ items }) => items.filter((i) => i.keyword === "drained").length)
			expect(yield* keywordHits).toBe(0)
			const times: Array<number> = []
			for (let i = 0; i < 5; i++) {
				yield* chat.post({ id: `m-huge-${i}`, conversation: "firehose", body: `Post ${i}`, at })
				times.push(yield* timed(chat.workspace), yield* timed(chat.activity))
			}
			expect(times.toSorted((a, b) => a - b)[5]).toBeLessThan(25)
			// the crowd posts "Update n: shard i drained." into the channel and its long thread
			yield* TestClock.adjust("10 seconds")
			expect(yield* keywordHits).toBeGreaterThanOrEqual(2)
			// a new keyword reads every message again: "Retro notes are up" is one line in 13
			yield* chat.setPrefs({ ...prefs, keywords: ["retro"] })
			expect((yield* chat.activity).items.filter((i) => i.keyword === "retro").length).toBeGreaterThan(3_000)
		}).pipe(Effect.scoped, Effect.provide(Chat.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, "huge"), TestClock.layer())), Effect.runPromise), 30_000)
})

describe("team chat: a conversation's files", () => {
	it("lists files newest first and narrows them by kind and by who shared", () =>
		run(Effect.gen(function* () {
			const chat = yield* Chat
			const { messages } = yield* chat.conversation("design-crit", 60)
			const all = sharedFiles(messages)
			expect(all.map((f) => f.file.name)).toEqual(["table-on-a-phone.png", "Pricing copy - final - v7 (Theo's edits).docx", "pricing-v4-desktop.png", "pricing-v4-mobile.png"])
			expect(kindChoices(all, anyFile).map((c) => [c.kind, c.count])).toEqual([["images", 3], ["documents", 1]])
			expect(sharerChoices(all).map((s) => s.actor.name)[0]).toBe("Mira Patel")
			const mira = sharerChoices(all)[0]!.actor.id
			expect(filterFiles(all, { kind: "images", from: mira }).map((f) => f.file.id)).toEqual(["pricing", "pricing-mobile"])
			expect(kindChoices(all, { kind: null, from: mira }).map((c) => c.kind)).toEqual(["images"])
			expect(noFilesText({ kind: "documents", from: mira }, all)).toBe("No documents from Mira Patel.")
			expect(imageItems(all)[0]).toMatchObject({ id: "dense-table", width: 640, height: 400, caption: "table-on-a-phone.png" })
			expect(fileKind({ name: "q3.xlsx", type: "" })).toBe("spreadsheets")
			expect(fileKind({ name: "notes", type: "application/zip" })).toBe("other")
		})))
})

describe("team chat: notification rules", () => {
	it("matches keywords whole and in any case", () => {
		expect(keywordIn("The new Pricing Page is up", ["pricing page"])).toBe("pricing page")
		expect(keywordIn("pricingpages are out", ["pricing page"])).toBeNull()
		expect(keywordIn("ask about the brand kit, please", ["Brand kit"])).toBe("Brand kit")
		expect(keywordIn("c++ is back", ["c++"])).toBe("c++")
	})

	it("checks a message's words with a pattern only when the keyword's letters are in it", () => {
		const tested = vi.spyOn(RegExp.prototype, "test")
		try {
			for (let i = 0; i < 1_000; i++) keywordIn(`Deploy ${i} of api-gateway finished.`, ["pricing page", "brand kit"])
			// a channel of 50,000 messages took a second on a phone when each ran both patterns
			expect(tested).not.toHaveBeenCalled()
			expect(keywordIn("Shipping the PRICING PAGE today", ["pricing page"])).toBe("pricing page")
		} finally {
			tested.mockRestore()
		}
	})

	it("reads quiet hours in the reader's zone, across midnight", () => {
		const quiet = { on: true, from: "22:00", to: "08:00" }
		// 13:45 UTC is 5:45 in Los Angeles and 14:45 in Berlin
		expect(isQuiet(quiet, "2026-11-30T13:45:00.000Z", "America/Los_Angeles")).toBe(true)
		expect(isQuiet(quiet, "2026-11-30T13:45:00.000Z", "Europe/Berlin")).toBe(false)
		expect(isQuiet({ ...quiet, on: false }, "2026-11-30T13:45:00.000Z", "America/Los_Angeles")).toBe(false)
		expect(isQuiet({ on: true, from: "09:00", to: "17:00" }, "2026-11-30T13:45:00.000Z", "Europe/Berlin")).toBe(true)
	})
})

describe("a screen still on its way", () => {
	it("holds its place with grey rows rather than an empty page", async () => {
		const notifications = textOf(await ssr(TeamChat, { route: TeamChatRoute.Notifications() }, { budget: 0 }))
		expect(notifications).toContain("Loading notification settings")
		const channels = textOf(await ssr(ChannelsPage, { me: "maya", conversations: [], loading: true }))
		expect(channels).toContain("Loading channels")
		expect(channels).not.toContain("No channels here yet")
	}, 60_000)
})
