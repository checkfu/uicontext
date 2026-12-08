import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Members } from "../../../../native/Members.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { isChangePolicy } from "../../../../domain/ChangePolicy.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ListMemory } from "../../queries/ListMemory.ts"
import { ListTeam, ReloadTeam } from "../../queries/ListTeam.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { isSeatRole, membersOf, policyItem, requestOf, taughtByOthers } from "../../team.ts"
import { ChangeTeam, TeamChange } from "../../writes.ts"

// A bot's team on a phone: the same seats, roles and rules as the browser's side panel. List it for
// the company, say who can change the bot, invite, change a role or take a seat away; what others
// taught waits in its memory. On a bot you can't change, it says why and the rows are read-only.

const TeamMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedChange: { change: TeamChange },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	PressedMemory: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	share: { gap: t.space.xs, paddingBottom: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	hint: { ...t.type.meta, color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	waiting: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	waitingTitle: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	waitingText: { ...t.type.meta, color: t.color.muted },
	open: { alignSelf: "flex-start" },
} as const))

export const TeamScreen = Native.component({
	name: "TeamScreen",
	props: Schema.Struct({ bot: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: TeamMessage,
	reads: { theme: themeSource },
	queries: {
		team: { query: ListTeam, args: ({ props }) => ({ bot: props.bot }) },
		memory: { query: ListMemory, args: ({ props }) => ({ bot: props.bot }) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: () => ({ outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadTeam.make({ bot: $.props.bot })),
		RequestedChange: ($, { change }) => {
			const request = requestOf(change)
			return $.evolve({ outcome: pending(request) }).run(ChangeTeam.make({ bot: $.props.bot, change }).pipe(Command.match({
				onSuccess: () => TeamMessage.SucceededChange({ request }),
				onFailure: (e) => TeamMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		PressedMemory: ($) => $.run(Router.push(BotsRoute, BotsRoute.Memory({ params: { bot: $.props.bot } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.team)) return h.view.style(s.screen).children(QueryView(h, h.queries.team, { label: "Loading the team", fill: true, retry: TeamMessage.PressedRetry(), ready: () => null }))
		const team = AsyncResult.getOrElse(h.queries.team, () => ({ shared: false, seats: [], invited: [] }))
		const found = AsyncResult.getOrElse(h.queries.bots, () => []).find((b) => b.id === h.props.bot)
		const name = found?.name ?? "This bot"
		const taught = taughtByOthers(AsyncResult.getOrElse(h.queries.memory, () => []))
		const members = membersOf(team)
		const manages = members.invite !== undefined
		const change = (c: typeof TeamChange.Type) => TeamMessage.RequestedChange({ change: c })
		const sharing = model.outcome?._tag === "Pending" && model.outcome.request === "share"
		const shareRefusal = model.outcome?._tag === "Refused" && model.outcome.request === "share" ? model.outcome.reason : null
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			found?.locked !== undefined && Callout(h, { tone: "info" }, found.locked),
			h.view.style(s.share).children(
				Switch(h, { key: "shared", checked: team.shared, disabled: !manages || sharing, label: "Listed for the company", onToggle: (on) => change({ _tag: "Share", on }), testID: "team-shared" }),
				h.text.style(s.hint).children(team.shared ? `Anyone at the company can find ${name} and ask for a seat.` : `Only the people below can find ${name}.`),
				shareRefusal !== null && h.text.style(s.refusal).prop("role", "alert").children(shareRefusal),
			),
			SettingList(h, {
				key: `policy-${h.props.bot}`,
				props: { label: `Who can change ${name}`, items: [policyItem(team, model.outcome)] },
				onEmit: only({ RequestedChoice: ({ value }) => (isChangePolicy(value) ? change({ _tag: "Policy", policy: value }) : undefined) }),
			}),
			taught.length > 0 && h.view.style(s.waiting).children(
				h.text.style(s.waitingTitle).children(`${taught.length === 1 ? "1 thing" : `${taught.length} things`} taught by others ${taught.length === 1 ? "waits" : "wait"} for a manager`),
				h.text.style(s.waitingText).children(`${[...new Set(taught.map((e) => e.author))].join(", ")} taught ${name}. Approve or reject it in its memory.`),
				h.view.style(s.open).children(Button(h, { label: "Open memory", size: "sm", emphasis: "outline", onPress: TeamMessage.PressedMemory() })),
			),
			Members(h, {
				key: `team-${h.props.bot}`,
				props: { ...members, outcome: model.outcome },
				onEmit: only({
					RequestedInvite: ({ email, role }) => (isSeatRole(role) ? change({ _tag: "Invite", email, role }) : undefined),
					RequestedRole: ({ person, role }) => (isSeatRole(role) ? change({ _tag: "Role", person, role }) : undefined),
					RequestedRemove: ({ person }) => change({ _tag: "Remove", person }),
					RequestedRevoke: ({ invitation }) => change({ _tag: "Revoke", invitation }),
				}),
			}),
		)
	},
})
