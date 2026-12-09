import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Approval } from "../../../../Approval.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { font, space, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { localeSource } from "../../../../Locale.ts"
import { timeZone } from "../../../shared/clock.ts"
import { approvalProps, decisionOf, yesRequestProps } from "../../approvalCard.ts"
import { ListApprovals } from "../../queries/ListApprovals.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, runRoute, SIDEBAR, workflowHref, WorkflowRoute } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { AnswerYes, DecideApproval } from "../../writes.ts"
import { ListYesRequests } from "../../queries/Standings.ts"
import { yesAnswerOf } from "../../standingApprovals.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { GetMembers } from "../../queries/Members.ts"

// `/approvals`: the runs waiting on someone to approve a step, newest first, each with what it wants
// to do and the data it ran with. Approving continues the run from that step; declining stops it.
// What was answered stays below, with who answered and when. Above them, published versions that
// ask your yes to change things through your account: say yes and the step runs without asking.

export const ApprovalsPageMessage = UiSchema.TaggedEnum({
	RequestedDecision: { id: Schema.String, choice: Schema.String },
	CompletedDecision: { id: Schema.String, refusal: Schema.NullOr(Schema.String) },
	RequestedYes: { id: Schema.String, choice: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", display: "grid", alignContent: "start", gap: space.xl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
	section: { display: "grid", gap: space.md },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	list: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
})

const Model = Schema.Struct({ outcomes: Schema.Array(Outcome) })

export const ApprovalsPageNoDeps = Html.component({
	name: "ApprovalsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Model,
	message: ApprovalsPageMessage,
	reads: { locale: localeSource },
	queries: {
		approvals: { query: ListApprovals, args: () => ({}) },
		yes: { query: ListYesRequests, args: () => ({}) },
		connections: { query: ListConnections, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
	},
	restore: () => ({ outcomes: [] }),
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		RequestedDecision: ($, { id, choice }) =>
			$.model.outcomes.some((o) => o.request === id && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), pending(id)] }).run(DecideApproval.make({ id, choice: decisionOf(choice), at: $.props.now }).pipe(
					Command.match({
						onSuccess: () => ApprovalsPageMessage.CompletedDecision({ id, refusal: null }),
						onFailure: (error) => ApprovalsPageMessage.CompletedDecision({ id, refusal: error._tag === "ApprovalGone" ? "Someone answered this already." : "This workflow no longer exists." }),
					}),
					Command.afterRefetch("3 seconds"),
				)),
		RequestedYes: ($, { id, choice }) =>
			$.model.outcomes.some((o) => o.request === id && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), pending(id)] }).run(AnswerYes.make({ id, ...yesAnswerOf(choice), at: $.props.now }).pipe(Command.match({
					onSuccess: () => ApprovalsPageMessage.CompletedDecision({ id, refusal: null }),
					onFailure: () => ApprovalsPageMessage.CompletedDecision({ id, refusal: "Someone answered this already." }),
				}))),
		CompletedDecision: ($, { id, refusal }) =>
			$.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), ...(refusal === null ? [] : [refused(id, refusal)])] }),
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) => {
		const result = h.queries.approvals
		const all = AsyncResult.getOrElse(result, () => [])
		const waiting = all.filter((a) => a.state._tag === "Pending")
		const answered = all.filter((a) => a.state._tag !== "Pending")
		const asks = AsyncResult.getOrElse(h.queries.yes, () => [])
		const yesContext = {
			connections: AsyncResult.getOrElse(h.queries.connections, () => []),
			titles: new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title])),
			names: new Map((AsyncResult.getOrElse(h.queries.members, () => null)?.members ?? []).map((m) => [m.id, m.name])),
			timeZone,
		}
		const yesCard = (r: (typeof asks)[number]) => h.li.key(r.id).children(Approval(h, {
			key: r.id,
			props: { ...yesRequestProps({ ...yesContext, request: r, outcome: model.outcomes.find((o) => o.request === r.id) ?? null, href: workflowHref(r.automation) }), listed: true },
			onEmit: only({ RequestedPick: ({ choice }) => ApprovalsPageMessage.RequestedYes({ id: r.id, choice }) }),
		}))
		const card = (a: (typeof all)[number]) => h.li.key(a.id).children(Approval(h, {
			key: a.id,
			props: { ...approvalProps(a, model.outcomes.find((o) => o.request === a.id) ?? null, WorkflowRoute.print(runRoute(a.workflow, a.run)), timeZone), listed: true },
			onEmit: only({ RequestedPick: ({ choice }) => ApprovalsPageMessage.RequestedDecision({ id: a.id, choice }) }),
		}))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Approvals" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Approvals"),
					h.p.attrs(sx(frame.hint)).children("Runs that reach an approval step wait here, and so do workflows asking to use your accounts. Approve to continue; decline to stop."),
				),
				QueryView(h, result, {
					label: "Loading approvals",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading approvals", shape: "rows", count: 3 }),
					copy: { Unreachable: "Couldn’t load approvals." },
					retry: ApprovalsPageMessage.ClickedRetry(),
					ready: () => [
						asks.length > 0 && h.section.key("yes").attrs({ "aria-labelledby": "yes-title", ...sx(styles.section) }).children(
							h.h2.attrs({ id: "yes-title", ...sx(styles.h2) }).children("Asking for your yes"),
							h.p.attrs(sx(frame.hint)).children("These steps change something through your account. Each waits until you say yes to this version."),
							h.ul.attrs(sx(styles.list)).children(...asks.map(yesCard)),
						),
						h.section.key("waiting").attrs({ "aria-labelledby": "waiting-title", ...sx(styles.section) }).children(
							h.h2.attrs({ id: "waiting-title", ...sx(styles.h2) }).children(waiting.length === 0 ? "Waiting" : `Waiting (${waiting.length})`),
							waiting.length === 0
								? EmptyState(h, { title: "Nothing to approve", hint: "Runs that reach an approval step wait here." })
								: h.ul.attrs(sx(styles.list)).children(...waiting.map(card)),
						),
						answered.length > 0 && h.section.key("answered").attrs({ "aria-labelledby": "answered-title", ...sx(styles.section) }).children(
							h.h2.attrs({ id: "answered-title", ...sx(styles.h2) }).children("Answered"),
							h.ul.attrs(sx(styles.list)).children(...answered.map(card)),
						),
					],
				}),
			)),
		)
	},
})

export const ApprovalsPage = ApprovalsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListApprovals.layer, DecideApproval.layer, ListYesRequests.layer, AnswerYes.layer, ListConnections.layer, ListWorkflows.layer, GetMembers.layer).pipe(Layer.provide(WorkflowsLive)),
))
