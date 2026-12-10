import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../../src/Avatar.ts"
import { CountOverlay, countWords } from "../../../../src/CountBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	row: { display: "flex", alignItems: "center", gap: space.xl },
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		inlineSize: density.control,
		blockSize: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	said: { margin: 0, fontSize: font.sm, color: color.muted },
	wrap: { display: "grid", gap: space.md },
})

const Bell = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 18 18", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M4.5 12.5V8a4.5 4.5 0 019 0v4.5l1.2 1.5H3.3l1.2-1.5zM7.3 15.5a1.8 1.8 0 003.4 0", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round" }),
	)

const Message = UiSchema.TaggedEnum({ Read: {} })

// a bell with a count and an avatar with a dot; the button's own label carries the count
export const TopBar = Html.component({
	name: "TopBarCounts",
	model: Schema.Struct({ unread: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ unread: 142 }),
	update: { Read: ($) => $.evolve({ unread: 0 }) },
	view: (h, model) => {
		const count = { count: model.unread, noun: "unread notification" }
		return h.div.attrs(sx(styles.wrap)).children(
			h.div.attrs(sx(styles.row)).children(
				CountOverlay(h, { ...count, tone: "danger" }, h.button.attrs({ type: "button", "aria-label": model.unread === 0 ? "Notifications" : `Notifications, ${countWords(count)}`, ...sx(styles.icon) }).on("click", Message.Read()).children(Bell(h))),
				CountOverlay(h, { dot: true, label: "New activity" }, Avatar(h, { id: "ada", name: "Ada Okafor", size: "md" })),
			),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.unread === 0 ? "All caught up." : "Press the bell to read them."),
		)
	},
})

export const example = {
	title: "Over an icon",
	description: "`CountOverlay` pins it to the corner. A button's `aria-label` hides what's inside it, so put `countWords` in the label too.",
	order: 1,
	uses: "avatar",
}
