import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { labelledOf, linesOf, type SampleEmailPart, SampleEmailLogic, SampleEmailMessage, selectedOf } from "../SampleEmail.core.ts"
import { labels } from "../locale/labels.ts"
import { sampleEmailLabels } from "../locale/en/sampleEmail.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { SampleEmailEvents, SampleEmailProps } from "../SampleEmail.core.ts"

const { t } = labels(sampleEmailLabels)

// A sample email on a phone: the browser's (../SampleEmail.core.ts) as its subject and body lines.
// Selecting inside text is fiddly under a thumb, so a labelled value marks at a tap, and any line
// opens a sheet with its value and a name to change before Mark.
//
//   SampleEmail(h, { key: sample.id, props: { from, subject, body, marked },
//     onEmit: only({ RequestedMark: ({ label, value }) => Msg.Marked({ label, value }) }) })

const styles = themed((t) => ({
	root: { gap: t.space.sm, padding: t.space.md, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, backgroundColor: t.color.raised, alignSelf: "stretch" },
	title: { ...t.type.control, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	label: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, paddingTop: t.space.xs },
	lines: { borderRadius: t.corner.control, backgroundColor: t.color.panel, paddingVertical: t.space.xxs },
	line: { minHeight: t.density.row - t.space.xs, justifyContent: "center", paddingHorizontal: t.space.md, paddingVertical: t.space.xs },
	pressed: { backgroundColor: t.color.hover },
	lineText: { ...t.type.body, fontFamily: t.monospace, fontSize: t.font.sm, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	sheet: { gap: t.space.md },
	quote: { ...t.type.body, fontFamily: t.monospace, fontSize: t.font.sm, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
} as const))

export const SampleEmail = /* @__PURE__ */ Native.component(SampleEmailLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const may = props.disabled !== true
		const labelled = labelledOf(props).filter((v) => !v.marked)
		const line = model.line
		const problem = model.problem === null ? undefined : t(h, `sampleEmail.${model.problem.key}`, { name: model.problem.name })
		const lineRows = (part: SampleEmailPart) =>
			h.view.style(s.lines).children(
				...linesOf(props, part).map((l) =>
					may
						? Pressable(h, { onPress: SampleEmailMessage.PressedLine({ part, start: l.start, end: l.end }), props: { ...pressFeedback(s.pressed) } })
							.key(`${part}-${l.start}`)
							.style(s.line)
							.prop("accessibilityRole", "button")
							.prop("accessibilityLabel", l.text.trim())
							.prop("accessibilityHint", t(h, "sampleEmail.markLine"))
							.prop("testID", `sample-email-line-${part}-${l.start}`)
							.children(h.text.style(s.lineText).children(l.text))
						: h.view.key(`${part}-${l.start}`).style(s.line).children(h.text.style(s.lineText).prop("selectable", true).children(l.text)),
				),
			)
		return h.view.style(s.root).prop("testID", "sample-email").children(
			h.text.style(s.title).prop("role", "heading").children(t(h, "sampleEmail.title")),
			props.from !== "" && h.text.style(s.meta).children(t(h, "sampleEmail.from", { from: props.from })),
			h.text.style(s.label).children(t(h, "sampleEmail.subject")),
			lineRows("subject"),
			h.text.style(s.label).children(t(h, "sampleEmail.body")),
			lineRows("body"),
			may && labelled.length > 0 && h.text.style(s.label).children(t(h, "sampleEmail.labelled")),
			may && labelled.length > 0 && h.view.style(s.chips).children(
				...labelled.map((v) => Chip(h, {
					label: `${v.label}: ${v.value}`,
					onPress: SampleEmailMessage.ClickedLabelled({ part: v.part, start: v.start }),
					testID: `sample-email-mark-${v.part}-${v.start}`,
				}).key(`${v.part}-${v.start}`)),
			),
			may && h.text.style(s.meta).children(t(h, "sampleEmail.lineHint")),
			problem !== undefined && line === null && h.text.style(s.problem).prop("accessibilityLiveRegion", "polite").children(problem),
			Sheet(h, {
				open: line !== null,
				title: t(h, "sampleEmail.markLine"),
				onOpenChange: (open) => (open ? undefined : SampleEmailMessage.ClosedLine()),
				children: line === null ? [] : [
					h.view.style(s.sheet).children(
						h.text.style(s.quote).children(selectedOf(props, { part: line.part, start: line.start, end: line.end })),
						TextField(h, {
							label: t(h, "sampleEmail.value"), value: model.value, autoCapitalize: "none",
							onChange: (value) => SampleEmailMessage.TypedValue({ value }), testID: "sample-email-value",
						}),
						TextField(h, {
							label: t(h, "sampleEmail.name"), value: model.name, placeholder: t(h, "sampleEmail.namePlaceholder"), autoCapitalize: "sentences", returnKey: "done",
							onChange: (value) => SampleEmailMessage.TypedName({ value }), onSubmit: SampleEmailMessage.ClickedMark(),
							...(problem === undefined ? {} : { error: problem }), testID: "sample-email-name",
						}),
					),
				],
				footer: [
					Button(h, { label: t(h, "sampleEmail.cancel"), emphasis: "ghost", onPress: SampleEmailMessage.ClosedLine(), testID: "sample-email-cancel" }),
					Button(h, { label: t(h, "sampleEmail.mark"), tone: "primary", onPress: SampleEmailMessage.ClickedMark(), testID: "sample-email-mark" }),
				],
			}),
		)
	},
})
