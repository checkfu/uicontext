import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { Button, buttonStyle } from "../Button.ts"
import { Dialog, DialogBody } from "../Dialog.ts"
import { initials } from "../domain/Format.ts"
import { Outcome } from "../domain/Outcome.ts"
import { acceptAttribute, checkFiles, describeAccept, UploadAccept, UploadRefusal } from "../domain/Upload.ts"
import { Avatar } from "../Glyph.ts"
import { sx, liveRegion } from "../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { CropArea } from "./crop.ts"
import { uploadWords } from "./parts.ts"
import { cropImage, ImageCrop } from "./ImageCrop.ts"
import { type Received, ReceiveFiles } from "./Receive.ts"
import { iconStroke } from "../IconStroke.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { avatarUploadLabels } from "../locale/en/avatarUpload.ts"

const { t } = labels(avatarUploadLabels)

// Avatar Upload: a person's photo or a workspace's logo, with Upload, Change and Remove beside it.
// Choosing, dropping or pasting a picture opens a cropper (a circle for a person, a rounded square
// for a logo); Save draws the crop into a square file and hands it to the app in `RequestedSave`.
// The new picture shows at once with a spinner while the app stores it, and goes back to the old
// one if the app refuses. With no picture, the initials stand in.
//
// The app answers with `outcome`: request "save" for a save and "remove" for a removal.

const AvatarUploadMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ReceivedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	MovedDrag: { over: Schema.Boolean },
	CompletedOpenImage: { src: Schema.String, name: Schema.String },
	RequestedCropDraft: { area: CropArea },
	ClickedCancelCrop: {},
	ClickedSaveCrop: {},
	SucceededRenderCrop: { file: Schema.instanceOf(File), preview: Schema.String },
	FailedRenderCrop: { reason: Schema.String },
	ClickedRemove: {},
	ClickedDismissRefusal: {},
	SettledOutcome: { outcome: Outcome },
})
type AvatarUploadMessage = typeof AvatarUploadMessage.Type

export const AvatarUploadEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** store this picture: the cropped square, and the area of the original it came from */
	RequestedSave: { file: Schema.instanceOf(File), area: CropArea, original: Schema.String },
	/** take the picture away, back to initials */
	RequestedRemove: {},
})

export const AvatarUploadProps = /* @__PURE__ */ Schema.Struct({
	/** whose picture: a person's or a workspace's name, for the initials and the alt text */
	name: Schema.String,
	/** a stable id, which picks the initials' color */
	id: Schema.optional(Schema.String),
	/** the stored picture's URL, or null for initials */
	src: Schema.NullOr(Schema.String),
	/** what it is: "Profile photo", "Workspace logo" */
	label: Schema.String,
	/** a circle for a person, a rounded square for a workspace or an app; circle by default */
	shape: Schema.optional(Schema.Literals(["circle", "square"])),
	/** the picture's size on the page, in px; 64 by default */
	size: Schema.optional(Schema.Number),
	/** what pictures it takes; PNG, JPG, WebP or GIF up to 10 MB by default */
	accept: Schema.optional(UploadAccept),
	/** the saved file's width and height in px; 512 by default */
	output: Schema.optional(Schema.Number),
	/** the app's answer to the latest save ("save") or removal ("remove") */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** why the picture can't be changed now; the buttons hide and this shows */
	disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
	locale: Schema.optional(Schema.String),
})
export type AvatarUploadProps = typeof AvatarUploadProps.Type

const AvatarUploadModel = /* @__PURE__ */ Schema.Struct({
	/** the picture being cropped, as an object URL, and its crop */
	editing: Schema.NullOr(Schema.Struct({ src: Schema.String, name: Schema.String, area: Schema.NullOr(CropArea) })),
	/** the cropper is open; the picture stays in `editing` while the dialog leaves, so it doesn't empty as it goes */
	cropping: Schema.Boolean,
	rendering: Schema.Boolean,
	/** the saved crop shown before the app has stored it, and the stored picture it replaces */
	optimistic: Schema.NullOr(Schema.Struct({ src: Schema.String, over: Schema.NullOr(Schema.String) })),
	refused: Schema.Array(UploadRefusal),
	error: Schema.NullOr(Schema.String),
	over: Schema.Boolean,
})
type AvatarUploadModel = typeof AvatarUploadModel.Type

