import * as Native from "@effect/ui-native/Native"
import {
	ApprovalLogic,
	ApprovalMessage,
	answeredLabel,
	dismissChoice,
	orderedChoices,
	primaryChoice,
	refusalOf,
	sending,
} from "../Approval.core.ts"
import { formatTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { approvalLabels } from "../locale/en/approval.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { PathIcon } from "./Icon.ts"
import { alpha, themed, themeOf } from "./Theme.ts"

const { t } = labels(approvalLabels)

// The question before a risky action runs, on a phone: the same rules as the browser's
// (../Approval.core.ts). Who asks and the tool sit under the title, then the exact arguments, then
// the answers as buttons wide enough for a thumb, the main one last. Once answered it says how and
// by whom; a refused answer says why and lets the person answer again.

const ALERT = "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
const TOOL = "M10.1 2.6a3.4 3.4 0 0 0-4.3 4.3L2.6 10.1a1.4 1.4 0 0 0 2 2l3.3-3.2a3.4 3.4 0 0 0 4.3-4.3l-2 2-1.7-.4-.4-1.7 2-2Z"

const styles = themed((t) => ({
	card: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, ...t.shadow.card },
	pending: { borderColor: t.color.lineStrong, ...t.shadow.raised },
	header: { flexDirection: "row", alignItems: "flex-start", gap: t.space.lg, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.md },
	toolIcon: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	heading: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.cardTitle, color: t.color.fg },
	asker: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: t.space.sm, rowGap: t.space.xxs },
	askerText: { ...t.type.meta, color: t.color.muted },
	tool: { ...t.type.code, color: t.color.faint },
	// what to watch for, between the title and the action's details
	warnings: { gap: t.space.xs, marginHorizontal: t.space.xl, marginBottom: t.space.lg, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: alpha(t.color.warning, 0.08) },
	warning: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	warningText: { ...t.type.body, flex: 1, color: t.color.fg },
	fields: { gap: t.space.md, paddingHorizontal: t.space.xl, paddingBottom: t.space.lg },
	field: { gap: t.space.xxs },
	label: { ...t.type.meta, color: t.color.faint },
	value: { ...t.type.body, color: t.color.fg },
	code: { ...t.type.code, color: t.color.fg, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	codeBox: { maxHeight: 200 },
	footer: { gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised, borderBottomStartRadius: t.corner.card, borderBottomEndRadius: t.corner.card },
	note: { ...t.type.meta, color: t.color.faint },
	outcome: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	outcomeText: { ...t.type.meta, flex: 1, color: t.color.muted },
	dot: { width: 6, height: 6, borderRadius: t.corner.pill, backgroundColor: t.color.faint },
	approved: { backgroundColor: t.color.success },
	refusal: { ...t.type.meta, color: t.color.danger },
	buttons: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	choice: { flexGrow: 1 },
} as const))

export const Approval = Native.component(ApprovalLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const state = props.state
		const pending = state._tag === "Pending"
		const canAnswer = props.can.includes("answer")
		const busy = sending(props)
		const refusal = refusalOf(props)
		const primary = primaryChoice(props.choices)
		const dismiss = dismissChoice(props.choices)
		const read = localeRead(h)
		const locale = props.locale ?? read?.locale
		const timeZone = props.timeZone ?? read?.timeZone
		const agent = props.actor.kind !== "person"
		const answered = answeredLabel(props)
		const when = state._tag === "Answered" && state.at.trim() !== ""
			? formatTime(state.at, { ...(locale === undefined ? {} : { locale }), ...(timeZone === undefined ? {} : { timeZone }) })
			: null

		return h.view
			.style({ ...s.card, ...(pending ? s.pending : {}) })
			.prop("testID", `approval-${props.id}`)
			.prop("accessibilityLabel", t(h, "approval.approvalTitle", { title: props.title }))
			.children(
				h.view.style(s.header).children(
					h.view.style(s.toolIcon).prop("importantForAccessibility", "no-hide-descendants").children(PathIcon(h, TOOL, { size: 16, viewBox: 16, color: theme.color.fg })),
					h.view.style(s.heading).children(
						h.text.style(s.title).prop("role", "heading").children(props.title),
						h.view.style(s.asker).children(
							Avatar(h, { id: props.actor.id, name: props.actor.name, agent, size: "xs" }),
							h.text.style(s.askerText).children(props.tool === undefined ? t(h, "approval.askedBy", { name: props.actor.name }) : t(h, "approval.nameWantsTo", { name: props.actor.name })),
							props.tool !== undefined && h.text.style(s.tool).prop("selectable", true).children(props.tool),
						),
					),
				),
				(props.warnings ?? []).length > 0 &&
					h.view.style(s.warnings).prop("accessibilityLabel", t(h, "approval.headsUp")).children(
						...(props.warnings ?? []).map((w, i) => h.view.key(`${i}`).style(s.warning).children(
							h.view.style({ paddingTop: 3 }).prop("importantForAccessibility", "no-hide-descendants").children(PathIcon(h, ALERT, { size: 14, color: theme.color.warning })),
							h.text.style(s.warningText).prop("selectable", true).children(w),
						)),
					),
				props.fields.length > 0 &&
					h.view.style(s.fields).children(
						...props.fields.map((f, i) =>
							h.view.key(`${i}:${f.label}`).style(s.field).children(
								h.text.style(s.label).children(f.label),
								f.kind === "code"
									? h.scroll.style(s.codeBox).children(h.text.style(s.code).prop("selectable", true).children(f.value))
									: h.text.style(s.value).prop("selectable", true).prop("numberOfLines", f.kind === "long" ? 0 : 6).children(f.value),
							)),
					),
				h.view.style(s.footer).prop("accessibilityLiveRegion", "polite").children(
					pending && props.expires !== undefined && h.text.style(s.note).children(props.expires),
					pending && !canAnswer && h.text.style(s.note).children(props.whoMayAnswer ?? t(h, "approval.someoneElseAnswersThis")),
					state._tag === "Answered" &&
						h.view.style(s.outcome).children(
							h.view.style({ ...s.dot, ...(state.choice === primary?.id ? s.approved : {}) }),
							h.text.style(s.outcomeText).children([answered, state.actor.name, when].filter((x) => x !== null).join(" · ")),
						),
					state._tag === "Expired" && h.text.style(s.note).children(t(h, "approval.expiredWithoutAnAnswer")),
					state._tag === "Retired" && h.text.style(s.note).children(state.reason),
					refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
					// while an answer travels the buttons stay, held, so nothing jumps
					pending && canAnswer &&
						h.view.style(s.buttons).children(
							...orderedChoices(props.choices).map((c) =>
								h.view.key(c.id).style(s.choice).children(Button(h, {
									label: c.label,
									tone: c.tone ?? (c.primary === true ? "primary" : "neutral"),
									emphasis: c.primary === true ? "solid" : c.id === dismiss?.id ? "outline" : "soft",
									busy: busy && model.chosen === c.id,
									busyLabel: `${c.label}…`,
									disabled: busy,
									onPress: ApprovalMessage.ClickedChoice({ choice: c.id }),
								})),
							),
						),
				),
			)
	},
})
