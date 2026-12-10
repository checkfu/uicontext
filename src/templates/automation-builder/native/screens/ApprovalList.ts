import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Approval } from "../../../../native/Approval.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { approvalProps, decisionOf, yesRequestProps } from "../../approvalCard.ts"
import { ListApprovals } from "../../queries/ListApprovals.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { runRoute, workflowHref, WorkflowRoute } from "../../routes.ts"
import { AnswerYes, DecideApproval } from "../../writes.ts"
import { ListYesRequests } from "../../queries/Standings.ts"
import { yesAnswerOf } from "../../standingApprovals.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { GetMembers } from "../../queries/Members.ts"
import { styles as shared } from "../parts.ts"

// Approvals on a phone: the browser's page (../../pages/approvals/ApprovalsPage.ts) as a list of
// cards with Approve and Decline in thumb reach. Approving continues the run; declining stops it.
// Versions asking your yes to use your account come first.

const ApprovalListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Picked: { id: Schema.String, choice: Schema.String },
	Completed: { id: Schema.String, refusal: Schema.NullOr(Schema.String) },
	PickedYes: { id: Schema.String, choice: Schema.String },
})

const styles = themed((t) => ({
	// cards start at the screen's gutter, in line with the section heading and the large title
	cards: { gap: t.space.md, paddingHorizontal: t.space.xl },
} as const))

export const ApprovalList = Native.component({
	name: "ApprovalList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: ApprovalListMessage,
	reads: { theme: themeSource },
	queries: {
		approvals: { query: ListApprovals, args: () => ({}) },
		yes: { query: ListYesRequests, args: () => ({}) },
		connections: { query: ListConnections, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		Picked: ($, { id, choice }) =>
			$.model.outcomes.some((o) => o.request === id && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), pending(id)] }).run(DecideApproval.make({ id, choice: decisionOf(choice), at: $.props.now }).pipe(Command.match({
					onSuccess: () => ApprovalListMessage.Completed({ id, refusal: null }),
					onFailure: (error) => ApprovalListMessage.Completed({ id, refusal: error._tag === "ApprovalGone" ? "Someone answered this already." : "This workflow no longer exists." }),
				}))),
		PickedYes: ($, { id, choice }) =>
			$.model.outcomes.some((o) => o.request === id && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), pending(id)] }).run(AnswerYes.make({ id, ...yesAnswerOf(choice), at: $.props.now }).pipe(Command.match({
					onSuccess: () => ApprovalListMessage.Completed({ id, refusal: null }),
					onFailure: () => ApprovalListMessage.Completed({ id, refusal: "Someone answered this already." }),
				}))),
		Completed: ($, { id, refusal }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== id), ...(refusal === null ? [] : [refused(id, refusal)])] }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.approvals
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading approvals", fill: true, retry: ApprovalListMessage.PressedRetry(), ready: () => null }))
		const waiting = result.value.filter((a) => a.state._tag === "Pending")
		const answered = result.value.filter((a) => a.state._tag !== "Pending")
		const asks = AsyncResult.getOrElse(h.queries.yes, () => [])
		const yesContext = {
			connections: AsyncResult.getOrElse(h.queries.connections, () => []),
			titles: new Map(AsyncResult.getOrElse(h.queries.workflows, () => []).map((w) => [w.id, w.title])),
			names: new Map((AsyncResult.getOrElse(h.queries.members, () => null)?.members ?? []).map((m) => [m.id, m.name])),
		}
		const card = (a: (typeof result.value)[number]) => Approval(h, {
			key: a.id,
			props: approvalProps(a, model.outcomes.find((o) => o.request === a.id) ?? null, WorkflowRoute.print(runRoute(a.workflow, a.run))),
			onEmit: { RequestedPick: ({ choice }) => ApprovalListMessage.Picked({ id: a.id, choice }) },
		})
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "approvals").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			asks.length > 0 && h.text.style(s.section).prop("role", "heading").children("Asking for your yes"),
			asks.length > 0 && h.view.style(s.cards).children(...asks.map((r) => Approval(h, {
				key: r.id,
				props: yesRequestProps({ ...yesContext, request: r, outcome: model.outcomes.find((o) => o.request === r.id) ?? null, href: workflowHref(r.automation) }),
				onEmit: { RequestedPick: ({ choice }) => ApprovalListMessage.PickedYes({ id: r.id, choice }) },
			}))),
			h.text.style(s.section).prop("role", "heading").children(waiting.length === 0 ? "Waiting" : `Waiting (${waiting.length})`),
			waiting.length === 0
				? EmptyState(h, { title: "Nothing to approve", hint: "Runs that reach an approval step wait here." })
				: h.view.style(s.cards).children(...waiting.map(card)),
			answered.length > 0 && h.text.style(s.section).prop("role", "heading").children("Answered"),
			answered.length > 0 && h.view.style(s.cards).children(...answered.map(card)),
		)
	},
})
