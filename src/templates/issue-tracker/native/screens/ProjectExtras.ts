import * as Native from "@effect/ui-native/Native"
import { Open } from "@effect/ui-native/kit/Linking"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Menu } from "../../../../native/Menu.ts"
import { RecordLinks } from "../../../../native/RecordLinks.ts"
import { RecordLink } from "../../../../RecordLinks.core.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { Health, healthLabel, ResourceChange } from "../../domain/Workspace.ts"
import { ChangeResources, PostProjectUpdate } from "../../writes.ts"

// A project's screen on a phone, past its summary: a composer for the next update, and the
// resources (the spec, designs and docs) it works from. Each sends its own writes.

const styles = themed((t) => ({
	stack: { gap: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	end: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingTop: t.space.sm },
} as const))

const ComposerMessage = UiSchema.TaggedEnum({
	PressedWrite: {},
	PressedCancel: {},
	PickedHealth: { health: Health },
	ChangedBody: { body: Schema.String },
	PressedPost: {},
	Answered: { reason: Schema.NullOr(Schema.String) },
})

const healthOptions = (["onTrack", "atRisk", "offTrack"] as const).map((value) => ({ value, label: healthLabel[value] }))

/** "Write an update", then the health, the words and Post. What was written stays when it's put away. */
export const UpdateComposer = Native.component({
	name: "TrackerUpdateComposer",
	props: Schema.Struct({ project: Schema.String, first: Schema.Boolean }),
	model: Schema.Struct({ open: Schema.Boolean, health: Health, body: Schema.String, posting: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: ComposerMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
}).make({
	init: () => ({ open: false, health: "onTrack" as const, body: "", posting: false, error: null }),
	update: {
		PressedWrite: ($) => $.evolve({ open: true }),
		PressedCancel: ($) => $.evolve({ open: false, error: null }),
		PickedHealth: ($, { health }) => $.evolve({ health }),
		ChangedBody: ($, { body }) => $.evolve({ body, error: null }),
		PressedPost: ($) => {
			if ($.model.posting) return $.model
			if ($.model.body.trim() === "") return $.evolve({ error: "Say how the project is going before you post." })
			return $.evolve({ posting: true, error: null }).run(PostProjectUpdate.make({ project: $.props.project, health: $.model.health, body: $.model.body.trim() }).pipe(
				Command.match({ onSuccess: () => ComposerMessage.Answered({ reason: null }), onFailure: ({ reason }) => ComposerMessage.Answered({ reason }) }),
				Command.afterRefetch("3 seconds"),
			))
		},
		// the words stay in the box when it's refused
		Answered: ($, { reason }) => reason === null
			? $.evolve({ posting: false, open: false, body: "" }).send(ToastProvider, showToast({ id: `update:${$.props.project}`, title: "Update posted", variant: "success", timeout: 2500 }))
			: $.evolve({ posting: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!model.open) return h.view.style(s.end).children(Button(h, { label: h.props.first ? "Write the first update" : "Write an update", emphasis: "outline", size: "sm", onPress: ComposerMessage.PressedWrite(), testID: "write-update" }))
		return h.view.style(s.stack).prop("role", "group").prop("accessibilityLabel", "New update").children(
			h.view.style(s.row).children(Menu(h, {
				key: "health",
				props: { label: `Health: ${healthLabel[model.health]}`, size: "sm", entries: [{ _tag: "Radio" as const, group: "health", value: model.health, options: healthOptions }] },
				onEmit: only({ RequestedPickRadio: ({ value }) => ComposerMessage.PickedHealth({ health: value as Health }) }),
			})),
			TextField(h, {
				label: "How is it going?", hideLabel: true, value: model.body, multiline: true, autoFocus: true, testID: "update-body",
				placeholder: "How is it going? What changed, what's next, what's in the way?",
				onChange: (body) => ComposerMessage.ChangedBody({ body }),
				...(model.error === null ? {} : { error: model.error }),
				hint: "Everyone on the project sees it in their inbox.",
			}),
			h.view.style(s.end).children(
				Button(h, { label: "Cancel", emphasis: "ghost", size: "sm", onPress: ComposerMessage.PressedCancel() }),
				Button(h, { label: model.posting ? "Posting…" : "Post update", size: "sm", onPress: ComposerMessage.PressedPost(), disabled: model.posting, testID: "post-update" }),
			),
		)
	},
})

const ResourcesMessage = UiSchema.TaggedEnum({
	Requested: { request: Schema.String, change: ResourceChange },
	Answered: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	PressedLink: { url: Schema.String },
})

/** The links a project works from, added and taken off in place. */
export const ProjectResources = Native.component({
	name: "TrackerProjectResources",
	props: Schema.Struct({ project: Schema.String, links: Schema.Array(RecordLink) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: ResourcesMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ outcome: null }),
	update: {
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(ChangeResources.make({ project: $.props.project, change }).pipe(
			Command.match({ onSuccess: () => ResourcesMessage.Answered({ request, reason: null }), onFailure: ({ reason }) => ResourcesMessage.Answered({ request, reason }) }),
			Command.afterRefetch("3 seconds"),
		)),
		Answered: ($, { request, reason }) => $.evolve({ outcome: reason === null ? accepted(request) : refused(request, reason) }),
		PressedLink: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.stack).children(
			h.text.style(s.heading).prop("role", "heading").children("Resources"),
			RecordLinks(h, {
				key: `resources:${h.props.project}`,
				props: { id: h.props.project, links: h.props.links, can: ["attach", "detach"], outcome: model.outcome },
				onEmit: only({
					RequestedAttach: ({ request, url, title }) => ResourcesMessage.Requested({ request, change: { _tag: "Attach", url, title } }),
					RequestedDetach: ({ request, link }) => ResourcesMessage.Requested({ request, change: { _tag: "Detach", link } }),
					RequestedOpen: ({ url }) => ResourcesMessage.PressedLink({ url }),
				}),
			}),
		)
	},
})
