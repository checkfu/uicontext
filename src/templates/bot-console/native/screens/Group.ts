import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { PersonaAvatar } from "../../../../native/Persona.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, mentionedIn, newestFrom } from "../../domain/Bot.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { WatchBots, WatchGroups } from "../../queries/WatchBots.ts"
import { WatchGroupSession } from "../../queries/WatchSession.ts"
import { MarkGroupSeen, MessageGroup } from "../commands.ts"
import { ConversationEntry } from "./Entries.ts"

// A group on a phone: several bots and you in one conversation. Each reply sits under its bot's face and
// name; while bots work, their faces say so above the composer. Type @ to ask one; a bot that isn't here
// joins when you mention it. With no mention, the lead bot answers or hands it to the one whose job it is.

const GroupScreenMessage = UiSchema.TaggedEnum({
	SawUnread: {},
	PressedRetry: {},
	Sent: { text: Schema.String },
	SucceededSend: {},
	FailedSend: { reason: Schema.String },
	/** the reader scrolled near the top of what's drawn: draw a page of older messages */
	ScrolledConversation: { first: Schema.Number, scrolling: Schema.Boolean },
})

const GroupScreenModel = Schema.Struct({
	error: Schema.NullOr(Schema.String),
	/** pages of older messages drawn above the newest, for the group they were drawn for */
	older: Schema.optional(Schema.Struct({ group: Schema.String, pages: Schema.Number })),
})

const olderPages = (model: typeof GroupScreenModel.Type, group: string) => (model.older?.group === group ? model.older.pages : 0)
/** Older pages load while this many drawn messages are still above the reader, so the scroll doesn't stop at a wall. */
const NEAR_START = 10

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	faces: { flexDirection: "row" },
	face: { marginStart: -t.space.sm, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel },
	members: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	list: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.lg },
	working: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingTop: t.space.sm },
	workingText: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	error: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.xl, paddingTop: t.space.sm },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md },
	hint: { ...t.type.meta, color: t.color.faint, textAlign: "center", paddingTop: t.space.xs },
} as const))

/** "Juno, Sol and you" */
const membersLine = (names: ReadonlyArray<string>) => (names.length === 0 ? "Just you" : `${names.join(", ")} and you`)

