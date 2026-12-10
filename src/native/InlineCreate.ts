import * as Native from "@effect/ui-native/Native"
import { choicesOf, chosenLabel, InlineCreateLogic, InlineCreateMessage, isOpen, NONE, refusal, valuesOf } from "../InlineCreate.core.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { inlineCreateLabels } from "../locale/en/inlineCreate.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { InlineCreateEvents, InlineCreateProps } from "../InlineCreate.core.ts"

const { t: say } = labels(inlineCreateLabels)

// Inline Create on a phone: an "Add …" button that opens a card in place, with a title, an optional
// description and a chip per field, each a sheet of its choices. Return creates and keeps the card
// for the next one; Done closes it. The rules are ../InlineCreate.core.ts, shared with the browser.
//
//   InlineCreate(h, { props: { id: issue.id, label: "Add sub-issue", fields, values }, onEmit: { RequestedCreate: (e) => Msg.Created(e) } })

const styles = themed((t) => ({
	closed: { alignItems: "flex-start", gap: t.space.xs },
	card: {
		gap: t.space.md, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous",
		borderWidth: t.stroke.control, borderColor: t.color.lineStrong, backgroundColor: t.color.panel,
	},
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
	alert: { ...t.type.meta, color: t.color.danger },
} as const))

export const InlineCreate = Native.component(InlineCreateLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const refused = refusal(props, model)
		const alert = refused !== null && h.view.key("alert").style(s.closed).children(
			h.text.style(s.alert).prop("role", "alert").children(refused.reason),
			Button(h, { label: say(h, "inlineCreate.editAgain"), size: "sm", emphasis: "ghost", onPress: InlineCreateMessage.ClickedEditAgain({ request: refused.request }) }),
		)
		const base = props.id.replaceAll(/[^\w-]/gu, "-")
		if (!isOpen(props, model)) {
			return h.view.style(s.closed).children(
				Button(h, { label: props.label, size: "sm", emphasis: "ghost", icon: Icon(h, "plus", { size: 16, color: theme.color.muted }), onPress: InlineCreateMessage.ClickedAdd(), testID: `inline-create-${base}` }),
				alert,
			)
		}
		const values = valuesOf(props, model)
		const blank = model.title.trim() === ""
		return h.view.style(s.card).prop("accessibilityLabel", props.label).prop("testID", `inline-create-${base}-card`).children(
			TextField(h, {
				key: "title",
				label: say(h, "inlineCreate.title"),
				hideLabel: true,
				placeholder: props.placeholder ?? say(h, "inlineCreate.title"),
				value: model.title,
				onChange: (title) => InlineCreateMessage.ChangedTitle({ title }),
				onSubmit: InlineCreateMessage.Submitted({ close: false }),
				returnKey: "next",
				autoFocus: true,
				size: "sm",
				testID: `inline-create-${base}-title`,
			}),
			props.describe === true && TextField(h, {
				key: "description",
				label: say(h, "inlineCreate.description"),
				hideLabel: true,
				placeholder: say(h, "inlineCreate.addDescription"),
				value: model.description,
				onChange: (description) => InlineCreateMessage.ChangedDescription({ description }),
				multiline: true,
				size: "sm",
				testID: `inline-create-${base}-description`,
			}),
			(props.fields ?? []).length > 0 && h.view.style(s.chips).prop("accessibilityLabel", say(h, "inlineCreate.fields")).children(
				...(props.fields ?? []).map((field) => {
					const value = values[field.key] ?? null
					return Menu(h, {
						key: `chip:${field.key}`,
						props: {
							label: say(h, "inlineCreate.chip", { field: field.label, value: chosenLabel(field, value) }),
							size: "sm",
							title: field.label,
							entries: [{ _tag: "Radio", group: field.key, value: value ?? NONE, options: choicesOf(field) }],
						},
						onEmit: only({ RequestedPickRadio: ({ group, value: picked }) => InlineCreateMessage.PickedValue({ key: group, value: picked }) }),
					})
				}),
			),
			h.view.style(s.actions).children(
				Button(h, { label: model.seq > 0 && blank ? say(h, "inlineCreate.done") : say(h, "inlineCreate.cancel"), size: "sm", emphasis: "ghost", onPress: InlineCreateMessage.ClickedCancel(), testID: `inline-create-${base}-cancel` }),
				Button(h, { label: say(h, "inlineCreate.create"), size: "sm", tone: "primary", emphasis: "solid", disabled: blank, onPress: InlineCreateMessage.Submitted({ close: false }), testID: `inline-create-${base}-create` }),
			),
			alert,
		)
	},
})
