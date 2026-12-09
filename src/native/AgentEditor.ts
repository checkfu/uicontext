import * as Native from "@effect/ui-native/Native"
import {
	AgentEditorLogic,
	AgentEditorMessage,
	canDelete,
	canOpenDraft,
	canPublish,
	changedElsewhere,
	dirtyFields,
	editable,
	idle,
	locked,
	modelOption,
	nameTyped,
	shown,
} from "../AgentEditor.core.ts"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { Chip, ChipList } from "./Chip.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { RowSeparator } from "./Separator.ts"
import { SettingsSaveBar, SettingsSection } from "./Settings.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { AgentEditorEvents, AgentEditorProps } from "../AgentEditor.core.ts"

// Agent settings on a phone: the browser's rules (../AgentEditor.core.ts) as grouped sections. The
// text fields are drafts saved from the bar that rises when one changes; the model and each choice
// are radios, tools are switches, and knowledge is rows with Remove. All of them ask at once, as on
// the web. Publish sits by the version; Delete asks first, and asks for the name when the app wants it.
//
//   AgentEditor(h, { key: "agent", props: { id, name, instructions: { value }, tools, can: ["edit"] },
//     onEmit: { RequestedSave: (s) => Msg.SavedAgent(s), RequestedTool: ..., ... } })

const versionWords = {
	draft: { tone: "neutral", label: "Draft" },
	published: { tone: "success", label: "Published" },
	changed: { tone: "warning", label: "Unpublished changes" },
	locked: { tone: "info", label: "Live version" },
} as const

const styles = themed((t) => ({
	root: { gap: t.space.xxl },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.lg },
	headText: { flex: 1, minWidth: 0, gap: t.space.xs, alignItems: "flex-start" },
	name: { ...t.type.cardTitle, fontSize: t.font.xl, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.faint },
	emoji: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.raised },
	emojiText: { fontSize: 22 },
	fields: { gap: t.space.lg },
	tokens: { gap: t.space.xs },
	tokenLabel: { ...t.type.meta, color: t.color.muted },
	row: { paddingVertical: t.space.sm, paddingHorizontal: t.space.lg },
	source: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm, paddingHorizontal: t.space.lg },
	sourceText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	sourceLabel: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	sourceDetail: { ...t.type.meta, color: t.color.faint },
	none: { ...t.type.body, color: t.color.faint, padding: t.space.lg },
	add: { padding: t.space.md, alignItems: "flex-start" },
	danger: { gap: t.space.md, alignItems: "flex-start" },
	dangerText: { ...t.type.body, color: t.color.muted },
	reason: { ...t.type.meta, color: t.color.danger },
} as const))

