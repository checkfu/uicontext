import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Share } from "../../../../native/Share.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { changeSharing, fileGeneral, fileLink, fileRoles, FileSharing, shareCandidates, ShareChange } from "../../domain/Design.ts"
import { GetFile } from "../../queries/GetFile.ts"
import { SaveSharing } from "../commands.ts"

// Who the file is shared with, on a phone: Share in the top bar opens the same dialog as the
// browser's. Add someone from the team or by email, change a role, remove someone, or let anyone
// with the link view it.

const ShareMessage = UiSchema.TaggedEnum({
	ChangedOpen: { open: Schema.Boolean },
	Requested: { change: ShareChange },
	Saved: {},
})

export const ShareSheet = Native.component({
	name: "DesignShare",
	props: Schema.Struct({ file: Schema.String }),
	/** the sharing as changed here, until the file comes back with it */
	model: Schema.Struct({ open: Schema.Boolean, edited: Schema.NullOr(FileSharing) }),
	message: ShareMessage,
	reads: { theme: themeSource },
	queries: { file: { query: GetFile, args: ({ props }) => ({ id: props.file }) } },
}).make({
	init: () => ({ open: false, edited: null }),
	update: {
		ChangedOpen: ($, { open }) => $.evolve({ open }),
		Requested: ($, { change }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			if (file === undefined) return $.model
			const current = $.model.edited ?? file.sharing
			const sharing = changeSharing(current, file.team, change)
			return sharing === current
				? $.model
				: $.evolve({ edited: sharing }).run(SaveSharing.make({ file: $.props.file, sharing }).pipe(Command.match({ onSuccess: () => ShareMessage.Saved(), onFailure: () => ShareMessage.Saved() })))
		},
		Saved: ($) => $.evolve({ edited: null }),
	},
	view: (h, model) => {
		const file = AsyncResult.getOrElse(h.queries.file, () => undefined)
		if (file === undefined) return h.view
		const sharing = model.edited ?? file.sharing
		const ask = (change: ShareChange) => ShareMessage.Requested({ change })
		return h.view.children(
			Button(h, { label: "Share", emphasis: "ghost", size: "sm", onPress: ShareMessage.ChangedOpen({ open: true }), testID: "file-share" }),
			Share(h, {
				key: `share:${file.id}`,
				props: {
					objectName: file.name,
					roles: fileRoles,
					maxRole: "owner",
					defaultRole: "edit",
					entries: sharing.entries,
					candidates: shareCandidates(sharing, file.team),
					inviteEmails: true,
					keepOne: { role: "owner", message: "A file needs an owner." },
					can: ["manage"],
					layout: "dialog",
					open: model.open,
					link: fileLink(file.id),
					general: fileGeneral(sharing.general),
				},
				onEmit: {
					RequestedAdd: ({ id, role }) => ask({ _tag: "RequestedAdd", id, role }),
					RequestedRole: ({ id, role }) => ask({ _tag: "RequestedRole", id, role }),
					RequestedRemove: ({ id }) => ask({ _tag: "RequestedRemove", id }),
					RequestedGeneral: ({ value }) => ask({ _tag: "RequestedGeneral", value }),
					RequestedInvite: ({ emails, role }) => ask({ _tag: "RequestedInvite", emails, role }),
					RequestedInviteLink: () => undefined,
					RequestedClose: () => ShareMessage.ChangedOpen({ open: false }),
				},
			}),
		)
	},
})