/** Who is replying, in words: "Sol is replying", "Sol and Otto are replying". */
export const workingLine = (names: ReadonlyArray<string>) =>
	names.length === 0 ? "" : names.length === 1 ? `${names[0]} is replying…` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are replying…`

export const GroupScreen = Native.component({
	name: "GroupScreen",
	props: Schema.Struct({ group: Schema.String, now: Schema.String }),
	model: GroupScreenModel,
	message: GroupScreenMessage,
	reads: { theme: themeSource },
	queries: {
		session: { query: WatchGroupSession, args: ({ props }) => ({ group: props.group }) },
		groups: { query: WatchGroups, args: () => ({}) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ error: null }).run(MarkGroupSeen.make({ group: $.props.group })),
	// a reply that lands while the group is open is read as it arrives
	subscriptions: ($) => {
		const unread = AsyncResult.isSuccess($.queries.groups) && $.queries.groups.value.some((g) => g.id === $.props.group && g.unread)
		return [unread && Subscription.make("bot-console-native-group-seen", $.props.group, () => Stream.make(GroupScreenMessage.SawUnread()))]
	},
	update: {
		SawUnread: ($) => $.run(MarkGroupSeen.make({ group: $.props.group })),
		PressedRetry: ($) => $.run(ReloadBots.make()),
		Sent: ($, { text }) => {
			const bots = AsyncResult.getOrElse($.queries.bots, (): ReadonlyArray<Bot> => [])
			return $.evolve({ error: null }).run(MessageGroup.make({ group: $.props.group, text, mentions: mentionedIn(text, bots) }).pipe(Command.match({
				onSuccess: () => GroupScreenMessage.SucceededSend(),
				onFailure: (e) => GroupScreenMessage.FailedSend({ reason: e.reason }),
			})))
		},
		SucceededSend: ($) => $.model,
		FailedSend: ($, { reason }) => $.evolve({ error: reason }),
		// only the reader's own scroll loads more: the list opening at the end passes the top on its way
		ScrolledConversation: ($, { first, scrolling }) => {
			const pages = olderPages($.model, $.props.group)
			const count = AsyncResult.isSuccess($.queries.session) ? $.queries.session.value.entries.length : 0
			return !scrolling || first >= NEAR_START || newestFrom(count, pages) === 0 ? $.model : $.evolve({ older: { group: $.props.group, pages: pages + 1 } })
		},
	},
	view: (h, model) => {
		const t = themeOf(h)
		const s = styles(t)
		const result = h.queries.session
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the group", fill: true, retry: GroupScreenMessage.PressedRetry(), copy: { BotNotFound: { sentence: "This group is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const session = result.value
		const bots = AsyncResult.getOrElse(h.queries.bots, (): ReadonlyArray<Bot> => [])
		const group = AsyncResult.getOrElse(h.queries.groups, () => []).find((g) => g.id === h.props.group)
		const name = group?.name ?? "Group"
		const members = bots.filter((b) => group?.members.includes(b.id) === true)
		const working = members.filter((b) => session.working.includes(b.id))
		// thousands of messages draw a page at a time; older ones are drawn above as the reader nears the top
		const from = newestFrom(session.entries.length, olderPages(model, h.props.group))
		const entries = from === 0 ? session.entries : session.entries.slice(from)
		const sent = (text: string) => GroupScreenMessage.Sent({ text })
		return KeyboardAvoidingView(h, {
			props: { behavior: "padding" },
			view: (avoiding) => avoiding.root(h.view.style(s.screen).prop("testID", `group-${h.props.group}`)).children(
				h.view.style(s.head).children(
					h.view.style(s.faces).prop("importantForAccessibility", "no-hide-descendants").children(members.slice(0, 4).map((b, i) =>
						h.view.key(b.id).style(i === 0 ? { ...s.face, marginStart: 0 } : s.face).children(PersonaAvatar(h, { persona: b.persona, size: "sm", state: working.includes(b) ? "working" : "idle" })))),
					h.text.style(s.members).prop("numberOfLines", 2).children(membersLine(members.map((b) => b.name))),
				),
				entries.length === 0
					? h.view.style(s.list).children(EmptyState(h, { title: `Say hello to ${name}`, hint: "Type @ to ask one of the bots.", headingLevel: 2 }))
					: VirtualList(h, {
						// keys keep the reader's place as a page lands above; the space held there keeps the scroll going meanwhile
						props: { keys: entries.map((e) => e.id), itemSize: 96, initialCount: 30, overscan: 8, followEnd: true, scrollTo: { target: { _tag: "End" } }, reserveStart: from === 0 ? 0 : 96 * NEAR_START },
						onEmit: { Scrolled: ({ first, scrolling }) => GroupScreenMessage.ScrolledConversation({ first, scrolling }) },
						view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", name)).children(
							v.items.map((index) => v.item({ element: ConversationEntry(h, entries[index]!, { bots, entries, now: h.props.now, retry: sent }) ?? h.view.key(entries[index]!.id), index })),
						),
					}),
				working.length > 0 && h.view.style(s.working).prop("accessibilityLiveRegion", "polite").children(
					working.slice(0, 3).map((b) => h.view.key(b.id).children(PersonaAvatar(h, { persona: b.persona, size: "xs", state: "working" }))),
					h.text.style(s.workingText).prop("numberOfLines", 1).children(workingLine(working.map((b) => b.name))),
				),
				model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
				h.view.style(s.composer).children(
					Composer(h, {
						key: "composer",
						props: {
							label: `Message ${name}`,
							placeholder: `Message ${name}`,
							running: false,
							mentionables: bots.map((b) => ({ id: b.id, name: b.name, kind: "agent" as const })),
						},
						onEmit: only({ RequestedSend: ({ text }) => GroupScreenMessage.Sent({ text }) }),
					}),
					h.text.style(s.hint).children("Type @ to ask a bot. One that isn't here joins."),
				),
			),
		})
	},
})
