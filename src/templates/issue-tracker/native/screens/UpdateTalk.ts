import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Comments } from "../../../../native/Comments.ts"
import { Reactions } from "../../../../native/Reactions.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { only } from "../../../../Emit.ts"
import { meActor, members } from "../../domain/Issue.ts"
import { Reacting, updateWithReacting } from "../../domain/Reacting.ts"
import { ProjectUpdate, type UpdateChange, updateChanges } from "../../domain/Workspace.ts"
import { ChangeUpdate } from "../../writes.ts"

// Under a project update on a phone: what changed since the one before, the reactions, and the
// replies. It sends its own writes; a reaction shows at once and settles when the workspace returns.

const Message = UiSchema.TaggedEnum({
	ToggledPicker: { open: Schema.Boolean },
	RequestedReaction: { comment: Schema.NullOr(Schema.String), emoji: Schema.String, on: Schema.Boolean },
	RequestedReply: { request: Schema.String, body: Schema.String },
	RequestedEdit: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDelete: { request: Schema.String, comment: Schema.String },
	Answered: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
})

const styles = themed((t) => ({
	talk: { gap: t.space.sm },
	changes: { ...t.type.meta, color: t.color.muted },
} as const))

const mentionable = members.filter((m) => m.id !== meActor.id)

export const UpdateTalk = Native.component({
	name: "TrackerUpdateTalk",
	props: Schema.Struct({ project: Schema.String, update: ProjectUpdate, previous: Schema.NullOr(ProjectUpdate), now: Schema.String }),
	model: Schema.Struct({ picking: Schema.Boolean, reacting: Schema.Array(Reacting), outcomes: Schema.Array(Outcome) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ picking: false, reacting: [], outcomes: [] }),
	update: {
		ToggledPicker: ($, { open }) => $.evolve({ picking: open }),
		RequestedReaction: ($, { comment, emoji, on }) => {
			const request = `react:${$.props.update.id}:${comment ?? ""}:${emoji}:${$.model.reacting.length}:${on}`
			return $.evolve({ picking: false, reacting: (all) => [...all, { request, comment: comment ?? $.props.update.id, emoji, on }] })
				.run(talk(request, $.props.project, $.props.update.id, { _tag: "React", comment, emoji, on }))
		},
		RequestedReply: ($, { request, body }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.project, $.props.update.id, { _tag: "Post", body })),
		RequestedEdit: ($, { request, comment, body }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.project, $.props.update.id, { _tag: "Edit", comment, body })),
		RequestedDelete: ($, { request, comment }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.project, $.props.update.id, { _tag: "Delete", comment })),
		Answered: ($, { request, reason }) => $.evolve({
			reacting: (all) => all.filter((r) => r.request !== request),
			outcomes: (o) => [...o.filter((x) => x.request !== request), reason === null ? accepted(request) : refused(request, reason)],
		}),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const update = updateWithReacting(h.props.update, model.reacting, meActor.name)
		const changes = updateChanges(h.props.previous?.snapshot, update.snapshot)
		const comments = update.comments ?? []
		return h.view.style(s.talk).children(
			changes.length > 0 && h.text.style(s.changes).prop("accessibilityLabel", `Since the last update: ${changes.join(", ")}`).children(changes.join(" · ")),
			Reactions(h, {
				reactions: update.reactions ?? [],
				onToggle: (emoji, on) => Message.RequestedReaction({ comment: null, emoji, on }),
				picker: { id: `react-${update.id}`, open: model.picking, onOpenChange: (open) => Message.ToggledPicker({ open }) },
			}),
			Comments(h, {
				key: `replies:${update.id}`,
				props: {
					label: "Replies to this update", agentId: `replies:${update.id}`, threads: comments.length === 0 ? [] : [{ id: update.id, comments }],
					me: meActor, mentionables: mentionable, can: ["comment", "react"], newThread: comments.length === 0, empty: "", outcomes: model.outcomes, now: h.props.now, rich: false,
				},
				onEmit: only({
					RequestedPost: ({ request, body }) => Message.RequestedReply({ request, body }),
					RequestedReaction: ({ comment, emoji, on }) => Message.RequestedReaction({ comment, emoji, on }),
					RequestedEdit: ({ request, comment, body }) => Message.RequestedEdit({ request, comment, body }),
					RequestedDelete: ({ request, comment }) => Message.RequestedDelete({ request, comment }),
				}),
			}),
		)
	},
})

const talk = (request: string, project: string, update: string, change: UpdateChange) =>
	ChangeUpdate.make({ project, update, change }).pipe(
		Command.match({ onSuccess: () => Message.Answered({ request, reason: null }), onFailure: ({ reason }) => Message.Answered({ request, reason }) }),
		Command.afterRefetch("3 seconds"),
	)
