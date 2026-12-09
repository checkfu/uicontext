import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Approval } from "../../../../Approval.ts"
import { ClientGrants } from "../../../../ClientGrants.ts"
import { GrantRequest } from "../../../../domain/ClientGrant.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { clientCallProps, decisionOf } from "../../approvalCard.ts"
import { CLIENT_URL } from "../../domain/Clients.ts"
import { AnswerCall, ListClients, MakeGrant, RevokeGrant } from "../../queries/Clients.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { clientActivityHref, homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/ai-clients`: outside AI clients that act for you. Calls they made that can't be put back wait at
// the top for your yes; below, make a grant (its token shows once) and revoke the ones that stand.
// Each call shows in the audit log.

export const ClientsPageMessage = UiSchema.TaggedEnum({
	RequestedGrant: { request: GrantRequest },
	Made: { client: Schema.String, token: Schema.String },
	RequestedRevoke: { id: Schema.String },
	RequestedDismiss: {},
	RequestedAnswer: { id: Schema.String, choice: Schema.String },
	Settled: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
	ClickedRetry: {},
})

const Model = Schema.Struct({
	/** answers still travelling, or refused: "make", a grant's id, or a call's id */
	outcomes: Schema.Array(Outcome),
	// the token of the grant just made, until Done: never kept anywhere else
	made: Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) })),
})

const settled = (request: string) => Command.match({
	onSuccess: () => ClientsPageMessage.Settled({ request, refusal: null }),
	onFailure: ({ reason }: { readonly reason: string }) => ClientsPageMessage.Settled({ request, refusal: reason }),
})

export const ClientsPageNoDeps = Html.component({
	name: "ClientsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Model,
	message: ClientsPageMessage,
	queries: { clients: { query: ListClients, args: () => ({}) } },
	restore: () => ({ outcomes: [], made: null }),
}).make({
	init: () => ({ outcomes: [], made: null }),
	update: ($, message) => {
		const busy = (request: string) => $.model.outcomes.some((o) => o.request === request && o._tag === "Pending")
		const start = (request: string) => [...$.model.outcomes.filter((o) => o.request !== request), pending(request)]
		switch (message._tag) {
			case "RequestedGrant":
				return busy("make") ? $.model : $.evolve({ outcomes: start("make") }).run(MakeGrant.make({ request: message.request }).pipe(Command.match({
					onSuccess: ({ token }) => ClientsPageMessage.Made({ client: message.request.client, token }),
					onFailure: ({ reason }) => ClientsPageMessage.Settled({ request: "make", refusal: reason }),
				})))
			case "Made":
				return $.evolve({ outcomes: $.model.outcomes.filter((o) => o.request !== "make"), made: { client: message.client, token: Redacted.make(message.token) } })
			case "RequestedRevoke":
				return busy(message.id) ? $.model : $.evolve({ outcomes: start(message.id) }).run(RevokeGrant.make({ id: message.id }).pipe(settled(message.id)))
			case "RequestedDismiss":
				return $.evolve({ made: null })
			case "RequestedAnswer":
				return busy(message.id) ? $.model : $.evolve({ outcomes: start(message.id) }).run(AnswerCall.make({ id: message.id, choice: decisionOf(message.choice) }).pipe(settled(message.id)))
			case "Settled":
				return $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== message.request), ...(message.refusal === null ? [] : [refused(message.request, message.refusal)])] })
			case "ClickedRetry":
				return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) =>
		h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "AI clients" }] }),
			// the title and what the page is for show at once; the rest loads under them
			h.div.attrs(sx(styles.scroll)).children(SettingsBody(h, {
				title: "AI clients",
				lead: "Let an AI client, such as an editor or a script, work in Relay for you. It acts as you, only as far as its grant, and only until the grant ends. Anything it can’t put back waits here for your yes.",
				children: QueryView(h, h.queries.clients, {
					label: "Loading AI clients",
					loading: () => SkeletonList(h, { label: "Loading AI clients", shape: "rows", count: 3 }),
					copy: { Unreachable: "Couldn’t load AI clients." },
					retry: ClientsPageMessage.ClickedRetry(),
					ready: ({ grants, calls }) => {
						const waiting = calls.filter((c) => c.state._tag === "Pending")
						const outcomeOf = (request: string) => model.outcomes.find((o) => o.request === request) ?? null
						return [
							waiting.length > 0 && SettingsSection(h, {
								title: `Waiting for you (${waiting.length})`,
								card: false,
								children: h.ul.attrs({ "aria-label": "Calls waiting for you", ...sx(styles.calls) }).children(...waiting.map((call) =>
									h.li.key(call.id).children(Approval(h, {
										key: call.id,
										props: { ...clientCallProps(call, outcomeOf(call.id), timeZone), listed: true },
										onEmit: only({ RequestedPick: ({ choice }) => ClientsPageMessage.RequestedAnswer({ id: call.id, choice }) }),
									})))),
							}),
							SettingsSection(h, {
								title: "Activity",
								description: "Every call a client made for you, and how it ended.",
								card: false,
								aside: h.a.attrs({ href: clientActivityHref(), ...sx(styles.link) }).children("Open AI activity"),
								children: null,
							}),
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
									RequestedGrant: ({ request }) => ClientsPageMessage.RequestedGrant({ request }),
									RequestedRevoke: ({ id }) => ClientsPageMessage.RequestedRevoke({ id }),
									RequestedDismiss: () => ClientsPageMessage.RequestedDismiss(),
								}),
							}),
						]
					},
				}),
			})),
		),
})

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	link: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontSize: font.sm, textUnderlineOffset: 3, whiteSpace: "nowrap" },
	calls: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.md },
})

export const ClientsPage = ClientsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListClients.layer, MakeGrant.layer, RevokeGrant.layer, AnswerCall.layer).pipe(Layer.provide(WorkflowsLive)),
))
