import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { ComputerView, type ComputerViewProps } from "../../../src/Computer.ts"
import { PaneSwitcher } from "../../../src/Shell.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Computer: the agent's browser, live, in each state. The section plays the app: taking control,
// handing it back, recording and resetting change its Model, which flows back through props.

const Scene = Schema.Literals(["live", "offered", "person", "booting", "asleep", "offline", "reconnecting"])
type Scene = typeof Scene.Type

const Message = UiSchema.TaggedEnum({
	PickedScene: { scene: Scene },
	Took: {},
	Returned: {},
	Recorded: { on: Schema.Boolean },
	Acted: { action: Schema.String },
	RequestedReconnect: {},
	CompletedReconnect: {},
})

// Stands in for the app reaching the machine again: a second and a half, then the stream is back.
const Reconnect = Command.make("ReconnectComputer", {}, () =>
	Effect.sleep("1500 millis").pipe(Effect.as(Message.CompletedReconnect())),
)

// A drawn web page standing in for the stream: a sign-in form on a bank's site.
const page = (signIn: boolean) =>
	`data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800">
<rect width="1280" height="800" fill="#f6f7f9"/>
<rect width="1280" height="64" fill="#ffffff"/><rect x="40" y="22" width="120" height="20" rx="4" fill="#2f5bd3"/>
<rect x="920" y="24" width="80" height="16" rx="3" fill="#d5d8de"/><rect x="1020" y="24" width="80" height="16" rx="3" fill="#d5d8de"/><rect x="1120" y="18" width="120" height="28" rx="6" fill="#2f5bd3"/>
${
	signIn
		? `<rect x="440" y="160" width="400" height="420" rx="12" fill="#ffffff" stroke="#e3e5ea"/>
<rect x="490" y="210" width="200" height="22" rx="4" fill="#1b1c20"/>
<rect x="490" y="270" width="300" height="12" rx="3" fill="#9aa0aa"/><rect x="490" y="292" width="300" height="44" rx="6" fill="#ffffff" stroke="#c9cdd4"/>
<rect x="490" y="360" width="300" height="12" rx="3" fill="#9aa0aa"/><rect x="490" y="382" width="300" height="44" rx="6" fill="#ffffff" stroke="#c9cdd4"/>
<rect x="490" y="460" width="300" height="48" rx="6" fill="#2f5bd3"/>`
		: `<rect x="40" y="110" width="760" height="36" rx="6" fill="#1b1c20"/>
<rect x="40" y="176" width="720" height="14" rx="3" fill="#9aa0aa"/><rect x="40" y="200" width="680" height="14" rx="3" fill="#9aa0aa"/><rect x="40" y="224" width="700" height="14" rx="3" fill="#9aa0aa"/>
<rect x="40" y="280" width="360" height="220" rx="10" fill="#dfe6f7"/><rect x="430" y="280" width="360" height="220" rx="10" fill="#e4efe6"/>
<rect x="860" y="110" width="380" height="390" rx="10" fill="#ffffff" stroke="#e3e5ea"/><rect x="890" y="140" width="200" height="16" rx="3" fill="#1b1c20"/>
<rect x="890" y="176" width="320" height="12" rx="3" fill="#c9cdd4"/><rect x="890" y="198" width="300" height="12" rx="3" fill="#c9cdd4"/><rect x="890" y="220" width="310" height="12" rx="3" fill="#c9cdd4"/>
<circle cx="700" cy="330" r="10" fill="#e5484d" opacity="0.85"/>`
}
</svg>`)}`

export const ComputerSection = Html.component({
	name: "ComputerSection",
	model: Schema.Struct({ scene: Scene, recording: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ scene: "live", recording: false }),
	update: {
		PickedScene: ($, { scene }) => $.evolve({ scene }),
		Took: ($) => $.evolve({ scene: "person" }),
		Returned: ($) => $.evolve({ scene: "live" }),
		Recorded: ($, { on }) => $.evolve({ recording: on }),
		Acted: ($, { action }) => $.evolve({ scene: action === "reset" ? "booting" : $.model.scene }),
		RequestedReconnect: ($) => $.evolve({ scene: "reconnecting" }).run(Reconnect.make({})),
		CompletedReconnect: ($) => ($.model.scene === "reconnecting" ? $.evolve({ scene: "live" }) : $.model),
	},
	view: (h, model) => {
		const scene = model.scene
		const props: ComputerViewProps = {
			id: "research",
			agentId: "gallery-computer",
			label: "Research bot's browser",
			state:
				scene === "booting" || scene === "asleep" || scene === "offline" || scene === "reconnecting" ? scene : "live",
			reason:
				scene === "asleep"
					? "Idle for 10 minutes. It wakes when you send a message."
					: scene === "offline"
						? "The connection to the machine dropped. The agent keeps working; only the view is lost."
						: undefined,
			activity:
				scene === "booting"
					? undefined
					: scene === "asleep"
						? "Last: checked the statement"
						: "Research bot is working for Ada",
			source: scene === "booting" ? null : { _tag: "Image", src: page(scene === "offered" || scene === "person") },
			url:
				scene === "offered" || scene === "person"
					? "https://bank.example.com/sign-in"
					: "https://bank.example.com/accounts/statements/2026-11",
			control: scene === "offered" ? "offered" : scene === "person" ? "person" : "agent",
			controlNote: scene === "offered" ? "Sign in to your bank. I'll wait and carry on when you're done." : undefined,
			recording: {
				state: model.recording ? "recording" : "off",
				endsAt: "2026-11-29T15:20:00Z",
			},
			actions: [
				{ id: "restart", label: "Restart browser" },
				{
					id: "reset",
					label: "Reset",
					confirm: {
						title: "Reset this computer?",
						description: "Its files, logins and open tabs are erased. Skills and memory stay.",
					},
				},
			],
			can: ["take", "return", "record", "reconnect"],
			timeZone: "Europe/London",
		}
		return Section(h, {
			title: "Live computer",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					PaneSwitcher(h, {
						label: "Scene",
						panes: [
							{ id: "live", label: "Working" },
							{ id: "offered", label: "Asks you" },
							{ id: "person", label: "You drive" },
							{ id: "booting", label: "Starting" },
							{ id: "asleep", label: "Asleep" },
							{ id: "offline", label: "Connection lost" },
						],
						current: scene,
						onCurrentChange: (id) => Message.PickedScene({ scene: id as Scene }),
					}),
				),
				h.div.attrs(sx(gallery.column)).children(
					ComputerView(h, {
						props,
						onEmit: {
							RequestedTakeControl: () => Message.Took(),
							RequestedReturnControl: () => Message.Returned(),
							RequestedStartRecording: () => Message.Recorded({ on: true }),
							RequestedStopRecording: () => Message.Recorded({ on: false }),
							RequestedAction: ({ action }) => Message.Acted({ action }),
							RequestedReconnect: () => Message.RequestedReconnect(),
							UsedScreen: () => undefined,
						},
					}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
