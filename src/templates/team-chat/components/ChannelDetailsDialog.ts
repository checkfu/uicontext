import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { Button } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Input, Textarea } from "../../../FormControls.ts"
import { MultiSelect } from "../../../MultiSelect.ts"
import { sx } from "../../../Sx.ts"
import { color, density, font, space, weight } from "../../../tokens.stylex.ts"
import { type ChannelEdit, channelNameOf, type Conversation, type Person } from "../domain/Chat.ts"
import { formatCount } from "../../../domain/Format.ts"

// A channel's details: what it's for, who's in it, adding people, and leaving. Someone in the channel
// also edits its name, topic and purpose, and archives or deletes it. The caller keeps the picks and
// the edit, and answers every request; #general keeps everyone and its name, so it offers none of
// Leave, Archive and Delete.

const styles = stylex.create({
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	headingRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minBlockSize: `calc(${density.row} - 8px)` },
	form: { display: "grid", gap: space.md },
	purpose: { minBlockSize: 64 },
	formActions: { display: "flex", gap: space.sm, justifyContent: "flex-end" },
	danger: { display: "flex", flexWrap: "wrap", gap: space.sm },
	topic: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.xs, maxBlockSize: 280, overflowY: "auto", overscrollBehavior: "contain" },
	row: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, paddingBlock: space.xxs },
	who: { display: "grid", minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	title: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	add: { display: "grid", gap: space.sm, justifyItems: "start" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

export const ChannelDetailsDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly conversation: Conversation
	readonly people: ReadonlyArray<Person>
	/** the reader, by id */
	readonly me: string
	/** who's in this channel's call, by id: headphones on their faces */
	readonly inCall?: ReadonlyArray<string>
	/** people picked to add, by id */
	readonly adding: ReadonlyArray<string>
	readonly busy: boolean
	readonly error: string | null
	/** the name, topic and purpose being edited, or null */
	readonly editing: ChannelEdit | null
	/** why the edited name won't do, once the reader tried */
	readonly editProblem: string | null
	readonly onAddingChange: (people: ReadonlyArray<string>) => M
	readonly onAdd: M
	readonly onLeave: M
	readonly onEdit: M
	readonly onEditChange: (edit: ChannelEdit) => M
	readonly onSave: M
	readonly onCancelEdit: M
	readonly onArchive: M
	readonly onDelete: M
	readonly onClose: M
}) => {
	const c = options.conversation
	const everyone = c.id === "general"
	const inIt = c.members.includes(options.me)
	const e = options.editing
	const clean = e === null ? "" : channelNameOf(e.name)
	const members = c.members.flatMap((id) => options.people.filter((p) => p.id === id))
		.sort((a, b) => (a.id === options.me ? -1 : b.id === options.me ? 1 : a.name.localeCompare(b.name)))
	const others = options.people.filter((p) => p.kind === "person" && !c.members.includes(p.id))
	// the people the workspace knows about; #general and big channels count more than it lists
	const unlisted = Math.max(0, c.memberCount - members.length)
	return Dialog(h, {
		key: `details:${c.id}`,
		open: options.open,
		title: c.kind === "private" ? `${c.name} · Private` : `#${c.name}`,
		size: "sm",
		onOpenChange: () => options.onClose,
		children: [DialogBody(h, [
			h.section.attrs({ "aria-labelledby": "channel-about", ...sx(styles.section) }).children(
				h.div.attrs(sx(styles.headingRow)).children(
					h.h3.attrs({ id: "channel-about", ...sx(styles.heading) }).children("About"),
					inIt && e === null && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Edit name, topic and purpose" }).on("click", options.onEdit).children("Edit"),
				),
				e === null && h.p.attrs({ dir: "auto", ...sx(styles.topic) }).children(c.topic ?? "No topic yet."),
				e === null && c.purpose !== undefined && c.purpose !== "" && h.p.attrs({ dir: "auto", ...sx(styles.topic) }).children(`Purpose: ${c.purpose}`),
				e !== null && h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", options.onSave, { preventDefault: true }).children(
						FormField(h, {
							id: "channel-edit-name",
							label: "Name",
							...(everyone ? { description: "#general keeps its name." } : clean !== "" && clean !== e.name.trim() ? { description: `It will be #${clean}` } : {}),
							...(options.editProblem === null ? {} : { error: options.editProblem }),
						}, (attrs) =>
							Input(h, { invalid: options.editProblem !== null }).attrs({ ...attrs, autofocus: "", autocomplete: "off", spellcheck: "false", maxlength: "100", ...(everyone ? { readonly: "" } : {}) })
								.value(e.name).on("input", ({ value }) => options.onEditChange({ ...e, name: value }))),
						FormField(h, { id: "channel-edit-topic", label: "Topic", optional: true }, (attrs) =>
							Input(h).attrs({ ...attrs, dir: "auto", maxlength: "250" }).value(e.topic).on("input", ({ value }) => options.onEditChange({ ...e, topic: value }))),
						FormField(h, { id: "channel-edit-purpose", label: "Purpose", optional: true }, (attrs) =>
							Textarea(h, { style: styles.purpose }).attrs({ ...attrs, rows: "2", dir: "auto", maxlength: "250" }).value(e.purpose).on("input", ({ value }) => options.onEditChange({ ...e, purpose: value }))),
						h.div.attrs(sx(styles.formActions)).children(
							Button(h, { size: "sm", emphasis: "outline" }).disabled(options.busy).on("click", options.onCancelEdit).children("Cancel"),
							Button(h, { size: "sm", tone: "primary", type: "submit" }).disabled(options.busy).children(options.busy ? "Saving…" : "Save"),
						),
					),
			),
			h.section.attrs({ "aria-labelledby": "channel-members", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "channel-members", ...sx(styles.heading) }).children(formatCount(c.memberCount, "member")),
				h.ul.attrs({ "aria-labelledby": "channel-members", ...sx(styles.list) }).children(
					...members.map((p) => h.li.key(p.id).attrs(sx(styles.row)).children(
						Avatar(h, { id: p.id, name: p.name, presence: p.presence, inCall: options.inCall?.includes(p.id) === true, decorative: true, agent: p.kind === "agent" }),
						h.span.attrs(sx(styles.who)).children(
							h.span.attrs(sx(styles.name)).children(p.id === options.me ? `${p.name} (you)` : p.name),
							p.title !== undefined && h.span.attrs(sx(styles.title)).children(p.title),
						),
					)),
					unlisted > 0 && h.li.key("more").attrs(sx(styles.title)).children(`and ${unlisted} more`),
				),
			),
			!everyone && inIt && others.length > 0 && h.div.attrs(sx(styles.add)).children(
				MultiSelect(h, {
					key: `add:${c.id}`,
					props: {
						label: "Add people",
						placeholder: "Search by name",
						options: others.map((p) => ({ value: p.id, label: p.name, glyph: { _tag: "Person" as const, id: p.id, name: p.name, agent: false, presence: p.presence }, ...(p.title === undefined ? {} : { description: p.title }) })),
						selected: options.adding,
					},
					onEmit: { RequestedChange: ({ selected }) => options.onAddingChange(selected) },
				}),
				Button(h, { size: "sm" }).disabled(options.adding.length === 0 || options.busy).on("click", options.onAdd)
					.children(options.busy ? "Adding…" : options.adding.length > 1 ? `Add ${options.adding.length} people` : "Add"),
			),
			!everyone && inIt && e === null && h.section.attrs({ "aria-labelledby": "channel-end", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "channel-end", ...sx(styles.heading) }).children("Archive or delete"),
				h.p.attrs(sx(styles.topic)).children("Archiving keeps the history and stops new messages. Deleting removes every message for everyone."),
				h.div.attrs(sx(styles.danger)).children(
					Button(h, { size: "sm", emphasis: "outline" }).disabled(options.busy).on("click", options.onArchive).children("Archive channel"),
					Button(h, { size: "sm", emphasis: "outline", tone: "danger" }).disabled(options.busy).on("click", options.onDelete).children("Delete channel"),
				),
			),
			options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
		])],
		footer: [
			...(everyone || !inIt ? [] : [Button(h, { emphasis: "outline", tone: "danger" }).disabled(options.busy).on("click", options.onLeave).children(`Leave ${c.kind === "private" ? c.name : `#${c.name}`}`)]),
			Button(h, { emphasis: "outline" }).on("click", options.onClose).children("Close"),
		],
	})
}
