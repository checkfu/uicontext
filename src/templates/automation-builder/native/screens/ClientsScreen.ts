import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { GrantRequest } from "../../../../domain/ClientGrant.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { ClientGrants } from "../../../../native/ClientGrants.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { timeZone } from "../../../shared/clock.ts"
import { clientCallProps, decisionOf } from "../../approvalCard.ts"
import { CLIENT_URL } from "../../domain/Clients.ts"
import { AnswerCall, ListClientActivity, ListClients, MakeGrant, RevokeGrant } from "../../queries/Clients.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { Row, styles as shared } from "../parts.ts"
import { AuditLog } from "../../../../native/AuditLog.ts"
import { Chip } from "../../../../native/Chip.ts"
import { pageScroll } from "../../../../native/LargeTitle.ts"
import { Router } from "effect/ui"
import { WorkflowRoute } from "../../routes.ts"

// AI clients on a phone: the browser's page (../../pages/workspace/ClientsPage.ts). Calls waiting for
// a yes come first, since that's why you open it on a phone; then the grants.

const ClientsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedGrant: { request: GrantRequest },
	Made: { client: Schema.String, token: Schema.String },
	RequestedRevoke: { id: Schema.String },
	RequestedDismiss: {},
	RequestedAnswer: { id: Schema.String, choice: Schema.String },
	PressedActivity: {},
	Settled: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
})

const settled = (request: string) => Command.match({
	onSuccess: () => ClientsMessage.Settled({ request, refusal: null }),
	onFailure: ({ reason }: { readonly reason: string }) => ClientsMessage.Settled({ request, refusal: reason }),
})

const styles = themed((t) => ({ calls: { gap: t.space.md }, chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, paddingHorizontal: t.space.lg } } as const))

export const ClientsScreen = Native.component({
	name: "ClientsScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome), made: Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) })) }),
	message: ClientsMessage,
	reads: { theme: themeSource },
	queries: { clients: { query: ListClients, args: () => ({}) } },
}).make({
	init: () => ({ outcomes: [], made: null }),
	update: ($, message) => {
		const busy = (request: string) => $.model.outcomes.some((o) => o.request === request && o._tag === "Pending")
		const start = (request: string) => [...$.model.outcomes.filter((o) => o.request !== request), pending(request)]
		switch (message._tag) {
			case "PressedRetry":
				return $.run(ReloadWorkflows.make())
			case "RequestedGrant":
				return busy("make") ? $.model : $.evolve({ outcomes: start("make") }).run(MakeGrant.make({ request: message.request }).pipe(Command.match({
					onSuccess: ({ token }) => ClientsMessage.Made({ client: message.request.client, token }),
					onFailure: ({ reason }) => ClientsMessage.Settled({ request: "make", refusal: reason }),
				})))
			case "Made":
				return $.evolve({ outcomes: $.model.outcomes.filter((o) => o.request !== "make"), made: { client: message.client, token: Redacted.make(message.token) } })
			case "RequestedRevoke":
				return busy(message.id) ? $.model : $.evolve({ outcomes: start(message.id) }).run(RevokeGrant.make({ id: message.id }).pipe(settled(message.id)))
			case "RequestedDismiss":
				return $.evolve({ made: null })
			case "RequestedAnswer":
				return busy(message.id) ? $.model : $.evolve({ outcomes: start(message.id) }).run(AnswerCall.make({ id: message.id, choice: decisionOf(message.choice) }).pipe(settled(message.id)))
			case "PressedActivity":
				return $.run(Router.push(WorkflowRoute, WorkflowRoute.ClientActivity()).pipe(Command.asNoop))
			case "Settled":
				return $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== message.request), ...(message.refusal === null ? [] : [refused(message.request, message.refusal)])] })
		}
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.clients
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading AI clients", fill: true, retry: ClientsMessage.PressedRetry(), ready: () => null }))
		const { grants, calls } = result.value
		const waiting = calls.filter((c) => c.state._tag === "Pending")
		const outcomeOf = (request: string) => model.outcomes.find((o) => o.request === request) ?? null
		return h.view.style(s.screen).prop("testID", "clients").children(SettingsBody(h, {
			title: "AI clients",
			page: h.props.page,
			lead: "An AI client acts as you, only as far as its grant and until it ends. Anything it can’t put back waits here for your yes.",
			children: [
				waiting.length > 0 && SettingsSection(h, {
					title: `Waiting for you (${waiting.length})`,
					card: false,
					children: h.view.style(s.calls).children(...waiting.map((call) => h.view.key(call.id).children(Approval(h, {
						key: call.id,
						props: clientCallProps(call, outcomeOf(call.id), timeZone),
						onEmit: only({ RequestedPick: ({ choice }) => ClientsMessage.RequestedAnswer({ id: call.id, choice }) }),
					})))),
				}),
				Row(h, { title: "AI activity", meta: "Every call a client made for you", onPress: ClientsMessage.PressedActivity(), testID: "client-activity" }),
				ClientGrants(h, {
					key: "grants",
					props: {
						grants,
						now: h.props.now,
						appName: "Relay",
						url: CLIENT_URL,
						made: model.made,
						outcome: model.outcomes.find((o) => o.request === "make" || grants.some((g) => g.id === o.request)) ?? null,
						reachHint: "Leave empty for every workflow you can open, or name workflows, separated by commas.",
					},
					onEmit: only({
						RequestedGrant: ({ request }) => ClientsMessage.RequestedGrant({ request }),
						RequestedRevoke: ({ id }) => ClientsMessage.RequestedRevoke({ id }),
						RequestedDismiss: () => ClientsMessage.RequestedDismiss(),
					}),
				}),
			],
		}))
	},
})

const outcomes = [
	{ value: "", label: "All" },
	{ value: "waiting", label: "Waiting for you" },
	{ value: "refused", label: "Refused" },
	{ value: "failed", label: "Failed" },
] as const

const ActivityMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PickedOutcome: { outcome: Schema.String } })

/** What AI clients did for you, call by call, with the outcome to narrow it to. */
export const ClientActivityList = Native.component({
	name: "ClientActivityList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcome: Schema.String }),
	message: ActivityMessage,
	reads: { theme: themeSource },
	queries: { activity: { query: ListClientActivity, args: () => ({}) } },
}).make({
	init: () => ({ outcome: "" }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		PickedOutcome: ($, { outcome }) => $.evolve({ outcome }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.activity
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading AI activity", fill: true, retry: ActivityMessage.PressedRetry(), ready: () => null }))
		const shown = model.outcome === "" ? result.value : result.value.filter((e) => e.result.status === model.outcome)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "client-activity-list").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.padded).children(h.text.style(s.note).children("Every call an AI client made for you, and how it ended.")),
			h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Outcome").children(outcomes.map((o) =>
				Chip(h, { label: o.label, selected: model.outcome === o.value, onPress: ActivityMessage.PickedOutcome({ outcome: o.value }) }).key(o.value || "all"))),
			AuditLog(h, {
				label: "AI activity", entries: shown.slice(0, 100), total: shown.length, testID: "client-activity-entries",
				emptyTitle: "Nothing matches", emptyHint: "Try another outcome.", ...(timeZone === undefined ? {} : { timeZone }),
			}),
		)
	},
})
