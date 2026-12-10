import * as Native from "@effect/ui-native/Native"
import {
	type DelegationPlanItem,
	DelegationLogic,
	DelegationMessage,
	type DelegationStep,
	inFlight,
	refusal,
	statusKey,
	working,
} from "../Delegation.core.ts"
import type { RunStatus } from "../domain/Run.ts"
import { labels } from "../locale/labels.ts"
import { agentPlanLabels } from "../locale/en/agentPlan.ts"
import { delegationLabels } from "../locale/en/delegation.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { TextField } from "./TextField.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

const { t } = labels(delegationLabels)
const plan = labels(agentPlanLabels)

const STEP_WORDS = {
	queued: "agentPlan.queued",
	running: "agentPlan.running",
	waiting: "agentPlan.waitingOnAPerson",
	succeeded: "agentPlan.done",
	failed: "agentPlan.failed",
	stopped: "agentPlan.stopped",
	skipped: "agentPlan.skipped",
	refused: "agentPlan.refused",
} as const

// A record handed to an agent, on a phone: the same rules as the browser's (../Delegation.core.ts).
// One card: the agent and its button (Delegate, or Stop while it works), what it's doing now, its plan
// and the steps it took as rows with a status ring, its answer once it ends, and a field to write to
// it while it works, with Send wide enough for a thumb.

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.cardTitle, flex: 1, minWidth: 0, color: t.color.fg },
	status: { ...t.type.body, color: t.color.muted },
	live: { color: t.color.fg },
	list: { gap: t.space.sm },
	listLabel: { ...t.type.meta, color: t.color.faint },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	ring: { paddingTop: t.space.xxs },
	rowText: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg },
	done: { color: t.color.muted, textDecorationLine: "line-through" },
	later: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	error: { ...t.type.meta, color: t.color.danger },
	answer: { ...t.type.body, color: t.color.fg },
	alert: { ...t.type.body, color: t.color.danger },
	prompt: { gap: t.space.sm },
} as const))

const stepRing = (theme: Theme, status: RunStatus, label: string) => {
	const c = theme.color
	switch (status) {
		case "succeeded": return { _tag: "Ring" as const, color: c.success, progress: 1, mark: "check" as const, label }
		case "failed": return { _tag: "Ring" as const, color: c.danger, progress: 1, mark: "cross" as const, label }
		case "refused": return { _tag: "Ring" as const, color: c.warning, progress: 1, mark: "cross" as const, label }
		case "running": return { _tag: "Ring" as const, color: c.info, progress: 0.5, label }
		case "waiting": return { _tag: "Ring" as const, color: c.warning, progress: 0.5, label }
		default: return { _tag: "Ring" as const, color: c.lineStrong, progress: 0, label }
	}
}

const planRing = (theme: Theme, item: DelegationPlanItem, label: string) =>
	item.status === "done"
		? { _tag: "Ring" as const, color: theme.color.success, progress: 1, mark: "check" as const, label }
		: { _tag: "Ring" as const, color: item.status === "in-progress" ? theme.color.info : theme.color.lineStrong, progress: 0, label }

