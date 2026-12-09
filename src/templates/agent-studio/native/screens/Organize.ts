import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Icon } from "../../../../native/Icon.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { type Arrangement, type ArrangementChange, emptyArrangement, sectionName } from "../../../../domain/Arrangement.ts"
import { CHOSEN_STATUSES, chosenWords } from "../../domain/Workspace.ts"
import { Arrange, GetArrangement, Organize } from "../../queries/GetArrangement.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { BulkAction, BulkResult, bulkNotice, bulkVerb, sectionId } from "../../components/Organize.ts"

// Organize on a phone, in a sheet over the list: for the workspaces picked there, file them in a section or
// set their status; and make, rename and remove sections. The list's own bar archives, marks read and pins.

const OrganizeSheetMessage = UiSchema.TaggedEnum({
	PickedBulk: { action: BulkAction },
	SettledBulk: { verb: Schema.String, result: BulkResult },
	ChangedNew: { name: Schema.String },
	PressedAdd: {},
	PressedRename: { section: Schema.String, name: Schema.String },
	ChangedRename: { name: Schema.String },
	PressedSaveRename: {},
	PressedRemove: { section: Schema.String },
	Settled: {},
	Failed: { reason: Schema.String },
	RequestedClose: {},
})

export const OrganizeSheetEvents = UiSchema.TaggedEnum({
	/** these went through: the list drops them from its picks */
	Changed: { done: Schema.Array(Schema.String) },
	Closed: {},
})

const NO_SECTION = "none"
const AUTOMATIC = "auto"

const styles = themed((t) => ({
	group: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	sections: { borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	section: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingStart: t.space.lg, paddingEnd: t.space.xs },
	sectionPressed: { backgroundColor: t.color.hover },
	name: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	hint: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	add: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
} as const))

const arrangementOf = ($: { readonly queries: { readonly arrangement: AsyncResult.AsyncResult<Arrangement, unknown> } }) => AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement)

const arrangeSections = (change: ArrangementChange) => Arrange.make({ change }).pipe(Command.match({
	onSuccess: () => OrganizeSheetMessage.Settled(),
	onFailure: (e) => OrganizeSheetMessage.Failed({ reason: e.reason }),
}))

