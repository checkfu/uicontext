import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { itemUrl } from "../../scripts/catalog.ts"
import { CopyIcon } from "./Copy.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, family, leading, stroke } from "../../src/tokens.stylex.ts"

// The install command for a registry item: one line with npx, and a small menu for another
// package manager. The source link beside it is the route for copying files by hand.

const HOVER = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	line: {
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: "22rem",
		minWidth: 0,
		display: "flex",
		alignItems: "center",
		gap: "0.25rem",
		paddingBlock: "0.25rem",
		paddingInlineStart: "0.875rem",
		paddingInlineEnd: "0.25rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.625rem",
		backgroundColor: color.raised,
	},
	// a long URL wraps anywhere rather than hiding the item's name
	command: { flexGrow: 1, minWidth: 0, overflowWrap: "anywhere", color: color.fg, fontFamily: family.mono, fontSize: "0.8125rem", lineHeight: leading.body },
	manager: {
		flexShrink: 0,
		height: { default: "1.75rem", "@media (pointer: coarse)": "2.75rem" },
		paddingInline: "0.375rem",
		borderWidth: 0,
		borderRadius: "0.375rem",
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: { default: "0.75rem", "@media (pointer: coarse)": "1rem" },
		fontWeight: 500,
		lineHeight: leading.solid,
		cursor: "pointer",
		outline: { default: null, ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
})

const Manager = /* @__PURE__ */ Schema.Literals(["npm", "pnpm", "yarn", "bun"])
type Manager = typeof Manager.Type
const Message = UiSchema.TaggedEnum({ PickedManager: { manager: Manager } })

const runners: Readonly<Record<Manager, string>> = {
	npm: "npx shadcn@latest add",
	pnpm: "pnpm dlx shadcn@latest add",
	yarn: "yarn dlx shadcn@latest add",
	bun: "bunx --bun shadcn@latest add",
}

export const installCommandFor = (manager: Manager, item: string) => `${runners[manager]} ${itemUrl(item)}`

export const InstallBlock = Html.component({
	name: "InstallBlock",
	props: Schema.Struct({ item: Schema.String }),
	model: Schema.Struct({ manager: Manager }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ manager: "npm" }),
	update: { PickedManager: ($, { manager }) => $.evolve({ manager }) },
	view: (h, { manager }) => {
		const command = installCommandFor(manager, h.props.item)
		return h.div.attrs(sx(styles.line)).children(
			h.code.attrs({ translate: "no", ...sx(styles.command) }).children(command),
			h.select
				.attrs({ "aria-label": "Package manager", "data-copy-skip": "", ...sx(styles.manager) })
				.value(manager)
				.on("change", ({ value }) => (Manager.literals as ReadonlyArray<string>).includes(value) ? Message.PickedManager({ manager: value as Manager }) : undefined)
				.children(Manager.literals.map((option) => h.option.key(option).attrs({ value: option }).children(option))),
			CopyIcon(h, { key: command, props: { value: command, label: "Copy the install command" } }),
		)
	},
})
