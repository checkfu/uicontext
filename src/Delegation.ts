import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { AgentPlan, Checklist } from "./AgentPlan.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import {
	DelegationLogic,
	DelegationMessage,
	type DelegationModel,
	type DelegationProps,
	inFlight,
	refusal,
	statusKey,
	working,
} from "./Delegation.core.ts"
import { Textarea } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { delegationLabels } from "./locale/en/delegation.ts"
import { sx } from "./Sx.ts"
import { color, font, leading, space, weight } from "./tokens.stylex.ts"

const { t } = labels(delegationLabels)

// Delegation: a record (an issue, a ticket, a lead) handed to an agent that works it while the person
// stays its owner. Before it's handed over, one button. While the agent works: what it's doing now, its
// plan, the steps it took, a field to tell it more and Stop. Once it ends, its answer (or why it
// failed) and Delegate again. The app owns the session and answers each request through `outcome`.
//
//   Delegation(h, {
//     props: { id: issue.id, agent: scout, session, can: ["delegate", "prompt", "stop"], outcome },
//     onEmit: { RequestedDelegate: ({ request }) => Msg.Delegated({ request }), RequestedPrompt: ..., RequestedStop: ... },
//   })

export {
	DelegationEvents,
	DelegationPlanItem,
	DelegationProps,
	DelegationSession,
	DelegationStep,
	statusKey,
	working,
} from "./Delegation.core.ts"

// What it asks for and when is ./Delegation.core.ts, shared with native; this file draws it in the
// browser and adds the agent contract.

const styles = stylex.create({
	panel: { display: "grid", gap: space.md, minWidth: 0 },
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	heading: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	status: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	live: { color: color.fg },
	answer: { margin: 0, fontSize: font.base, lineHeight: leading.body, color: color.fg, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	alert: { margin: 0, fontSize: font.sm, color: color.danger, overflowWrap: "anywhere" },
	refused: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	prompt: { display: "grid", gap: space.xs },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
})

const DelegationAgent = Agent.contract({
	component: "Delegation",
	message: DelegationMessage,
	id: (props: DelegationProps) => `delegation:${props.id}`,
	label: (_model: DelegationModel, props: DelegationProps) => `${props.agent.name} on ${props.id}`,
	snapshot: {
		schema: Schema.Struct({
			agent: Schema.String,
			status: Schema.String,
			plan: Schema.Array(Schema.String),
			steps: Schema.Array(Schema.String),
			answer: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			agent: props.agent.name,
			status: props.session === null ? "not delegated" : props.session.status,
			plan: (props.session?.plan ?? []).map((p) => `${p.status}: ${p.label}`),
			steps: (props.session?.steps ?? []).map((s) => `${s.status}: ${s.title}`),
			answer: props.session?.answer ?? null,
		}),
	},
	actions: {
		ClickedDelegate: {
			description: "Hand the record to the agent, which works it with the person's access",
			consequential: true,
			enabled: (model, props) => props.can.includes("delegate") && !working(props.session) && inFlight(props, model) === null,
		},
		ClickedStop: {
			description: "Stop the agent's session",
			enabled: (_model, props) => props.can.includes("stop") && working(props.session),
		},
	},
})

export const Delegation = /* @__PURE__ */ Html.component(DelegationLogic).make({
	subscriptions: ($) => [DelegationAgent($)],
	view: (h, model) => {
		const { id, agent, session, can } = h.props
		const live = working(session)
		const travelling = inFlight(h.props, model)
		const refused = refusal(h.props, model)
		const headingId = `delegation-${id}`
		const steps = session?.steps ?? []
		const failed = session?.status === "failed" || session?.status === "refused"
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.panel) }).children(
			h.div.attrs(sx(styles.head)).children(
				Avatar(h, { id: agent.id, name: agent.name, agent: true, size: "xs", decorative: true }),
				h.h3.attrs({ id: headingId, ...sx(styles.heading) }).children(agent.name),
				!live && can.includes("delegate") &&
					Button(h, { size: "sm", emphasis: session === null ? "outline" : "ghost" })
						.attrs({ "aria-busy": travelling?.kind === "delegate" ? "true" : undefined })
						.disabled(travelling !== null)
						.on("click", DelegationMessage.ClickedDelegate())
						.children(session === null ? t(h, "delegation.delegateTo", { name: agent.name }) : (h.props.againLabel ?? t(h, "delegation.delegateAgain"))),
				live && can.includes("stop") &&
					Button(h, { size: "sm", emphasis: "ghost" })
						.disabled(session?.stopping === true || travelling?.kind === "stop")
						.on("click", DelegationMessage.ClickedStop())
						.children(session?.stopping === true || travelling?.kind === "stop" ? t(h, "delegation.stopping") : t(h, "delegation.stop")),
			),
			// what it's doing now replaces the status word while it runs
			h.p
				.attrs({ role: "status", ...sx(styles.status, live && styles.live) })
				.children(live && session?.now !== undefined && session.stopping !== true && session.stale !== true ? session.now : t(h, statusKey(session))),
			session !== null && session.plan.length > 0 &&
				Checklist(h, { items: session.plan, label: t(h, "delegation.plan", { name: agent.name }), variant: "plan" }),
			steps.length > 0 &&
				AgentPlan(h, {
					key: `delegation:${id}`,
					label: t(h, "delegation.steps", { name: agent.name }),
					steps: steps.map((s) => ({
						id: s.id,
						title: s.fromPerson === true ? `${t(h, "delegation.you")}: ${s.title}` : s.title,
						status: s.status,
						...(s.duration === undefined ? {} : { duration: s.duration }),
						...(s.error === undefined ? {} : { error: s.error }),
					})),
				}),
			!live && session?.answer !== undefined &&
				h.p.attrs(failed ? { role: "alert", ...sx(styles.alert) } : sx(styles.answer)).children(session.answer),
			refused !== null &&
				h.div.attrs(sx(styles.refused)).children(
					h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(refused),
					model.sent?.kind === "prompt" &&
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", DelegationMessage.ClickedEditAgain()).children(t(h, "delegation.editAgain")),
				),
			live && can.includes("prompt") && session?.stopping !== true &&
				h.form
					.attrs(sx(styles.prompt))
					.on("submit", DelegationMessage.SubmittedPrompt(), { preventDefault: true })
					.children(
						Textarea(h)
							.attrs({ "aria-label": t(h, "delegation.message", { name: agent.name }), rows: "2", placeholder: t(h, "delegation.placeholder") })
							.value(model.draft)
							.on("input", ({ value }) => DelegationMessage.ChangedDraft({ draft: value }))
							.on("keydown", ({ key, meta, ctrl, composing }) => (key === "Enter" && (meta || ctrl) && !composing ? DelegationMessage.SubmittedPrompt() : undefined), { preventDefault: true }),
						h.div.attrs(sx(styles.actions)).children(
							Button(h, { size: "sm", emphasis: "outline", type: "submit" })
								.attrs({ "aria-busy": travelling?.kind === "prompt" ? "true" : undefined })
								.disabled(travelling !== null || model.draft.trim() === "")
								.children(travelling?.kind === "prompt" ? t(h, "delegation.sending") : t(h, "delegation.send")),
						),
					),
		)
	},
})
