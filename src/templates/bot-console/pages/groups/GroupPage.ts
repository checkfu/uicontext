import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent_ from "../../../../agent/Agent.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { Composer } from "../../../../Composer.ts"
import { ConversationViewport } from "../../../../ConversationViewport.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Thinking } from "../../../../Stream.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Conversation } from "../../components/Conversation.ts"
import { Bot, Group, mentionedIn, Report } from "../../domain/Bot.ts"
import { WatchGroupSession } from "../../queries/WatchSession.ts"
import { botHref } from "../../routes.ts"
import { Bots, BotsLive } from "../../services/Bots.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/groups/:group`: several bots and you in one conversation. Each bot speaks in its own color under
// its face and name. Mention a bot with @ to hear from it; mention one that isn't here and it joins.
// With no mention, the primary bot answers, or hands the question to the bot whose job it is.

export const GroupPageMessage = UiSchema.TaggedEnum({
	SentComposer: { text: Schema.String, mentions: Schema.Array(Schema.String), request: Schema.optional(Schema.String) },
	/** an agent's shortcut to the composer */
	RequestedSend: { text: Schema.String },
	SucceededSendGroup: { request: Schema.String },
	FailedSendGroup: { request: Schema.String, reason: Schema.String },
	SawUnread: {},
})

export class SendGroup extends Command.Service<SendGroup>()("bot-console/SendGroup", {
	args: { group: Schema.String, text: Schema.String, mentions: Schema.Array(Schema.String), request: Schema.String },
	success: GroupPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ group, text, mentions, request }) =>
		bots.sendGroup(group, text, mentions).pipe(Effect.match({
			onSuccess: () => GroupPageMessage.SucceededSendGroup({ request }),
			onFailure: ({ reason }) => GroupPageMessage.FailedSendGroup({ request, reason }),
		}))))
}

export class MarkGroupRead extends Command.Service<MarkGroupRead>()("bot-console/MarkGroupRead", { args: { group: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ group }) => bots.markGroupRead(group)))
}

