import { OpenTui, OpenTuiSubscription } from "@effect/ui-opentui"
import { ComposerLogic, ComposerMessage, isSending, refusalIn, showsStop, type Typeahead, typeahead } from "../Composer.core.ts"
import { hints, tone } from "./tone.ts"

// The composer in a terminal: the same draft, suggestions and sending as the browser's, on one line.
// Enter sends; "@", "#", ":" and "/" offer people, channels, emoji and commands above the field,
// picked with ↑↓ and Enter or Tab, or dismissed with Esc. Esc in an empty field stops a running
// agent, and ↑ in an empty field asks to edit the last message. Files attach in the browser only,
// and a `draftKey` keeps no draft here: a terminal brings no `KeptDrafts` store.
//
// `autoFocus` says whether the field has the keyboard. The app moves it, so a list beside the
// composer can keep its own single-key shortcuts while the field isn't focused.

const HEADINGS: Record<Typeahead["kind"], string> = { command: "Commands", mention: "Mention", path: "Files", channel: "Channels", emoji: "Emoji" }

const key = (name: string, message: ComposerMessage) => ({ key: name, message, whileTyping: true })

/** One suggestion: what it shows, and what picking it with the pointer says. */
const suggestions = (ahead: Typeahead): ReadonlyArray<{ readonly id: string; readonly text: string; readonly detail: string; readonly pick: ComposerMessage }> => {
	switch (ahead.kind) {
		case "command":
			return ahead.items.map((c) => ({ id: `/${c.name}`, text: `/${c.name}`, detail: c.description ?? "", pick: ComposerMessage.PickedCommand({ name: c.name }) }))
		case "mention":
			return ahead.items.map((a) => ({ id: a.id, text: a.name, detail: a.kind === "person" ? "" : "Agent", pick: ComposerMessage.PickedMention({ actor: a.id }) }))
		case "path":
			return ahead.items.map((path) => ({ id: `path:${path}`, text: `@${path}`, detail: "", pick: ComposerMessage.PickedPath({ path }) }))
		case "channel":
			return ahead.items.map((c) => ({ id: `#${c.id}`, text: `# ${c.name}`, detail: "", pick: ComposerMessage.PickedChannel({ name: c.name }) }))
		case "emoji":
			return ahead.items.map((e) => ({ id: `:${e.name}`, text: `${e.emoji}  :${e.name}:`, detail: "", pick: ComposerMessage.PickedEmoji({ emoji: e.emoji }) }))
	}
}

export const Composer = OpenTui.component(ComposerLogic).make({
	subscriptions: ({ model, props }) => {
		if (props.autoFocus !== true || (props.disabledReason ?? null) !== null) return []
		const open = typeahead(model, props) !== null
		return [
			OpenTuiSubscription.shortcuts(
				open
					? [
							key("down", ComposerMessage.PressedMentionKey({ key: "ArrowDown" })),
							key("up", ComposerMessage.PressedMentionKey({ key: "ArrowUp" })),
							key("return", ComposerMessage.PressedMentionKey({ key: "Enter" })),
							key("tab", ComposerMessage.PressedMentionKey({ key: "Tab" })),
							key("escape", ComposerMessage.PressedMentionKey({ key: "Escape" })),
						]
					: [
							key("return", ComposerMessage.SubmittedDraft()),
							...(model.draft === "" && props.editLast === true ? [key("up", ComposerMessage.PressedEditLastKey())] : []),
							...(showsStop(model, props) ? [key("escape", ComposerMessage.PressedStopKey())] : []),
						],
			),
		]
	},
	view: (h, model) => {
		const props = h.props
		const blocked = (props.disabledReason ?? null) !== null
		const sending = isSending(model)
		const refusal = refusalIn(model)
		const ahead = typeahead(model, props)
		const items = ahead === null ? [] : suggestions(ahead)
		const active = Math.min(model.mention ?? 0, Math.max(0, items.length - 1))
		const mode = props.modes?.find((m) => m.id === model.mode)?.label
		const focused = props.autoFocus === true
		const placeholder =
			props.placeholder ?? ((props.mentionables ?? []).length > 0 ? "Write a message… @ to mention" : "Write a message…")
		const status = blocked
			? h.text.style({ fg: tone.warning }).children(props.disabledReason ?? "")
			: refusal !== null
				? h.text.style({ fg: tone.danger }).children(refusal)
				: sending
					? h.text.style({ fg: tone.muted }).children(props.busy === true ? "Queuing…" : "Sending…")
					: h.text
							.style({ fg: tone.muted })
							.children(
								[
									mode,
									focused
										? hints(
												ahead !== null
													? [["↑↓", "choose"], ["↵", "pick"], ["esc", "dismiss"]]
													: showsStop(model, props)
														? [["esc", "stop"]]
														: [["↵", props.busy === true ? "queue" : "send"]],
											)
										: null,
								]
									.filter((part) => part !== undefined && part !== null)
									.join("   "),
							)
		return h.box.style({ flexDirection: "column" }).children(
			ahead !== null &&
				h.box.key("suggestions").style({ flexDirection: "column", paddingX: 1 }).children(
					h.text.style({ fg: tone.muted }).children(HEADINGS[ahead.kind]),
					...items.map((item, i) =>
						h.box
							.key(item.id)
							.style({ flexDirection: "row", gap: 2, paddingX: 1, ...(i === active ? { backgroundColor: tone.selected } : {}) })
							.on("mousedown", item.pick)
							.children(
								h.text.style({ fg: i === active ? tone.selectedFg : tone.fg, flexShrink: 0 }).children(item.text),
								item.detail !== "" &&
									h.text.style({ fg: i === active ? tone.selectedFg : tone.muted, flexShrink: 1, wrapMode: "none" }).children(item.detail),
							),
					),
				),
			h.box.key("field")
				.style({ border: true, borderStyle: "rounded", borderColor: focused ? tone.accent : tone.line, paddingX: 1 })
				.title(props.label)
				.children(
					h.input
						.style({ width: "100%" })
						.placeholder(placeholder)
						.value(model.draft)
						.focused(focused && !blocked)
						.on("input", ({ value }) => ComposerMessage.UpdatedDraft({ text: value, caret: value.length, end: value.length })),
				),
			h.box.key("status").style({ paddingX: 1 }).children(status),
		)
	},
})