export const Delegation = Native.component(DelegationLogic).make({
	view: (h, model) => {
		const props = h.props
		const id = props.id
		const agent = props.agent
		const session = props.session
		const can = props.can
		const theme = themeOf(h)
		const s = styles(theme)
		const live = working(session)
		const travelling = inFlight(props, model)
		const refused = refusal(props, model)
		const failed = session?.status === "failed" || session?.status === "refused"
		const stopping = session?.stopping === true || travelling?.kind === "stop"
		const planWord = (item: DelegationPlanItem) =>
			t(h, item.status === "done" ? "delegation.done" : item.status === "in-progress" ? "delegation.now" : "delegation.notStarted")
		const step = (st: DelegationStep) =>
			h.view.key(st.id).style(s.row).children(
				h.view.style(s.ring).children(GlyphView(h, stepRing(theme, st.status, plan.t(h, STEP_WORDS[st.status])))),
				h.view.style({ flex: 1, minWidth: 0, gap: themeOf(h).space.xxs }).children(
					h.text.style(s.rowText).children(st.fromPerson === true ? `${t(h, "delegation.you")}: ${st.title}` : st.title),
					st.duration !== undefined && h.text.style(s.meta).children(st.duration),
					st.error !== undefined && h.text.style(s.error).children(st.error),
				),
			)
		return h.view.style(s.card).prop("testID", `delegation-${id}`).children(
			h.view.style(s.head).children(
				Avatar(h, { id: agent.id, name: agent.name, agent: true, size: "xs" }),
				h.text.style(s.name).prop("role", "heading").children(agent.name),
				!live && can.includes("delegate") &&
					Button(h, {
						label: session === null ? t(h, "delegation.delegateTo", { name: agent.name }) : (h.props.againLabel ?? t(h, "delegation.delegateAgain")),
						size: "sm",
						emphasis: session === null ? "outline" : "ghost",
						busy: travelling?.kind === "delegate",
						disabled: travelling !== null,
						onPress: DelegationMessage.ClickedDelegate(),
					}),
				live && can.includes("stop") &&
					Button(h, {
						label: stopping ? t(h, "delegation.stopping") : t(h, "delegation.stop"),
						size: "sm",
						emphasis: "ghost",
						disabled: stopping,
						onPress: DelegationMessage.ClickedStop(),
					}),
			),
			h.text
				.style({ ...s.status, ...(live ? s.live : {}) })
				.prop("accessibilityLiveRegion", "polite")
				.children(live && session?.now !== undefined && session.stopping !== true && session.stale !== true ? session.now : t(h, statusKey(session))),
			session !== null && session.plan.length > 0 &&
				h.view.style(s.list).prop("accessibilityLabel", t(h, "delegation.plan", { name: agent.name })).children(
					h.text.style(s.listLabel).prop("role", "heading").children(t(h, "delegation.plan", { name: agent.name })),
					...session.plan.map((item) =>
						h.view.key(item.id).style(s.row).children(
							h.view.style(s.ring).children(GlyphView(h, planRing(theme, item, planWord(item)))),
							h.text.style({ ...s.rowText, ...(item.status === "done" ? s.done : item.status === "not-started" ? s.later : {}) }).children(item.label),
						)),
				),
			session !== null && session.steps.length > 0 &&
				h.view.style(s.list).children(
					h.text.style(s.listLabel).prop("role", "heading").children(t(h, "delegation.steps", { name: agent.name })),
					...session.steps.map(step),
				),
			!live && session?.answer !== undefined &&
				h.text.style(failed ? s.alert : s.answer).prop("role", failed ? "alert" : undefined).prop("selectable", true).children(session.answer),
			refused !== null && h.text.style(s.alert).prop("role", "alert").children(refused),
			refused !== null && model.sent?.kind === "prompt" &&
				Button(h, { label: t(h, "delegation.editAgain"), size: "sm", emphasis: "ghost", onPress: DelegationMessage.ClickedEditAgain() }),
			live && can.includes("prompt") && session?.stopping !== true &&
				h.view.style(s.prompt).children(
					TextField(h, {
						label: t(h, "delegation.message", { name: agent.name }),
						value: model.draft,
						onChange: (draft) => DelegationMessage.ChangedDraft({ draft }),
						onSubmit: DelegationMessage.SubmittedPrompt(),
						placeholder: t(h, "delegation.placeholder"),
						multiline: true,
						returnKey: "send",
						testID: `delegation-${id}-message`,
					}),
					Button(h, {
						label: t(h, "delegation.send"),
						busy: travelling?.kind === "prompt",
						busyLabel: t(h, "delegation.sending"),
						disabled: travelling !== null || model.draft.trim() === "",
						onPress: DelegationMessage.SubmittedPrompt(),
					}),
				),
		)
	},
})