const phone = "@container group (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "group", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.md, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.lg, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	faces: { display: "flex", flexShrink: 0 },
	face: { marginInlineStart: `calc(-1 * ${space.xs})`, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}`, ":first-child": { marginInlineStart: 0 } },
	names: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	members: { display: "flex", gap: space.xs, flexWrap: "wrap", color: color.muted, fontSize: font.xs },
	member: { color: color.muted, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	thread: { display: "grid", flexGrow: 1, minHeight: 0 },
	working: { display: "flex", flexDirection: "column", gap: space.sm, width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xl, [phone]: space.lg }, paddingBottom: space.md },
	workingRow: { display: "flex", alignItems: "center", gap: space.md, minHeight: `calc(${density.row} - 4px)` },
	composer: { flexShrink: 0, width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xl, [phone]: space.md }, paddingBottom: space.lg, paddingTop: space.xs },
	hint: { margin: 0, paddingTop: space.xs, color: color.faint, fontSize: font.xs, textAlign: "center" },
	loading: { padding: space.xl },
})

const GroupPageProps = Schema.Struct({ group: Group, bots: Schema.Array(Bot), reports: Schema.Array(Report), now: Schema.String, sidebarId: Schema.String })
type GroupPageProps = typeof GroupPageProps.Type
const GroupPageModel = Schema.Struct({ send: Schema.NullOr(Outcome), seq: Schema.Number })

const PageAgent = Agent_.contract({
	component: "GroupPage",
	message: GroupPageMessage,
	id: (props: GroupPageProps) => `bot-console-group:${props.group.id}`,
	label: (_model: typeof GroupPageModel.Type, props: GroupPageProps) => `Group: ${props.group.name}`,
	snapshot: {
		schema: Schema.Struct({ group: Schema.String, members: Schema.Array(Schema.String) }),
		from: (_model, props) => ({ group: props.group.name, members: props.bots.filter((b) => props.group.members.includes(b.id)).map((b) => b.name) }),
	},
	actions: {
		RequestedSend: { description: "Send a message to the group. Mention a bot with @Name to hear from it; a bot not in the group joins." },
	},
})

export const GroupPageNoDeps = Html.component({
	name: "GroupPage",
	props: GroupPageProps,
	model: GroupPageModel,
	message: GroupPageMessage,
	reads: { locale: localeSource },
	queries: { session: { query: WatchGroupSession, args: ({ props }) => ({ group: props.group.id }) } },
	restore: (model) => ({ ...model, send: null }),
}).make({
	init: () => ({ send: null, seq: 0 }),
	subscriptions: ($) => [
		PageAgent($),
		$.props.group.unread && Subscription.make("bot-console-group-seen", $.props.group.id, () => Stream.make(GroupPageMessage.SawUnread())),
	],
	update: {
		SentComposer: ($, { text, mentions, request }) => {
			const id = request ?? `send-${$.model.seq + 1}`
			return $.evolve({ send: pending(id), seq: (n) => n + 1 }).run(SendGroup.make({ group: $.props.group.id, text, mentions: [...mentions], request: id }))
		},
		RequestedSend: ($, { text }) => {
			const id = `send-${$.model.seq + 1}`
			return $.evolve({ send: pending(id), seq: (n) => n + 1 }).run(SendGroup.make({ group: $.props.group.id, text, mentions: mentionedIn(text, $.props.bots), request: id }))
		},
		SucceededSendGroup: ($, { request }) => $.evolve({ send: accepted(request) }),
		FailedSendGroup: ($, { request, reason }) => $.evolve({ send: refused(request, reason) }),
		SawUnread: ($) => $.run(MarkGroupRead.make({ group: $.props.group.id })),
	},
	view: (h, model) => {
		const { group, bots, reports, now } = h.props
		const result = h.queries.session
		const session = AsyncResult.isSuccess(result) ? result.value : undefined
		const members = bots.filter((b) => group.members.includes(b.id))
		const working = members.filter((b) => session?.working.includes(b.id) === true)
		return h.section.attrs({ "aria-label": group.name, ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(members.slice(0, 4).map((b) =>
					h.span.key(b.id).attrs(sx(styles.face)).children(PersonaAvatar(h, { persona: b.persona, size: "sm", state: working.includes(b) ? "working" : "idle" })))),
				h.div.attrs(sx(styles.names)).children(
					h.h1.attrs(sx(styles.title)).children(group.name),
					h.div.attrs(sx(styles.members)).children(members.map((b, index) =>
						h.a.key(b.id).attrs({ href: botHref(b.id), ...sx(styles.member) }).children(`${b.name}${index < members.length - 1 ? "," : ""}`)), h.span.children("and you")),
				),
			),
			h.div.attrs(sx(styles.thread)).children(
				AsyncResult.isFailure(result)
					? EmptyState(h, { headingLevel: 2, title: "This group is gone", hint: "It may have been deleted." })
					: session === undefined
					? h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the conversation", shape: "rows", count: 4 }))
					: ConversationViewport(h, {
						key: group.id,
						props: { label: group.name, latest: [...session.entries].reverse().find((e) => e._tag === "Person")?.id ?? "" },
						slots: {
							content: h.div.children(
								Conversation(h, {
									label: group.name, entries: session.entries, bots, reports, now, group: true,
									outcomes: {},
								}),
								h.div.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.working) }).children(working.length > 0 ? working.map((b) =>
									h.div.key(b.id).attrs(sx(styles.workingRow)).children(
										PersonaAvatar(h, { persona: b.persona, size: "sm", state: "working" }),
										Thinking(h, `${b.name} · Thinking…`),
									)) : null),
							),
						},
					}),
			),
			h.div.attrs(sx(styles.composer)).children(
				Composer(h, {
					key: group.id,
					props: {
						label: `Message ${group.name}`, placeholder: `Message ${group.name}`, outcome: model.send, agentId: `bot-console-group-composer:${group.id}`,
						mentionables: bots.map((b) => ({ id: b.id, name: b.name, kind: "agent" as const })),
					},
					onEmit: only({
						RequestedSend: ({ text, request, mentions }) => GroupPageMessage.SentComposer({ text, mentions: (mentions ?? []).map((m) => m.id), ...(request === undefined ? {} : { request }) }),
					}),
				}),
				h.p.attrs(sx(styles.hint)).children("Type @ to ask a bot. A bot that isn't here joins when you mention it."),
			),
		)
	},
})

export const GroupPage = GroupPageNoDeps.pipe(Component.provide(Layer.mergeAll(WatchGroupSession.layer, SendGroup.layer, MarkGroupRead.layer).pipe(Layer.provide(BotsLive))))