const defaultAccept: UploadAccept = {
	types: ["image/png", "image/jpeg", "image/webp", "image/gif"],
	typeLabel: "PNG, JPG, WebP or GIF",
	typeNoun: "a picture we can show",
	maxSize: 10 * 1024 * 1024,
}

/** Makes an object URL for the chosen picture, so the cropper can show it. */
const OpenImage = /* @__PURE__ */ Command.make("AvatarUpload.OpenImage", { args: { file: Schema.instanceOf(File) } }, ({ file }) =>
	Effect.sync(() => AvatarUploadMessage.CompletedOpenImage({ src: URL.createObjectURL(file), name: file.name })))

/** Draws the crop into a square file, and an object URL to show it at once. */
const RenderCrop = /* @__PURE__ */ Command.make(
	"AvatarUpload.RenderCrop",
	{ args: { src: Schema.String, area: CropArea, name: Schema.String, size: Schema.Number, circle: Schema.Boolean } },
	({ src, area, name, size, circle }) =>
		cropImage({ src, area, name, size, circle, type: "image/png" }).pipe(
			Effect.match({
				onSuccess: (file) => AvatarUploadMessage.SucceededRenderCrop({ file, preview: URL.createObjectURL(file) }),
				onFailure: () => AvatarUploadMessage.FailedRenderCrop({ reason: "This picture couldn't be read. Try another one." }),
			}),
		),
)

/** An object URL lives as long as the element showing it. */
const HoldObjectUrl = /* @__PURE__ */ Mount.makeStream("AvatarUpload.HoldObjectUrl", { args: { url: Schema.String } }, (_node: HTMLElement, args) =>
	Stream.callback<never>(() => Effect.acquireRelease(Effect.void, () => Effect.sync(() => URL.revokeObjectURL(args.url)))))

const styles = stylex.create({
	root: { display: "flex", alignItems: "center", gap: space.xl, minWidth: 0, flexWrap: "wrap" },
	picture: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		overflow: "hidden",
		backgroundColor: color.raised,
		color: color.muted,
		fontWeight: weight.semibold,
		letterSpacing: "0.01em",
		outlineWidth: 2,
		outlineStyle: "solid",
		outlineColor: "transparent",
		outlineOffset: 2,
		transitionProperty: "outline-color",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	size: (px: string, text: string) => ({ width: px, height: px, fontSize: text }),
	circle: { borderRadius: "50%" },
	square: { borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	over: { outlineColor: color.fg },
	photo: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
	faded: { opacity: 0.5 },
	spinner: {
		position: "absolute",
		inset: 0,
		display: "grid",
		placeItems: "center",
		backgroundColor: "rgb(0 0 0 / 0.35)",
		color: "#fff",
	},
	spin: {
		animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
		animationDuration: { default: "0.8s", "@media (prefers-reduced-motion: reduce)": "2.4s" },
		animationIterationCount: "infinite",
		animationTimingFunction: "linear",
	},
	side: { display: "grid", gap: space.sm, minWidth: 0, flexGrow: 1, flexBasis: "12rem" },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	upload: { position: "relative", overflow: "hidden" },
	input: { position: "absolute", inset: 0, opacity: 0, cursor: { default: "pointer", ":disabled": "not-allowed" }, fontSize: 0 },
	// the label is the button; the keyboard focuses the input inside it
	focusRing: { outline: { default: "none", ":has(> input:focus-visible)": `2px solid ${color.focusRing}` }, outlineOffset: 2 },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.4, overflowWrap: "anywhere" },
	error: { margin: 0, color: color.danger, fontSize: font.sm, lineHeight: 1.4, overflowWrap: "anywhere" },
	crop: { display: "grid", gap: space.md, inlineSize: "min(100%, 26rem)", marginInline: "auto" },
})

const fromReceived = (received: Received): AvatarUploadMessage =>
	received._tag === "Over" ? AvatarUploadMessage.MovedDrag({ over: received.where === "zone" }) : AvatarUploadMessage.ReceivedFiles({ files: received.files })

const pendingFor = (outcome: Outcome | null | undefined, request: string) => outcome?._tag === "Pending" && outcome.request === request

