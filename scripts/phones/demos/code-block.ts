import { CodeBlock } from "../../../src/native/CodeBlock.ts"
import { padded } from "../demo.ts"

// a setup step: the install command for each platform, then a config file
export default padded((h) =>
	h.view.style({ gap: 12 }).children(
		CodeBlock(h, {
			key: "install",
			props: {
				language: "sh",
				tabs: [
					{ label: "macOS", code: "brew install fernhill/tap/relay" },
					{ label: "Linux", code: "curl -fsSL https://get.fernhill.example | sh" },
					{ label: "Windows", code: "winget install Fernhill.Relay" },
				],
			},
		}),
		CodeBlock(h, { key: "config", props: { language: "json", filename: "relay.json", code: `{\n  "region": "eu-west",\n  "retries": 3\n}` } }),
	))
