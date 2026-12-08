import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { Button } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { sx } from "../../../Sx.ts"
import { color, density, font, space, weight } from "../../../tokens.stylex.ts"
import type { CallState, Person } from "../domain/Chat.ts"
import { callInviteState } from "../domain/Presence.ts"

// The dialog that asks people into the huddle: everyone but the reader, with who's already in it
// and who's ringing. Each Invite is its own request; the caller sends it.

const styles = stylex.create({
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", alignItems: "center", gap: space.md, minBlockSize: `calc(${density.row} + 8px)` },
	who: { display: "grid", flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	note: { fontSize: font.xs, color: color.muted },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

export const InviteDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly people: ReadonlyArray<Person>
	readonly me: string
	readonly call: CallState | null
	readonly error: string | null
	readonly onInvite: (person: string) => M
	readonly onClose: M
}) =>
	Dialog(h, {
		key: "invite",
		open: options.open,
		title: "Invite to the huddle",
		size: "sm",
		onOpenChange: () => options.onClose,
		children: [
			DialogBody(h, [
				h.ul.attrs({ "aria-label": "People", ...sx(styles.list) }).children(...options.people.filter((p) => p.id !== options.me && p.kind === "person").map((p) => {
					const state = callInviteState(p.id, options.call)
					return h.li.key(p.id).attrs(sx(styles.row)).children(
						Avatar(h, { id: p.id, name: p.name, presence: p.presence, decorative: true }),
						h.span.attrs(sx(styles.who)).children(
							h.span.attrs(sx(styles.name)).children(p.name),
							state !== "free" && h.span.attrs(sx(styles.note)).children(state === "in" ? "In the huddle" : "Ringing"),
						),
						state === "free" && Button(h, { size: "sm", emphasis: "outline" }).attrs({ type: "button", "aria-label": `Invite ${p.name}` }).on("click", options.onInvite(p.id)).children("Invite"),
					)
				})),
				h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
			]),
		],
		footer: [Button(h, { emphasis: "outline" }).on("click", options.onClose).children("Done")],
	})
