import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { SearchList } from "../../../../native/SearchList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { only } from "../../../../Emit.ts"
import { CommitMessage } from "../../domain/Workspace.ts"
import { ListBranches } from "../../queries/ListBranches.ts"

// How an open pull request merges, on a phone: the branch it merges into (Change opens a branch search
// in a sheet) and the squash commit message the agent wrote, which the person can rewrite in a sheet.
// The host answers a move on its own time, so the old branch stays until it does.

const Message = UiSchema.TaggedEnum({
	ToggledBranches: { open: Schema.Boolean },
	SearchedBranches: { query: Schema.String },
	PickedBranch: { name: Schema.String },
	PressedEdit: {},
	EditedMessage: { text: Schema.String },
	PressedSave: {},
	ClosedEditor: {},
})

export const MergeDetailsEvents = UiSchema.TaggedEnum({
	RequestedBase: { base: Schema.String },
	RequestedMessage: { message: Schema.String },
})

const styles = themed((t) => ({
	root: { gap: t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.meta, color: t.color.muted },
	branch: { ...t.type.code, color: t.color.fg },
	moving: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.meta, color: t.color.danger },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	message: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.faint },
} as const))

const BY = { writing: "The agent is writing it", written: "Written by the agent", edited: "Yours", failed: "Not written" } as const

export const MergeDetails = Native.component({
	name: "MergeDetails",
	props: Schema.Struct({
		repo: Schema.String,
		base: Schema.String,
		branch: Schema.String,
		movingTo: Schema.NullOr(Schema.String),
		refused: Schema.NullOr(Schema.String),
		message: Schema.NullOr(CommitMessage),
		canChangeBase: Schema.Boolean,
		canEditMessage: Schema.Boolean,
		/** the last message save is on its way */
		saving: Schema.Boolean,
	}),
	model: Schema.Struct({ branchesOpen: Schema.Boolean, query: Schema.String, draft: Schema.NullOr(Schema.String) }),
	message: Message,
	events: MergeDetailsEvents,
	reads: { theme: themeSource },
	queries: {
		branches: { query: ListBranches, args: ({ model, props }) => (model.branchesOpen ? { repo: props.repo, query: model.query } : undefined) },
	},
}).make({
	init: () => ({ branchesOpen: false, query: "", draft: null }),
	update: {
		ToggledBranches: ($, { open }) => $.evolve({ branchesOpen: open, query: "" }),
		SearchedBranches: ($, { query }) => $.evolve({ query }),
		PickedBranch: ($, { name }) => name === $.props.base || name === $.props.branch
			? $.evolve({ branchesOpen: false, query: "" })
			: $.evolve({ branchesOpen: false, query: "" }).emit(MergeDetailsEvents.RequestedBase({ base: name })),
		PressedEdit: ($) => $.evolve({ draft: $.props.message === null || $.props.message.state === "failed" ? "" : $.props.message.text }),
		EditedMessage: ($, { text }) => $.evolve({ draft: text }),
		PressedSave: ($) => $.model.draft === null ? $.model : $.evolve({ draft: null }).emit(MergeDetailsEvents.RequestedMessage({ message: $.model.draft })),
		ClosedEditor: ($) => $.evolve({ draft: null }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const p = h.props
		const found = AsyncResult.getOrElse(h.queries.branches, () => ({ branches: [], truncated: false }))
		const searching = !AsyncResult.isSuccess(h.queries.branches) || AsyncResult.isWaiting(h.queries.branches)
		const m = p.message
		return h.view.style(s.root).children(
			h.view.key("base").style(s.row).children(
				h.view.style(s.text).children(
					h.text.style(s.label).children("Merges into"),
					h.text.style(s.branch).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(p.base),
					p.movingTo !== null && h.text.style(s.moving).prop("role", "status").children(`Moving to ${p.movingTo}…`),
				),
				p.canChangeBase && p.movingTo === null && Button(h, { label: "Change", size: "sm", emphasis: "ghost", onPress: Message.ToggledBranches({ open: true }), testID: "target-branch-change" }),
			),
			p.refused !== null && h.text.key("refused").style(s.refused).prop("role", "alert").children(p.refused),
			m !== null && h.view.key("squash").style(s.card).children(
				h.view.style(s.row).children(
					h.view.style(s.text).children(
						h.text.style(s.heading).prop("role", "heading").children("Squash commit message"),
						h.text.style(s.hint).children(BY[m.state]),
					),
					p.canEditMessage && m.state !== "writing" && Button(h, { label: m.state === "failed" ? "Write one" : "Edit", size: "sm", emphasis: "ghost", busy: p.saving, onPress: Message.PressedEdit(), testID: "squash-message-edit" }),
				),
				m.state === "writing" ? h.text.style(s.hint).children("Written from the change in a moment.")
					: m.state === "failed" ? h.text.style(s.refused).children(`The agent couldn’t write one${m.reason === undefined ? "" : `: ${m.reason}`}. Merging uses the host’s own message unless you write one.`)
					: h.text.style(s.message).prop("selectable", true).children(m.text),
			),
			Sheet(h, {
				key: "branches", open: model.branchesOpen, title: "Merge into", size: "lg",
				onOpenChange: (open) => (open ? undefined : Message.ToggledBranches({ open: false })),
				children: [
					SearchList(h, {
						key: `target:${p.repo}`,
						props: {
							label: "Find a branch", placeholder: "Search branches", filter: "none", selected: p.base,
							empty: searching ? "Searching…" : model.query === "" ? "No branches" : `No branch matches “${model.query}”`,
							items: found.branches.filter((b) => b.name !== p.branch).map((b) => ({
								value: b.name, label: b.name,
								detail: b.name === p.base ? "Where it merges now" : b.default ? "Default branch" : "Merge into this branch",
								disabled: b.name === p.base,
							})),
						},
						onEmit: only({
							Searched: ({ query }) => Message.SearchedBranches({ query }),
							Picked: ({ value }) => Message.PickedBranch({ name: value }),
						}),
					}),
					found.truncated && h.text.key("more").style(s.hint).children("Showing the first matches. Type more to narrow them."),
				],
			}),
			Sheet(h, {
				key: "editor", open: model.draft !== null, title: "Squash commit message", size: "lg",
				onOpenChange: (open) => (open ? undefined : Message.ClosedEditor()),
				children: [
					TextField(h, {
						key: "message", label: "Message", hideLabel: true, value: model.draft ?? "", multiline: true, autoFocus: true,
						placeholder: "A summary line, a blank line, then the why", hint: "The agent won’t rewrite a message you wrote.",
						onChange: (text) => Message.EditedMessage({ text }), testID: "squash-message-field",
					}),
				],
				footer: [Button(h, { label: "Save", tone: "accent", onPress: Message.PressedSave(), testID: "squash-message-save" })],
			}),
		)
	},
})
