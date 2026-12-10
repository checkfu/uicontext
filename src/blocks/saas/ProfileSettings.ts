import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input } from "../../FormControls.ts"
import { Avatar } from "../../Glyph.ts"
import { SettingsBody, SettingsSaveBar, type SettingsSaveState, SettingsSection, sectionLevel } from "../../Settings.ts"
import { sx, visuallyHidden } from "../../Sx.ts"
import { TimeZonePicker } from "../../TimeZonePicker.ts"
import { color, corner, font, space, weight, stroke } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { emailProblem, errorOf, isPending, outcomeOf, requiredProblem } from "./form.ts"
import { PathIcon, plusIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// Profile settings: a photo, the name and title teammates see, the time zone dates are shown in,
// and the sign-in email. Name, title and zone save together, with the save bar while there are
// changes. The photo and the email are their own requests: a photo uploads when it's chosen (checked
// for type and size first), and a new email only takes effect from the link sent to it.

export const Profile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	title: Schema.String,
	email: Schema.String,
	photo: Schema.optional(Schema.String),
	zone: Schema.String,
})
export type Profile = typeof Profile.Type

export const ProfileSettingsProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	profile: Profile,
	/** the app's instant, ISO, for the time zone list */
	now: Schema.String,
	/** the app's answer: request `save`, `photo`, `remove-photo` or `email` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the new address a change was sent to, while it waits for its link */
	pendingEmail: Schema.optional(Schema.NullOr(Schema.String)),
})
export type ProfileSettingsProps = typeof ProfileSettingsProps.Type

export const ProfileSettingsModel = /* @__PURE__ */ Schema.Struct({
	/** edits not yet saved; null means the saved value */
	name: Schema.NullOr(Schema.String),
	title: Schema.NullOr(Schema.String),
	zone: Schema.NullOr(Schema.String),
	tried: Schema.Boolean,
	photoProblem: Schema.NullOr(Schema.String),
	changingEmail: Schema.Boolean,
	newEmail: Schema.String,
	emailTried: Schema.Boolean,
})
export type ProfileSettingsModel = typeof ProfileSettingsModel.Type

export const ProfileSettingsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { name: Schema.String },
	UpdatedTitle: { title: Schema.String },
	PickedZone: { zone: Schema.String },
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	ClickedRemovePhoto: {},
	ClickedSave: {},
	ClickedDiscard: {},
	ClickedChangeEmail: {},
	ClickedCancelEmail: {},
	UpdatedNewEmail: { email: Schema.String },
	SubmittedEmail: {},
})

export const ProfileSettingsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSave: { name: Schema.String, title: Schema.String, zone: Schema.String },
	RequestedPhoto: { file: Schema.instanceOf(File) },
	RequestedRemovePhoto: {},
	/** send a confirmation link to the new address; the email changes when it's opened */
	RequestedEmailChange: { email: Schema.String },
})

/** The largest photo accepted, in bytes. */
export const MAX_PHOTO = 5 * 1024 * 1024

/** Why a chosen photo can't be used, or null. */
export const photoProblem = (file: { readonly type: string; readonly size: number }) =>
	!/^image\/(png|jpeg|webp|gif)$/u.test(file.type) ? "Choose a PNG, JPEG, WebP or GIF image."
		: file.size > MAX_PHOTO ? `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose one under 5 MB.`
			: null

const NameInput = /* @__PURE__ */ Html.ref("ProfileSettings.name", "input")
const NewEmailInput = /* @__PURE__ */ Html.ref("ProfileSettings.newEmail", "input")
const silent = () => Component.noop

const draftOf = (model: ProfileSettingsModel, profile: Profile) => ({
	name: model.name ?? profile.name,
	title: model.title ?? profile.title,
	zone: model.zone ?? profile.zone,
})

/** How many fields differ from what's saved. */
const changesOf = (model: ProfileSettingsModel, profile: Profile) => {
	const draft = draftOf(model, profile)
	return [draft.name.trim() !== profile.name, draft.title.trim() !== profile.title, draft.zone !== profile.zone].filter(Boolean).length
}

