import * as Native from "@effect/ui-native/Native"
import { AccessRequestLogic, AccessRequestMessage, canRequest, NOTE_MAX, pickedRole, roleLabelOf } from "../AccessRequest.core.ts"
import { labels } from "../locale/labels.ts"
import { accessRequestLabels } from "../locale/en/accessRequest.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(accessRequestLabels)

// Asking for access on a phone: the same rules as the browser's (../AccessRequest.core.ts). It says
// the thing can't be opened, then offers the access to ask for, a note and Request access; asked, it
// says the request waits; declined, it offers to ask again.

const styles = themed((t) => ({
	root: { alignItems: "center", gap: t.space.lg, width: "100%", maxWidth: 420, alignSelf: "center" },
	mark: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: t.color.raised },
	text: { gap: t.space.xs, alignItems: "center" },
	title: { ...t.type.section, color: t.color.fg, textAlign: "center" },
	hint: { ...t.type.meta, color: t.color.muted, textAlign: "center" },
	form: { alignSelf: "stretch", gap: t.space.md },
	refusal: { ...t.type.meta, color: t.color.danger, textAlign: "center" },
} as const))

export const AccessRequest = Native.component(AccessRequestLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const asked = props.status === "asked"
		const role = pickedRole(props, model)
		const title = asked ? t(h, "accessRequest.asked") : props.status === "declined" ? t(h, "accessRequest.declined") : (props.title ?? t(h, "accessRequest.title"))
		const hint = asked
			? t(h, "accessRequest.askedHint", { role: roleLabelOf(props, props.asked ?? role ?? "") })
			: props.status === "declined" ? t(h, "accessRequest.declinedHint") : t(h, "accessRequest.hint")
		return h.view.style(s.root).prop("testID", "access-request").children(
			h.view.style(s.mark).prop("importantForAccessibility", "no").children(Icon(h, asked ? "clock" : "key", { size: 18, color: theme.color.muted })),
			h.view.style(s.text).children(
				h.text.style(s.title).prop("role", "heading").children(title),
				h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(hint),
			),
			!asked && h.view.style(s.form).children(
				props.roles.length > 1 && SegmentedControl(h, {
					key: "role", label: t(h, "accessRequest.role"), value: role, fullWidth: true, size: "sm", testID: "access-request-role",
					options: props.roles.map((r) => ({ value: r.value, label: r.label })),
					onChange: (value) => AccessRequestMessage.PickedRole({ role: value }),
				}),
				TextField(h, {
					key: "note", label: t(h, "accessRequest.note"), value: model.note, multiline: true, optional: true,
					placeholder: t(h, "accessRequest.notePlaceholder"), testID: "access-request-note",
					onChange: (text) => AccessRequestMessage.EditedNote({ text: text.slice(0, NOTE_MAX) }),
				}),
				Button(h, {
					label: t(h, "accessRequest.request"), tone: "primary", busy: props.pending === true, busyLabel: t(h, "accessRequest.requesting"),
					disabled: !canRequest(props), onPress: AccessRequestMessage.PressedRequest(), testID: "access-request-send",
				}),
			),
			(props.refusal ?? null) !== null && h.text.style(s.refusal).prop("role", "alert").children(props.refusal ?? ""),
		)
	},
})