export const AvatarUpload = /* @__PURE__ */ Html.component({
	name: "AvatarUpload",
	props: AvatarUploadProps,
	model: AvatarUploadModel,
	message: AvatarUploadMessage,
	events: AvatarUploadEvents,
	reads: { locale: localeSource },
	// object URLs don't outlive the page, and a half-done crop doesn't outlive a visit
	restore: () => ({ editing: null, cropping: false, rendering: false, optimistic: null, refused: [], error: null, over: false }),
}).make({
	init: () => ({ editing: null, cropping: false, rendering: false, optimistic: null, refused: [], error: null, over: false }),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			outcome != null && outcome._tag !== "Pending" &&
				Subscription.make("avatar-outcome", `${outcome._tag}:${outcome.request}`, () => Stream.make(AvatarUploadMessage.SettledOutcome({ outcome }))),
		]
	},
	update: {
		ReceivedFiles: ($, { files }) => {
			if ($.props.disabledReason != null || $.model.rendering || files.length === 0) return $.evolve({ over: false })
			const locale = localeOf($, $.props.locale)
			const { accepted, refused } = checkFiles(files.slice(0, 1), $.props.accept ?? defaultAccept, 0, locale, uploadWords($, locale))
			const file = accepted[0]
			const step = $.evolve({ over: false, refused, error: null })
			return file === undefined ? step : step.run(OpenImage.make({ file }))
		},
		MovedDrag: ($, { over }) => ($.model.over === over || $.props.disabledReason != null ? $.model : $.evolve({ over })),
		CompletedOpenImage: ($, { src, name }) => $.evolve({ editing: { src, name, area: null }, cropping: true }),
		RequestedCropDraft: ($, { area }) =>
			$.evolve({ editing: (editing) => (editing === null ? null : { ...editing, area }) }),
		ClickedCancelCrop: ($) => ($.model.rendering ? $.model : $.evolve({ cropping: false, error: null })),
		ClickedSaveCrop: ($) => {
			const editing = $.model.editing
			if (editing === null || editing.area === null || $.model.rendering || !$.model.cropping) return $.model
			return $.evolve({ rendering: true, error: null }).run(RenderCrop.make({
				src: editing.src,
				area: editing.area,
				name: editing.name,
				size: $.props.output ?? 512,
				circle: ($.props.shape ?? "circle") === "circle",
			}))
		},
		SucceededRenderCrop: ($, { file, preview }) => {
			const editing = $.model.editing
			if (editing === null || editing.area === null) return $.evolve({ rendering: false })
			return $.evolve({ rendering: false, cropping: false, optimistic: { src: preview, over: $.props.src } })
				.emit(AvatarUploadEvents.RequestedSave({ file, area: editing.area, original: editing.name }))
		},
		FailedRenderCrop: ($, { reason }) => $.evolve({ rendering: false, error: reason }),
		ClickedRemove: ($) => ($.props.disabledReason != null ? $.model : $.evolve({ optimistic: null, refused: [], error: null }).emit(AvatarUploadEvents.RequestedRemove())),
		ClickedDismissRefusal: ($) => $.evolve({ refused: [] }),
		SettledOutcome: ($, { outcome }) =>
			outcome._tag === "Refused" && outcome.request === "save" ? $.evolve({ optimistic: null }) : $.model,
	},
	view: (h, model) => {
		const props = h.props
		const size = props.size ?? 64
		const circle = (props.shape ?? "circle") === "circle"
		const saving = pendingFor(props.outcome, "save")
		const removing = pendingFor(props.outcome, "remove")
		const optimistic = model.optimistic !== null && model.optimistic.over === props.src ? model.optimistic.src : null
		const shown = removing ? null : optimistic ?? props.src
		const disabled = props.disabledReason != null
		const accept = props.accept ?? defaultAccept
		const refusal = props.outcome?._tag === "Refused" ? props.outcome.reason : null
		const hintId = h.id("hint")
		const editing = model.editing
		const picture = h.div
			.key("picture")
			.attrs({ ...sx(styles.picture, styles.size(`${size}px`, `${Math.max(11, Math.round(size * 0.36))}px`), circle ? styles.circle : styles.square, model.over && styles.over) })
			.onMount(ReceiveFiles({ page: false, disabled: disabled || saving }).pipe(Mount.map(fromReceived)))
			.children(
				shown !== null && shown === optimistic
					? h.img
						.key(shown)
						.attrs({ src: shown, alt: t(h, "avatarUpload.labelOfName", { label: props.label, name: props.name }), width: String(size), height: String(size), ...sx(styles.photo, saving && styles.faded) })
						.onMount(HoldObjectUrl({ url: shown }).pipe(Mount.map(() => Component.noop)))
					: shown !== null
					? h.img
						.key(shown)
						.attrs({ src: shown, alt: t(h, "avatarUpload.labelOfName", { label: props.label, name: props.name }), width: String(size), height: String(size), ...sx(styles.photo) })
					: circle
						? Avatar(h, { id: props.id ?? props.name, name: props.name }, size)
						: h.span.attrs({ role: "img", "aria-label": props.name }).children(initials(props.name)),
				h.span.key("spinner").attrs({ role: "status", "aria-label": saving ? t(h, "avatarUpload.saving") : removing ? t(h, "avatarUpload.removing") : undefined, ...sx(liveRegion.quiet, styles.spinner) }).children(
						(saving || removing) ? h.svg.attrs({ width: "20", height: "20", viewBox: "0 0 20 20", fill: "none", "aria-hidden": "true", ...sx(styles.spin) }).children(
							h.circle.attrs({ cx: "10", cy: "10", r: "8", stroke: "currentColor", "stroke-opacity": "0.3", "stroke-width": "2.5", ...sx(iconStroke.w250) }),
							h.path.attrs({ d: "M10 2a8 8 0 0 1 8 8", stroke: "currentColor", "stroke-width": "2.5", "stroke-linecap": "round", ...sx(iconStroke.w250) }),
						) : null,
					),
			)
		const hint = model.refused[0]?.message ?? refusal ?? props.disabledReason ?? describeAccept(accept, localeOf(h, props.locale), uploadWords(h, localeOf(h, props.locale)))
		const failing = model.refused.length > 0 || refusal !== null
		return h.div.attrs(sx(styles.root)).children(
			picture,
			h.div.key("side").attrs(sx(styles.side)).children(
				!disabled &&
					h.div.key("actions").attrs(sx(styles.actions)).children(
						h.label
							.key("upload")
							.attrs(sx(...buttonStyle({ size: "sm" }), styles.upload, styles.focusRing))
							.children(
								shown === null ? t(h, "avatarUpload.upload") : t(h, "avatarUpload.change"),
								h.input
									.attrs({
										type: "file",
										accept: acceptAttribute(accept),
										"aria-label": `${(shown === null ? t(h, "avatarUpload.upload") : t(h, "avatarUpload.change"))} ${props.label.toLowerCase()}`,
										"aria-describedby": hintId,
										...sx(styles.input),
									})
									.disabled(saving || removing)
									.value("")
									.on("change", ({ files }) => AvatarUploadMessage.ReceivedFiles({ files })),
							),
						shown !== null &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-label": t(h, "avatarUpload.removeLabel", { label: props.label.toLowerCase() }) })
								.disabled(saving || removing)
								.on("click", AvatarUploadMessage.ClickedRemove())
								.children(t(h, "avatarUpload.remove")),
					),
				h.p.key("hint").attrs({ id: hintId, role: failing ? "alert" : undefined, ...sx(failing ? styles.error : styles.hint) }).children(hint),
			),
			Dialog(h, {
				key: "crop",
				open: model.cropping,
				onOpenChange: () => AvatarUploadMessage.ClickedCancelCrop(),
				title: circle ? t(h, "avatarUpload.cropYourPhoto") : t(h, "avatarUpload.cropTheLogo"),
				size: "sm",
				children: [
					DialogBody(h, [h.div.attrs(sx(styles.crop)).children(
						editing !== null &&
							h.div.key(editing.src).onMount(HoldObjectUrl({ url: editing.src }).pipe(Mount.map(() => Component.noop))).children(
								ImageCrop(h, {
									key: editing.src,
									props: { src: editing.src, label: props.label, value: editing.area, shape: circle ? "circle" : "rect", aspect: 1 },
									onEmit: { RequestedCrop: ({ area }) => AvatarUploadMessage.RequestedCropDraft({ area }) },
								}),
							),
						model.error !== null && h.p.key("error").attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
					)]),
				],
				footer: [
					Button(h).on("click", AvatarUploadMessage.ClickedCancelCrop()).disabled(model.rendering).children(t(h, "avatarUpload.cancel")),
					Button(h, { tone: "primary" })
						.on("click", AvatarUploadMessage.ClickedSaveCrop())
						.disabled(model.rendering || !model.cropping || editing?.area == null)
						.children(model.rendering ? t(h, "avatarUpload.saving2") : t(h, "avatarUpload.save")),
				],
			}),
		)
	},
})
