import type * as Native from "@effect/ui-native/Native"
import { dismissChoice, primaryChoice } from "../../../domain/Approval.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Button } from "../../../native/Button.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import type { ChannelApproval } from "../domain/Team.ts"

// Scout's question before it changes anything, on a phone: what it will do, the exact arguments,
// and the choices while it waits; once answered, who answered and how.

const styles = themed((t) => ({
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	title: { ...t.type.cardTitle, color: t.color.fg },
	tool: { ...t.type.code, color: t.color.faint },
	field: { gap: 2 },
	label: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg },
	choices: { flexDirection: "row", gap: t.space.sm, justifyContent: "flex-end", paddingTop: t.space.xs },
	answer: { ...t.type.meta, color: t.color.muted },
} as const))

export interface ApprovalCardOptions<M> {
	readonly approval: ChannelApproval
	/** the reader's answer is on its way: the buttons wait */
	readonly answering: boolean
	readonly onPick: (choice: string) => M
}

export const ApprovalCard = <M>(h: Native.H<M>, { approval, answering, onPick }: ApprovalCardOptions<M>) => {
	const s = styles(themeOf(h))
	const { state, choices } = approval
	const primary = primaryChoice(choices)
	const dismiss = dismissChoice(choices)
	const ordered = [...choices.filter((c) => c.id !== primary?.id), ...(primary === undefined ? [] : [primary])]
	return h.view.style(s.card).prop("testID", `approval-${approval.id}`).children(
		h.text.style(s.title).prop("role", "heading").children(approval.title),
		h.text.style(s.tool).children(approval.tool),
		...approval.fields.map((f) =>
			h.view.key(f.label).style(s.field).children(
				h.text.style(s.label).children(f.label),
				h.text.style(s.value).prop("selectable", true).children(f.value),
			)),
		state._tag === "Pending"
			? h.view.style(s.choices).children(
				...ordered.map((c) =>
					h.view.key(c.id).children(Button(h, {
						label: c.label,
						tone: c.id === primary?.id ? "primary" : c.tone ?? "neutral",
						emphasis: c.id === primary?.id ? "solid" : c.id === dismiss?.id ? "ghost" : "outline",
						busy: answering && c.id === primary?.id,
						busyLabel: "Recording…",
						disabled: answering,
						onPress: onPick(c.id),
					}))),
			)
			: h.text.style(s.answer).prop("accessibilityLiveRegion", "polite").children(
				state._tag === "Answered"
					? `${choices.find((c) => c.id === state.choice)?.answered ?? choices.find((c) => c.id === state.choice)?.label ?? state.choice} · ${state.actor.name} · ${formatTime(state.at, {}, { timeStyle: "short" })}`
					: state._tag === "Expired" ? "Expired" : state.reason,
			),
	)
}
