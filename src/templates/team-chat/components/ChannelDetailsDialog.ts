import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { Button } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { MultiSelect } from "../../../MultiSelect.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import type { Conversation, Person } from "../domain/Chat.ts"

// A channel's details: what it's for, who's in it, adding people, and leaving. The caller keeps the
// picks and answers Add and Leave; #general keeps everyone, so it offers neither.

const styles = stylex.create({
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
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
	readonly onAddingChange: (people: ReadonlyArray<string>) => M
	readonly onAdd: M
	readonly onLeave: M
	readonly onClose: M
}) => {
	const c = options.conversation
	const everyone = c.id === "general"
	const inIt = c.members.includes(options.me)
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
				h.h3.attrs({ id: "channel-about", ...sx(styles.heading) }).children("About"),
				h.p.attrs({ dir: "auto", ...sx(styles.topic) }).children(c.topic ?? "No topic yet."),
				c.purpose !== undefined && c.purpose !== "" && h.p.attrs({ dir: "auto", ...sx(styles.topic) }).children(`Purpose: ${c.purpose}`),
			),
			h.section.attrs({ "aria-labelledby": "channel-members", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "channel-members", ...sx(styles.heading) }).children(`${c.memberCount} ${c.memberCount === 1 ? "member" : "members"}`),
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
			options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
		])],
		footer: [
			...(everyone || !inIt ? [] : [Button(h, { emphasis: "outline", tone: "danger" }).disabled(options.busy).on("click", options.onLeave).children(`Leave ${c.kind === "private" ? c.name : `#${c.name}`}`)]),
			Button(h, { emphasis: "outline" }).on("click", options.onClose).children("Close"),
		],
	})
}
