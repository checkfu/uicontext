import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { Members } from "../../../Members.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { Switch } from "../../../Switch.ts"
import { SettingList } from "../../../SettingList.ts"
import { isChangePolicy } from "../../../domain/ChangePolicy.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"
import { Bot } from "../domain/Bot.ts"
import { ListMemory } from "../queries/ListMemory.ts"
import { ListTeam, ReloadTeam } from "../queries/ListTeam.ts"
import { memoryHref } from "../routes.ts"
import { BotsLive } from "../services/Bots.ts"
import { isSeatRole, membersOf, policyItem, requestOf, taughtByOthers } from "../team.ts"
import { ChangeTeam, TeamChange } from "../writes.ts"

// Who has a seat on a bot, in its side panel: list it for the company to find, invite people as
// owners, managers or collaborators, change a role or take a seat away. What collaborators taught
// waits in its memory for a manager; the panel says how much and links there.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, padding: space.lg },
	share: { display: "flex", flexDirection: "column", gap: space.xs, paddingBottom: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	waiting: {
		display: "flex", flexDirection: "column", gap: space.xxs, padding: space.md, borderRadius: corner.card, textDecoration: "none", color: color.fg,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	waitingTitle: { fontWeight: weight.semibold, fontSize: font.sm },
	waitingText: { color: color.muted, fontSize: font.sm },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

export const TeamPanelMessage = UiSchema.TaggedEnum({
	RequestedChange: { change: TeamChange },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export const TeamPanelNoDeps = Html.component({
	name: "TeamPanel",
	props: Schema.Struct({ bot: Bot }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: TeamPanelMessage,
	reads: { locale: localeSource },
	queries: {
		team: { query: ListTeam, args: ({ props }) => ({ bot: props.bot.id }) },
		memory: { query: ListMemory, args: ({ props }) => ({ bot: props.bot.id }) },
	},
	restore: () => ({ outcome: null }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedChange: ($, { change }) => {
			const request = requestOf(change)
			return $.evolve({ outcome: pending(request) }).run(ChangeTeam.make({ bot: $.props.bot.id, change }).pipe(Command.match({
				onSuccess: () => TeamPanelMessage.SucceededChange({ request }),
				onFailure: (e) => TeamPanelMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadTeam.make({ bot: $.props.bot.id })),
	},
	view: (h, model) => {
		const { bot } = h.props
		const taught = taughtByOthers(AsyncResult.getOrElse(h.queries.memory, () => []))
		const change = (c: typeof TeamChange.Type) => TeamPanelMessage.RequestedChange({ change: c })
		// the panel lays out its own parts; the wrapper only holds whichever state shows
		return h.div.children(QueryView(h, h.queries.team, {
			label: `Loading ${bot.name}’s team`,
			loading: () => SkeletonList(h, { label: `Loading ${bot.name}’s team`, shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load the team." },
			retry: TeamPanelMessage.ClickedRetry(),
			ready: (team) => {
				const members = membersOf(team)
				const manages = members.invite !== undefined
				const sharing = model.outcome?._tag === "Pending" && model.outcome.request === "share"
				const shareRefusal = model.outcome?._tag === "Refused" && model.outcome.request === "share" ? model.outcome.reason : null
				return h.div.attrs(sx(styles.root)).children(
					h.div.attrs(sx(styles.share)).children(
						Switch(h, {
							key: "shared",
							checked: team.shared,
							disabled: !manages || sharing,
							label: "Listed for the company",
							onToggle: (on) => change({ _tag: "Share", on }),
						}),
						h.p.attrs(sx(styles.hint)).children(team.shared
							? `Anyone at the company can find ${bot.name} and ask for a seat.`
							: `Only the people below can find ${bot.name}.`),
						shareRefusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(shareRefusal),
					),
					SettingList(h, {
						key: `policy-${bot.id}`,
						props: { label: `Who can change ${bot.name}`, items: [policyItem(team, model.outcome)], agentId: `bot-console-policy:${bot.id}` },
						onEmit: only({ RequestedChoice: ({ value }) => (isChangePolicy(value) ? change({ _tag: "Policy", policy: value }) : undefined) }),
					}),
					taught.length > 0 && h.a.attrs({ href: memoryHref(bot.id), ...sx(styles.waiting) }).children(
						h.span.attrs(sx(styles.waitingTitle)).children(`${taught.length === 1 ? "1 thing" : `${taught.length} things`} taught by others ${taught.length === 1 ? "waits" : "wait"} for a manager`),
						h.span.attrs(sx(styles.waitingText)).children(`${[...new Set(taught.map((e) => e.author))].join(", ")} taught ${bot.name}. Approve or reject it in its memory.`),
					),
					Members(h, {
						key: `team-${bot.id}`,
						props: { ...members, outcome: model.outcome, agentId: `bot-console-team:${bot.id}` },
						onEmit: only({
							RequestedInvite: ({ email, role }) => (isSeatRole(role) ? change({ _tag: "Invite", email, role }) : undefined),
							RequestedRole: ({ person, role }) => (isSeatRole(role) ? change({ _tag: "Role", person, role }) : undefined),
							RequestedRemove: ({ person }) => change({ _tag: "Remove", person }),
							RequestedRevoke: ({ invitation }) => change({ _tag: "Revoke", invitation }),
						}),
					}),
				)
			},
		}))
	},
})

export const TeamPanel = TeamPanelNoDeps.pipe(Component.provide(Layer.mergeAll(ListTeam.layer, ListMemory.layer, ChangeTeam.layer).pipe(Layer.provide(BotsLive))))