export const AgentEditor = Native.component(AgentEditorLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		// row separators start where the row's text does
		const inset = theme.space.lg
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const canEdit = editable(props)
		const busy = !idle(props)
		const dirty = dirtyFields(model, props)
		const name = shown(model, props, "name")
		const instructions = shown(model, props, "instructions")
		const version = props.version
		const deleteLabel = props.deletion?.label ?? "Delete"
		const publishable = props.can.includes("publish") && (version?.state === "draft" || version?.state === "changed")
		const picked = props.model === undefined ? undefined : modelOption(props, props.model.value)
		const max = props.instructions.maxLength

		const head = h.view.key("head").style(s.head).children(
			props.picture?.emoji !== undefined
				? h.view.style(s.emoji).prop("accessibilityElementsHidden", true).children(h.text.style(s.emojiText).children(props.picture.emoji))
				: Avatar(h, { id: props.id, name: name.trim() === "" ? props.name : name, image: props.picture?.src, size: "lg", decorative: true }),
			h.view.style(s.headText).children(
				h.text.style(s.name).prop("role", "heading").prop("numberOfLines", 2).children(name.trim() === "" ? props.name : name),
				version !== undefined && StatusBadge(h, { tone: versionWords[version.state].tone, label: version.label === undefined ? versionWords[version.state].label : `${versionWords[version.state].label} · ${version.label}` }),
				version?.note !== undefined && h.text.style(s.note).children(version.note),
			),
			publishable && Button(h, { label: "Publish", size: "sm", tone: "primary", busy: pending === "publish", busyLabel: "Publishing…", disabled: !canPublish(model, props), onPress: AgentEditorMessage.ClickedPublish(), testID: "agent-publish" }),
		)

		const notices = [
			publishable && dirty.length > 0 && h.text.key("publish-why").style(s.note).children("Save your changes first, then publish."),
			locked(props) && h.view.key("locked").children(
				Callout(h, { tone: "info" }, "This is the live version. Edit opens a draft; running work keeps this one."),
			),
			locked(props) && props.can.includes("edit") && h.view.key("open-draft").style(s.danger).children(
				Button(h, { label: "Edit", size: "sm", tone: "primary", emphasis: "soft", busy: pending === "edit", busyLabel: "Opening…", disabled: !canOpenDraft(props), onPress: AgentEditorMessage.ClickedEdit() }),
			),
			props.readOnly !== undefined && h.view.key("readonly").children(Callout(h, { tone: props.readOnly.tone }, props.readOnly.text)),
			refusal !== null && h.view.key("refusal").children(Callout(h, { tone: "danger" }, refusal)),
			changedElsewhere(model, props) && h.view.key("elsewhere").children(Callout(h, { tone: "warning" }, "Someone changed these settings while you were editing. Saving replaces their change; Discard keeps it.")),
		]

		const tokens = props.instructions.tokens ?? []
		const about = SettingsSection(h, {
			title: "About",
			card: "padded",
			children: h.view.style(s.fields).children(
				TextField(h, { key: "name", label: "Name", value: name, required: true, disabled: !canEdit, ...(name.trim() === "" ? { error: "Give the agent a name." } : {}), onChange: (text) => AgentEditorMessage.UpdatedName({ text }), testID: "agent-name" }),
				props.description !== undefined && TextField(h, { key: "description", label: "Description", value: shown(model, props, "description"), disabled: !canEdit, onChange: (text) => AgentEditorMessage.UpdatedDescription({ text }), testID: "agent-description" }),
				TextField(h, {
					key: "instructions",
					label: props.instructions.label ?? "Instructions",
					value: instructions,
					multiline: true,
					disabled: !canEdit,
					...(props.instructions.placeholder === undefined ? {} : { placeholder: props.instructions.placeholder }),
					...(props.instructions.hint === undefined ? {} : { description: props.instructions.hint }),
					...(max === undefined ? {} : { hint: `${instructions.length}/${max}`, hintOver: instructions.length > max }),
					onChange: (text) => AgentEditorMessage.UpdatedInstructions({ text }),
					testID: "agent-instructions",
				}),
				canEdit && tokens.length > 0 && h.view.key("tokens").style(s.tokens).children(
					h.text.style(s.tokenLabel).children("Insert a field"),
					ChipList(h, { label: "Insert a field" }, tokens.map((token) => Chip(h, { label: token.label, onPress: AgentEditorMessage.PickedToken({ insert: token.insert }) }).key(token.insert))),
				),
			),
		})

		const modelSection = props.model !== undefined && SettingsSection(h, {
			title: props.model.label ?? "Model",
			...(props.model.hint === undefined ? {} : { description: props.model.hint }),
			card: "padded",
			children: h.view.children(
				RadioGroup(h, {
					key: "model",
					ariaLabel: props.model.label ?? "Model",
					value: props.model.value,
					disabled: !canEdit || busy,
					options: props.model.options.map((o) => ({
						value: o.value,
						label: o.note === undefined ? o.label : `${o.label} · ${o.note}`,
						...(o.disabled ?? o.description) === undefined ? {} : { description: (o.disabled ?? o.description)! },
						disabled: o.disabled !== undefined,
					})),
					onChange: (value) => AgentEditorMessage.PickedModel({ value }),
				}),
				pending === "model" && h.text.style(s.note).children("Changing…"),
				pending !== "model" && picked?.description === undefined && picked?.note !== undefined && h.text.style(s.note).children(picked.note),
			),
		})

		const choiceSections = (props.choices ?? []).map((c) =>
			h.view.key(`choice-${c.id}`).children(
				SettingsSection(h, {
					title: c.label,
					...(c.hint === undefined ? {} : { description: c.hint }),
					card: "padded",
					children: RadioGroup(h, {
						key: c.id,
						ariaLabel: c.label,
						value: c.value,
						disabled: !canEdit || busy,
						options: c.options.map((o) => ({
							value: o.value,
							label: o.note === undefined ? o.label : `${o.label} · ${o.note}`,
							...(o.disabled ?? o.description) === undefined ? {} : { description: (o.disabled ?? o.description)! },
							disabled: o.disabled !== undefined,
						})),
						onChange: (value) => AgentEditorMessage.PickedOption({ choice: c.id, value }),
					}),
				}),
			),
		)

		const tools = props.tools
		const toolsSection = tools !== undefined && SettingsSection(h, {
			title: tools.label ?? "Tools",
			...(tools.hint === undefined ? {} : { description: tools.hint }),
			card: "flush",
			children: tools.items.length === 0
				? h.text.style(s.none).children("No tools are available.")
				: h.view.children(
						...tools.items.map((tool, i) =>
							h.view.key(tool.id).style(s.row).children(
								Switch(h, {
									key: tool.id,
									checked: tool.on,
									label: tool.label,
									...(tool.disabled ?? tool.description) === undefined ? {} : { description: (tool.disabled ?? tool.description)! },
									disabled: !canEdit || busy || tool.disabled !== undefined,
									onToggle: (on) => AgentEditorMessage.ToggledTool({ tool: tool.id, on }),
									testID: `agent-tool-${tool.id}`,
								}),
								i < tools.items.length - 1 && RowSeparator(h, { inset }),
							),
						),
					),
		})

		const knowledge = props.knowledge
		const knowledgeSection = knowledge !== undefined && SettingsSection(h, {
			title: knowledge.label ?? "Knowledge",
			...(knowledge.hint === undefined ? {} : { description: knowledge.hint }),
			card: "flush",
			children: h.view.children(
				knowledge.items.length === 0
					? h.text.key("none").style(s.none).children("Nothing added yet.")
					: h.view.key("sources").children(
							...knowledge.items.map((source, i) =>
								h.view.key(source.id).style(s.source).children(
									h.view.style(s.sourceText).children(
										h.text.style(s.sourceLabel).prop("numberOfLines", 1).children(source.label),
										source.detail !== undefined && h.text.style(s.sourceDetail).prop("numberOfLines", 1).children(source.detail),
									),
									canEdit && Button(h, { label: "Remove", size: "sm", emphasis: "ghost", disabled: busy, onPress: AgentEditorMessage.ClickedRemoveKnowledge({ source: source.id }) })
										.prop("accessibilityLabel", `Remove ${source.label}`),
									i < knowledge.items.length - 1 && RowSeparator(h, { inset }),
								),
							),
						),
				canEdit && knowledge.addLabel !== undefined && h.view.key("add").style(s.add).children(
					Button(h, { label: knowledge.addLabel, size: "sm", emphasis: "ghost", busy: pending === "knowledge", busyLabel: "Adding…", disabled: busy, onPress: AgentEditorMessage.ClickedAddKnowledge(), testID: "agent-add-knowledge" }),
				),
			),
		})

		const danger = props.can.includes("delete") && h.view.key("danger").style(s.danger).children(
			h.text.style(s.dangerText).children(props.deletion?.consequences ?? "Deleting can't be undone."),
			Button(h, { label: deleteLabel, size: "sm", tone: "danger", emphasis: "outline", busy: pending === "delete", busyLabel: "Deleting…", disabled: !canDelete(props), onPress: AgentEditorMessage.ClickedDelete(), testID: "agent-delete" })
				.prop("accessibilityLabel", `${deleteLabel} ${props.name}`),
		)

		return h.view.style(s.root).prop("testID", `agent-editor-${props.id}`).children(
			head,
			...notices,
			about,
			modelSection,
			...choiceSections,
			toolsSection,
			knowledgeSection,
			danger,
			canEdit && (dirty.length > 0 || pending === "save") && SettingsSaveBar(h, {
				state: pending === "save" ? "saving" : refusal !== null && model.sent ? "failed" : "dirty",
				changes: dirty.length,
				...(refusal !== null && model.sent ? { error: refusal } : {}),
				onSave: AgentEditorMessage.SubmittedSave(),
				onDiscard: AgentEditorMessage.ClickedDiscard(),
			}),
			ConfirmDialog(h, {
				key: "agent-delete",
				open: model.confirming,
				title: `${deleteLabel} “${props.name}”?`,
				description: props.deletion?.consequences ?? "Deleting can't be undone.",
				confirmLabel: deleteLabel,
				confirmDisabled: !nameTyped(model, props),
				onCancel: AgentEditorMessage.ClickedCancelDelete(),
				onConfirm: AgentEditorMessage.ConfirmedDelete(),
				...(props.deletion?.confirmName === true
					? { body: TextField(h, { key: "confirm-name", label: `Type ${props.name} to confirm`, value: model.typedName, autoCapitalize: "none", onChange: (text) => AgentEditorMessage.UpdatedConfirmName({ text }), testID: "agent-confirm-name" }) }
					: {}),
			}),
		)
	},
})