export const OrganizeSheet = Native.component({
	name: "OrganizeSheet",
	props: Schema.Struct({ selected: Schema.Array(Schema.String) }),
	model: Schema.Struct({
		newSection: Schema.String,
		renaming: Schema.NullOr(Schema.Struct({ section: Schema.String, name: Schema.String })),
		busy: Schema.Boolean,
		error: Schema.NullOr(Schema.String),
	}),
	message: OrganizeSheetMessage,
	events: OrganizeSheetEvents,
	reads: { theme: themeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
	},
}).make({
	init: () => ({ newSection: "", renaming: null, busy: false, error: null }),
	update: {
		PickedBulk: ($, { action }) => {
			if ($.props.selected.length === 0 || $.model.busy) return $.model
			const verb = bulkVerb(action, arrangementOf($).sections)
			return $.evolve({ busy: true, error: null })
				.run(Organize.make({ ids: $.props.selected, action }).pipe(Command.map((result) => OrganizeSheetMessage.SettledBulk({ verb, result }))))
		},
		SettledBulk: ($, { verb, result }) => {
			const titles = new Map(AsyncResult.getOrElse($.queries.workspaces, () => []).map((w) => [w.id, w.title] as const))
			return $.evolve({ busy: false })
				.send(ToastProvider, showToast({ id: "organized", title: bulkNotice(verb, result, (id) => titles.get(id) ?? id), variant: result.refused.length === 0 ? "success" : "danger" }))
				.emit(OrganizeSheetEvents.Changed({ done: result.done }))
		},
		ChangedNew: ($, { name }) => $.evolve({ newSection: name, error: null }),
		PressedAdd: ($) => {
			const name = sectionName($.model.newSection)
			if ($.model.busy) return $.model
			if (name === "") return $.evolve({ error: "Name the section first." })
			return $.evolve({ busy: true, error: null }).run(arrangeSections({ _tag: "CreateSection", id: sectionId(name, arrangementOf($).sections), name }))
		},
		PressedRename: ($, { section, name }) => $.evolve({ renaming: { section, name }, error: null }),
		ChangedRename: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }), error: null }),
		PressedSaveRename: ($) => {
			const r = $.model.renaming
			return r === null || $.model.busy ? $.model : $.evolve({ busy: true, error: null }).run(arrangeSections({ _tag: "RenameSection", section: r.section, name: r.name }))
		},
		PressedRemove: ($, { section }) => ($.model.busy ? $.model : $.evolve({ busy: true, error: null }).run(arrangeSections({ _tag: "RemoveSection", section }))),
		Settled: ($) => $.evolve({ busy: false, newSection: "", renaming: null }),
		Failed: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		RequestedClose: ($) => $.emit(OrganizeSheetEvents.Closed()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const ids = h.props.selected
		const count = ids.length
		// a radio shows the picks' shared value, or none when they differ
		const shared = (of: (id: string) => string) => (count > 0 && ids.every((id) => of(id) === of(ids[0]!)) ? of(ids[0]!) : null)
		const sectionOf = (id: string) => (arrangement.sections.some((x) => x.id === arrangement.filed[id]) ? arrangement.filed[id]! : NO_SECTION)
		const statusOf = (id: string) => arrangement.chosen[id] ?? AUTOMATIC
		const pinned = count > 0 && ids.every((id) => arrangement.pinned.includes(id))
		return h.view.children(Sheet(h, {
			open: true,
			title: count === 0 ? "Sections" : count === 1 ? "Organize 1 workspace" : `Organize ${count} workspaces`,
			description: "Your own list. Nobody else sees it.",
			onOpenChange: (open) => (open ? undefined : OrganizeSheetMessage.RequestedClose()),
			children: [
				count > 0 && pinned && Button(h, { label: "Unpin", size: "sm", emphasis: "outline", disabled: model.busy, onPress: OrganizeSheetMessage.PickedBulk({ action: { _tag: "Pin", pinned: false } }) }).key("unpin"),
				count > 0 && arrangement.sections.length > 0 && RadioGroup(h, {
					key: "move",
					label: "Section",
					value: shared(sectionOf),
					disabled: model.busy,
					options: [...arrangement.sections.map((x) => ({ value: x.id, label: x.name })), { value: NO_SECTION, label: "No section" }],
					onChange: (value) => OrganizeSheetMessage.PickedBulk({ action: { _tag: "File", section: value === NO_SECTION ? null : value } }),
				}),
				count > 0 && RadioGroup(h, {
					key: "status",
					label: "Status",
					value: shared(statusOf),
					disabled: model.busy,
					options: [{ value: AUTOMATIC, label: "Automatic", description: "From the agent and the pull request" }, ...CHOSEN_STATUSES.map((x) => ({ value: x, label: chosenWords[x] }))],
					onChange: (value) => OrganizeSheetMessage.PickedBulk({ action: { _tag: "Choose", status: value === AUTOMATIC ? "" : value } }),
				}),
				h.view.key("sections").style(s.group).children(
					h.text.style(s.heading).prop("role", "heading").children("Your sections"),
					arrangement.sections.length === 0
						? h.text.style(s.hint).children("Group workspaces your own way.")
						: h.view.style(s.sections).children(arrangement.sections.map((x, i) =>
							model.renaming?.section === x.id
								? h.view.key(`rename-${x.id}`).style({ ...s.add, padding: theme.space.sm }).children(
									h.view.style(s.grow).children(TextField(h, { key: `name-${x.id}`, label: `Rename ${x.name}`, size: "sm", value: model.renaming.name, autoFocus: true, returnKey: "done", onChange: (name) => OrganizeSheetMessage.ChangedRename({ name }), onSubmit: OrganizeSheetMessage.PressedSaveRename() })),
									Button(h, { label: "Save", size: "sm", tone: "primary", busy: model.busy, onPress: OrganizeSheetMessage.PressedSaveRename() }),
								)
								: Pressable(h, { onPress: OrganizeSheetMessage.PressedRename({ section: x.id, name: x.name }), props: { ...pressFeedback(s.sectionPressed) } })
									.key(x.id).style(s.section).prop("role", "button").prop("accessibilityLabel", `${x.name}, rename`)
									.children(
										h.text.style(s.name).prop("numberOfLines", 1).children(x.name),
										Button(h, { label: `Remove ${x.name}`, iconOnly: true, size: "sm", emphasis: "ghost", tone: "danger", icon: Icon(h, "trash", { size: 16, color: theme.color.danger }), disabled: model.busy, onPress: OrganizeSheetMessage.PressedRemove({ section: x.id }), testID: `remove-${x.id}` }),
										i < arrangement.sections.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
									))),
					h.view.style(s.add).children(
						h.view.style(s.grow).children(TextField(h, { key: "new-section", testID: "new-section", label: "New section", size: "sm", placeholder: "Name", value: model.newSection, returnKey: "done", onChange: (name) => OrganizeSheetMessage.ChangedNew({ name }), onSubmit: OrganizeSheetMessage.PressedAdd() })),
						Button(h, { label: "Add", size: "sm", emphasis: "outline", busy: model.busy && model.renaming === null && model.newSection !== "", onPress: OrganizeSheetMessage.PressedAdd(), testID: "add-section" }),
					),
					model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
				),
			],
		}))
	},
})