const styles = stylex.create({
	photoRow: { display: "flex", alignItems: "center", gap: space.xl, paddingBlock: space.xl, flexWrap: "wrap" },
	photoText: { display: "grid", gap: space.sm, flexGrow: 1, minWidth: 180 },
	photoHint: { margin: 0, fontSize: font.sm, color: color.muted },
	photoActions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	// the file input sits under its label, which is styled as a button
	fileInput: { opacity: 0 },
	fileLabel: { position: "relative" },
	fileFocus: { outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	fields: { display: "grid", gap: space.xl, paddingBlock: space.xl },
	pair: { display: "grid", gap: space.xl, alignItems: "start", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 600px)": "repeat(2, minmax(0, 1fr))" } },
	emailRow: { display: "flex", alignItems: "center", gap: space.lg, paddingBlock: space.lg, flexWrap: "wrap" },
	emailText: { display: "grid", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	emailMain: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	emailSub: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	emailForm: { display: "grid", gap: space.lg, paddingBlock: space.lg },
	emailActions: { display: "flex", gap: space.sm, justifyContent: "flex-end" },
	avatar: { borderRadius: corner.pill, flexShrink: 0, display: "inline-flex" },
})

export const ProfileSettings = /* @__PURE__ */ Html.component({
	name: "ProfileSettings",
	props: ProfileSettingsProps,
	model: ProfileSettingsModel,
	message: ProfileSettingsMessage,
	events: ProfileSettingsEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ name: null, title: null, zone: null, tried: false, photoProblem: null, changingEmail: false, newEmail: "", emailTried: false }),
	update: {
		UpdatedName: ($, { name }) => $.evolve({ name }),
		UpdatedTitle: ($, { title }) => $.evolve({ title }),
		PickedZone: ($, { zone }) => $.evolve({ zone }),
		PickedFiles: ($, { files }) => {
			const file = files[0]
			if (file === undefined) return $.model
			const problem = photoProblem(file)
			return problem === null ? $.evolve({ photoProblem: null }).emit(ProfileSettingsEvents.RequestedPhoto({ file })) : $.evolve({ photoProblem: problem })
		},
		ClickedRemovePhoto: ($) => $.evolve({ photoProblem: null }).emit(ProfileSettingsEvents.RequestedRemovePhoto()),
		ClickedSave: ($) => {
			if (isPending($.props.outcome, "save")) return $.model
			const draft = draftOf($.model, $.props.profile)
			if (requiredProblem(draft.name, "") !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(NameInput, silent))
			return $.evolve({ tried: true }).emit(ProfileSettingsEvents.RequestedSave({ name: draft.name.trim(), title: draft.title.trim(), zone: draft.zone }))
		},
		ClickedDiscard: ($) => $.evolve({ name: null, title: null, zone: null, tried: false }),
		ClickedChangeEmail: ($) => $.evolve({ changingEmail: true, newEmail: "", emailTried: false }).run(HtmlCommand.focus(NewEmailInput, silent)),
		ClickedCancelEmail: ($) => $.evolve({ changingEmail: false }),
		UpdatedNewEmail: ($, { email }) => $.evolve({ newEmail: email }),
		SubmittedEmail: ($) => {
			if (isPending($.props.outcome, "email")) return $.model
			const email = $.model.newEmail.trim()
			const same = email.toLowerCase() === $.props.profile.email.toLowerCase()
			if (emailProblem(email) !== undefined || same) return $.evolve({ emailTried: true }).run(HtmlCommand.focus(NewEmailInput, silent))
			return $.evolve({ emailTried: true, changingEmail: false }).emit(ProfileSettingsEvents.RequestedEmailChange({ email }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const { profile } = props
		const draft = draftOf(model, profile)
		const changes = changesOf(model, profile)
		const save = outcomeOf(props.outcome, "save")
		const photo = outcomeOf(props.outcome, "photo") ?? outcomeOf(props.outcome, "remove-photo")
		const email = outcomeOf(props.outcome, "email")
		const state: SettingsSaveState =
			isPending(save) ? "saving" : save?._tag === "Refused" && changes > 0 ? "failed" : changes > 0 ? "dirty" : save?._tag === "Accepted" ? "saved" : "clean"
		const nameProblem = model.tried ? requiredProblem(draft.name, "Enter your name.") : undefined
		const newEmailProblem = !model.emailTried ? undefined
			: model.newEmail.trim().toLowerCase() === profile.email.toLowerCase() ? "That’s your current email."
				: emailProblem(model.newEmail)
		const uploading = isPending(photo)
		return SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
			title: "Profile",
			lead: "How you appear to your team.",
			children: [
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "Photo",
					children: [h.div.attrs(sx(styles.photoRow)).children(
						h.span.attrs(sx(styles.avatar)).children(Avatar(h, { id: profile.id, name: draft.name.trim() === "" ? profile.name : draft.name, ...(profile.photo === undefined ? {} : { image: profile.photo }) }, 64)),
						h.div.attrs(sx(styles.photoText)).children(
							h.p.attrs(sx(styles.photoHint)).children("A square image works best. PNG, JPEG, WebP or GIF, under 5 MB."),
							h.div.attrs(sx(styles.photoActions)).children(
								// a label styled as a button: the browser opens the picker, no script needed
								h.label.attrs({ "aria-disabled": uploading ? "true" : undefined, ...sx(...buttonStyle({ size: "sm" }), styles.fileLabel, styles.fileFocus) }).children(
									h.input
										.attrs({ type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", ...sx(visuallyHidden, styles.fileInput) })
										.disabled(uploading)
										.value("")
										.on("change", ({ files }) => ProfileSettingsMessage.PickedFiles({ files })),
									PathIcon(h, plusIcon, 14),
									uploading ? "Uploading…" : profile.photo === undefined ? "Upload photo" : "Replace photo",
								),
								profile.photo !== undefined && Button(h, { size: "sm", emphasis: "ghost" }).disabled(uploading).on("click", ProfileSettingsMessage.ClickedRemovePhoto()).children("Remove"),
							),
							model.photoProblem !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.photoProblem),
							photo?._tag === "Refused" && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(photo.reason),
						),
					)],
				}),
				h.form.attrs({ novalidate: "", "aria-label": "Profile details" }).on("submit", ProfileSettingsMessage.ClickedSave()).children(
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Details",
						children: [h.div.attrs(sx(styles.fields)).children(
							h.div.attrs(sx(styles.pair)).children(
								FormField(h, { id: "profile-name", label: "Full name", ...errorOf(nameProblem) }, (attrs) =>
									Input(h, { invalid: nameProblem !== undefined })
										.ref(NameInput)
										.attrs({ ...attrs, name: "name", autocomplete: "name", maxlength: "80" })
										.value(draft.name)
										.on("input", ({ value }) => ProfileSettingsMessage.UpdatedName({ name: value })),
								),
								FormField(h, { id: "profile-title", label: "Title", description: "Optional. Shown on your profile card." }, (attrs) =>
									Input(h)
										.attrs({ ...attrs, name: "title", autocomplete: "organization-title", maxlength: "80", placeholder: "Product designer" })
										.value(draft.title)
										.on("input", ({ value }) => ProfileSettingsMessage.UpdatedTitle({ title: value })),
								),
							),
							TimeZonePicker(h, {
								props: { label: "Time zone", value: draft.zone, now: props.now, description: "Dates, times and reminders follow this zone." },
								onEmit: { RequestedChange: ({ value }) => ProfileSettingsMessage.PickedZone({ zone: value }) },
							}),
						)],
					}),
					SettingsSaveBar(h, {
						state,
						changes,
						...(save?._tag === "Refused" ? { error: save.reason } : {}),
						onSave: ProfileSettingsMessage.ClickedSave(),
						onDiscard: ProfileSettingsMessage.ClickedDiscard(),
					}),
				),
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "Email",
					description: "You sign in with this address, and notifications go to it.",
					children: [model.changingEmail
						? h.form.attrs({ novalidate: "", "aria-label": "Change email", ...sx(styles.emailForm) }).on("submit", ProfileSettingsMessage.SubmittedEmail()).children(
								FormField(h, { id: "profile-new-email", label: "New email", description: "We’ll send a link to confirm it. Until then, you keep using the current one.", ...errorOf(newEmailProblem) }, (attrs) =>
									Input(h, { invalid: newEmailProblem !== undefined })
										.ref(NewEmailInput)
										.attrs({ ...attrs, type: "email", name: "email", autocomplete: "email", spellcheck: "false" })
										.value(model.newEmail)
										.on("input", ({ value }) => ProfileSettingsMessage.UpdatedNewEmail({ email: value })),
								),
								h.div.attrs(sx(styles.emailActions)).children(
									Button(h, { emphasis: "ghost" }).on("click", ProfileSettingsMessage.ClickedCancelEmail()).children("Cancel"),
									Button(h, { tone: "primary", type: "submit" }).children("Send link"),
								),
							)
						: h.div.children(
								h.div.attrs(sx(styles.emailRow)).children(
									h.div.attrs(sx(styles.emailText)).children(
										h.span.attrs(sx(styles.emailMain)).children(profile.email),
										props.pendingEmail != null && h.span.attrs(sx(styles.emailSub)).children(`Waiting for you to confirm ${props.pendingEmail}.`),
									),
									Button(h, { size: "sm" }).attr("aria-disabled", isPending(email) ? "true" : undefined).on("click", ProfileSettingsMessage.ClickedChangeEmail()).children(isPending(email) ? "Sending…" : "Change email"),
								),
								email?._tag === "Refused" && FormAlert(h, { tone: "danger", text: email.reason }),
								email?._tag === "Accepted" && props.pendingEmail != null && FormAlert(h, { tone: "success", text: `Sent a link to ${props.pendingEmail}. Open it to finish.` }),
							)],
				}),
			],
		})
	},
})
