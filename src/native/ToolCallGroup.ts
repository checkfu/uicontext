import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { formatElapsed } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { toolCallGroupLabels } from "../locale/en/toolCallGroup.ts"
import { callWords, isOpen, live, shortTarget, type ToolCall, ToolCallGroupLogic, ToolCallGroupMessage, type ToolCallKind, toolCallSummary } from "../ToolCallGroup.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon, type IconName } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

export { ToolCallGroupProps } from "../ToolCallGroup.core.ts"

const { t } = labels(toolCallGroupLabels)

// Tool calls on a phone: the same group as the browser's (../ToolCallGroup.core.ts). Folded, one
// sentence ("Read 4 files, ran 2 commands"); tap it to see each call. While a call runs the group is
// open and says what's happening now. A failed call shows its output.

const kindIcons: Record<ToolCallKind, IconName> = {
	read: "doc",
	search: "search",
	list: "folder",
	edit: "pencil",
	create: "plus",
	delete: "trash",
	run: "terminal",
	fetch: "globe",
	browse: "globe",
	think: "spark",
	other: "plug",
}

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	header: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, alignSelf: "flex-start", maxWidth: "100%", paddingHorizontal: t.space.sm, marginStart: -t.space.sm, borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	summary: { ...t.type.meta, flexShrink: 1, color: t.color.muted },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	failed: { color: t.color.danger },
	list: { gap: t.space.xs, borderStartWidth: 2, borderColor: t.color.line, paddingStart: t.space.md, marginStart: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: 24 },
	verb: { ...t.type.meta, color: t.color.muted },
	queued: { color: t.color.faint },
	target: { ...t.type.code, fontSize: t.font.sm, flex: 1, minWidth: 0, color: t.color.fg },
	added: { ...t.type.meta, color: t.color.success, fontVariant: ["tabular-nums"] },
	removed: { ...t.type.meta, color: t.color.danger, fontVariant: ["tabular-nums"] },
	meta: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	output: { ...t.type.code, fontSize: t.font.xs, padding: t.space.sm, borderRadius: t.corner.control, color: t.color.danger, backgroundColor: t.color.raised },
} as const))

const metaOf = (from: object, call: ToolCall) =>
	call.status === "failed" ? t(from, "toolCallGroup.failed")
		: call.status === "waiting" ? t(from, "toolCallGroup.waitingForYou")
		: call.status === "queued" ? t(from, "toolCallGroup.next")
		: call.status === "stopped" ? t(from, "toolCallGroup.stopped")
		: call.duration !== undefined && call.status !== "running" ? formatElapsed(call.duration) : ""

export const ToolCallGroup = Native.component(ToolCallGroupLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const open = isOpen(model, props)
		const current = props.calls.find((c) => c.status === "running") ?? props.calls.find((c) => live(c.status))
		const failed = props.calls.filter((c) => c.status === "failed").length
		const summary = current !== undefined ? `${callWords(current)} ${shortTarget(current)}…` : toolCallSummary(props.calls, locale, h)
		return h.view.style(s.root).children(
			Pressable(h, { onPress: ToolCallGroupMessage.ClickedHeader(), props: { ...pressFeedback(s.pressed) } }).style(s.header)
				.prop("role", "button")
				// the header's words as it shows them
				.prop("accessibilityLabel", [
					summary,
					failed > 0 ? t(h, "toolCallGroup.formatnumberFailed", { formatNumber: formatNumber(failed, locale) }) : undefined,
					current !== undefined && props.calls.length > 1 ? t(h, "toolCallGroup.formatnumberCalls", { formatNumber: formatNumber(props.calls.length, locale) }) : undefined,
				].filter((w) => w !== undefined).join(", "))
				.prop("accessibilityState", a11yState({ expanded: open }))
				.children(
					Icon(h, current !== undefined ? "clock" : open ? "chevronDown" : "forward", { size: 14, color: current !== undefined ? theme.color.info : theme.color.faint }),
					h.text.style(s.summary).prop("numberOfLines", 1).children(summary),
					failed > 0 && h.text.style({ ...s.count, ...s.failed }).children(t(h, "toolCallGroup.formatnumberFailed", { formatNumber: formatNumber(failed, locale) })),
					current !== undefined && props.calls.length > 1 && h.text.style(s.count).children(t(h, "toolCallGroup.formatnumberCalls", { formatNumber: formatNumber(props.calls.length, locale) })),
				),
			open && h.view.style(s.list).prop("accessibilityLabel", t(h, "toolCallGroup.toolCalls")).children(...props.calls.map((call) => {
				const isFailed = call.status === "failed"
				const meta = metaOf(h, call)
				return h.view.key(call.id).children(
					h.view.style(s.row).prop("accessible", true).prop("accessibilityLabel", [callWords(call), call.target, meta].filter((x) => x !== "").join(", ")).children(
						Icon(h, call.status === "running" ? "clock" : kindIcons[call.kind], { size: 14, color: isFailed ? theme.color.danger : call.status === "running" ? theme.color.info : theme.color.faint }),
						h.text.style({ ...s.verb, ...(isFailed ? s.failed : call.status === "queued" ? s.queued : {}) }).children(callWords(call)),
						call.target !== "" && h.text.style(s.target).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(call.target),
						(call.additions ?? 0) > 0 && h.text.style(s.added).children(`+${formatNumber(call.additions ?? 0, locale)}`),
						(call.deletions ?? 0) > 0 && h.text.style(s.removed).children(`−${formatNumber(call.deletions ?? 0, locale)}`),
						meta !== "" && h.text.style({ ...s.meta, ...(isFailed ? s.failed : {}) }).children(meta),
					),
					isFailed && call.output !== undefined && h.text.style(s.output).prop("selectable", true).prop("numberOfLines", 12).children(call.output),
				)
			})),
		)
	},
})
