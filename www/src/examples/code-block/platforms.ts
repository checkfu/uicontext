import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CodeBlock } from "../../../../src/CodeBlock.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// a setup guide: pick your platform once and every step follows it

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 40rem)" },
	step: { margin: 0, color: color.muted, fontSize: font.sm },
})

const platforms = ["macOS", "Linux", "Windows"] as const

const install = {
	macOS: "brew install fernhill/tap/relay",
	Linux: "curl -fsSL https://get.fernhill.example/install.sh | sh",
	Windows: "winget install Fernhill.Relay",
}
const start = {
	macOS: "relay start --config ~/.relay/relay.json",
	Linux: "sudo systemctl enable --now relay",
	Windows: "relay.exe start --config %APPDATA%\\Relay\\relay.json",
}

const Message = UiSchema.TaggedEnum({ PickedPlatform: { label: Schema.String } })

export const PlatformSteps = Html.component({
	name: "PlatformSteps",
	model: Schema.Struct({ platform: Schema.String }),
	message: Message,
}).make({
	init: () => ({ platform: "macOS" }),
	update: { PickedPlatform: ($, { label }) => $.evolve({ platform: label }) },
	view: (h, model) => {
		const block = (key: string, codes: Readonly<Record<(typeof platforms)[number], string>>) =>
			CodeBlock(h, {
				key,
				props: { language: "sh", tab: model.platform, tabs: platforms.map((label) => ({ label, code: codes[label] })) },
				onEmit: { PickedTab: ({ label }) => Message.PickedPlatform({ label }) },
			})
		return h.div.attrs(sx(styles.wrap)).children(
			h.p.attrs(sx(styles.step)).children("1. Install the relay"),
			block("install", install),
			h.p.attrs(sx(styles.step)).children("2. Start it"),
			block("start", start),
		)
	},
})

export const example = {
	title: "A tab per platform",
	description: "Copy takes the tab that's showing. Pass `tab` and listen for `PickedTab` so one pick switches every block on the page; leave `tab` out and each block keeps its own.",
	order: 2,
}
