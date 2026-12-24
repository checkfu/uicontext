import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { acceptAttribute, checkFiles, describeAccept, UploadAccept, UploadRefusal } from "../domain/Upload.ts"
import { sx } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { UploadGlyph, RefusalList, uploadWords } from "./parts.ts"
import { type Received, ReceiveFiles } from "./Receive.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { dropzoneLabels } from "../locale/en/dropzone.ts"

const { t, tParts } = labels(dropzoneLabels)

// Dropzone: where files come in. Drop them on it, click it (or Tab to it and press Space or Enter)
// to open the picker, or paste. With `page`, a drop or paste anywhere on the page counts too, and
// the whole page says so while files are dragged over it.
//
// The rules in `accept` (types, size, count) are checked as files arrive. Files that pass go to the
// app in `RequestedPick`; the rest are listed under the zone, each with its own reason ("Logo.tiff isn't an
// image we can show. Use PNG, JPG or SVG."), and go to the app in `Refused`. The zone never uploads:
// the app does, and shows the progress in an Upload Queue or a File Field.

const DropzoneMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** files were chosen in the picker, dropped or pasted */
	ReceivedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	/** a drag carrying files moved onto the page, onto the zone, or away */
	MovedDrag: { where: Schema.Literals(["none", "page", "zone"]) },
	ClickedDismissRefusals: {},
	ClickedShowAllRefusals: {},
})
type DropzoneMessage = typeof DropzoneMessage.Type

export const DropzoneEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** files that passed the rules, in the order given: upload them, or keep them for a form */
	RequestedPick: { files: Schema.Array(Schema.instanceOf(File)) },
	/** files the rules turned away; the zone shows these itself */
	Refused: { refused: Schema.Array(UploadRefusal) },
})

const DropzoneModel = /* @__PURE__ */ Schema.Struct({
	/** where a drag carrying files is: nowhere, over the page, or over the zone */
	over: Schema.Literals(["none", "page", "zone"]),
	refused: Schema.Array(UploadRefusal),
	showAll: Schema.Boolean,
})
type DropzoneModel = typeof DropzoneModel.Type

export const DropzoneProps = /* @__PURE__ */ Schema.Struct({
	/** what the files are for, as a name for the zone: "Upload receipts" */
	label: Schema.String,
	/** the line in the zone; "Drop files here or choose them" by default */
	prompt: Schema.optional(Schema.String),
	/** the rules files must pass */
	accept: Schema.optional(UploadAccept),
	/** take several files at once; true unless `accept.maxFiles` is 1 */
	multiple: Schema.optional(Schema.Boolean),
	/** how many files are already added, for `accept.maxFiles` */
	count: Schema.optional(Schema.Number),
	/** take drops and pastes anywhere on the page, and cover it while files are dragged over */
	page: Schema.optional(Schema.Boolean),
	/** why files can't be added now ("Uploads are off for guests"); takes nothing while set */
	disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
	/** `sm` is a one-line strip for tight spaces: a ticket's reply box, a table's empty state */
	size: Schema.optional(Schema.Literals(["md", "sm"])),
	locale: Schema.optional(Schema.String),
})
export type DropzoneProps = typeof DropzoneProps.Type

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0, containerType: "inline-size", inlineSize: "100%" },
	zone: {
		position: "relative",
		display: "grid",
		justifyItems: "center",
		alignContent: "center",
		gap: space.sm,
		boxSizing: "border-box",
		minBlockSize: 168,
		paddingBlock: space.xxl,
		paddingInline: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.controlLine } },
		borderRadius: corner.card,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.hover} 50%, ${color.panel})` } },
		color: color.fg,
		textAlign: "center",
		cursor: "pointer",
		// a keyboard focus on the hidden picker rings the whole zone
		outline: { default: "none", ":has(> input:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "border-color, background-color, box-shadow",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	small: {
		display: "flex",
		justifyContent: "flex-start",
		alignItems: "center",
		gap: space.lg,
		minBlockSize: { default: 56, "@media (pointer: coarse)": 64 },
		paddingBlock: space.md,
		paddingInline: space.lg,
		textAlign: "start",
	},
	// files over the zone: a solid edge and a tint say "let go here"
	over: {
		borderStyle: "solid",
		borderColor: color.fg,
		backgroundColor: `color-mix(in srgb, ${color.fg} 5%, ${color.panel})`,
		boxShadow: `0 0 0 4px ${tint.fgWash}`,
	},
	// files over the page, not yet over the zone: the zone lights up as the place they go
	waiting: { borderColor: color.controlLine, backgroundColor: color.raised },
	disabled: { cursor: "not-allowed", borderColor: color.line, backgroundColor: color.raised, color: color.muted },
	input: {
		position: "absolute",
		inset: 0,
		width: "100%",
		height: "100%",
		margin: 0,
		padding: 0,
		opacity: 0,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		// the text over it shows through; the input takes the presses
		fontSize: 0,
	},
	badge: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 40,
		height: 40,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		boxShadow: elevation.card,
		color: color.muted,
		transitionProperty: "transform, color",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	badgeSmall: { width: 32, height: 32 },
	badgeOver: { transform: `translateY(calc(-1 * ${motion.shift}))`, color: color.fg },
	text: { display: "grid", gap: space.xxs, minWidth: 0, pointerEvents: "none" },
	prompt: { margin: 0, fontSize: font.base, fontWeight: weight.medium, lineHeight: leading.label, overflowWrap: "anywhere", textWrap: "balance" },
	choose: { textDecoration: "underline", textDecorationColor: color.controlLine, textUnderlineOffset: 3 },
	// "drop" means nothing on a phone, so a touch screen offers the picker alone
	pointerOnly: { display: { default: "inline", "@media (pointer: coarse)": "none" } },
	touchOnly: { display: { default: "none", "@media (pointer: coarse)": "inline" } },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.label, overflowWrap: "anywhere", textWrap: "balance" },
	reason: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.label },
	// the whole page while files are dragged over it: a frame, and where they'll go
	cover: {
		position: "fixed",
		inset: 0,
		zIndex: 2147483000,
		display: "grid",
		placeItems: "center",
		padding: space.xl,
		pointerEvents: "none",
		backgroundColor: `color-mix(in srgb, ${color.app} 72%, transparent)`,
		backdropFilter: "blur(2px)",
		opacity: { default: 1, "@starting-style": 0 },
		transitionProperty: "opacity",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	coverFrame: {
		position: "absolute",
		inset: space.lg,
		borderWidth: 2,
		borderStyle: "dashed",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.card} + 4px)`,
	},
	coverCard: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		maxWidth: "min(100%, 28rem)",
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: corner.card,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		fontSize: font.base,
		fontWeight: weight.medium,
		overflowWrap: "anywhere",
		transform: { default: "none", "@starting-style": `translateY(${motion.shift}) scale(${motion.pop})` },
		transitionProperty: "transform",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
})

const picked = ($: { readonly model: DropzoneModel; readonly props: DropzoneProps }, files: ReadonlyArray<File>) => {
	const { props } = $
	if (props.disabledReason != null) return null
	const single = props.multiple === false || props.accept?.maxFiles === 1
	// one file at a time: the first one counts, and the rest are left out without a scolding
	const given = single && props.accept?.maxFiles === undefined ? files.slice(0, 1) : files
	const locale = localeOf($, props.locale)
	return checkFiles(given, props.accept, props.count ?? 0, locale, uploadWords($, locale))
}

const fromReceived = (received: Received): DropzoneMessage =>
	received._tag === "Over" ? DropzoneMessage.MovedDrag({ where: received.where }) : DropzoneMessage.ReceivedFiles({ files: received.files })

export const Dropzone = /* @__PURE__ */ Html.component({
	name: "Dropzone",
	props: DropzoneProps,
	model: DropzoneModel,
	message: DropzoneMessage,
	events: DropzoneEvents,
	reads: { locale: localeSource },
	// a drag and a list of refusals belong to the moment, not to the page's history
	restore: () => ({ over: "none" as const, refused: [], showAll: false }),
}).make({
	init: () => ({ over: "none", refused: [], showAll: false }),
	update: {
		ReceivedFiles: ($, { files }) => {
			const checked = picked($, files)
			if (checked === null || files.length === 0) return $.evolve({ over: "none" })
			const step = $.evolve({ over: "none", refused: checked.refused, showAll: false })
			const withPicked = checked.accepted.length > 0 ? step.emit(DropzoneEvents.RequestedPick({ files: checked.accepted })) : step
			return checked.refused.length > 0 ? withPicked.emit(DropzoneEvents.Refused({ refused: checked.refused })) : withPicked
		},
		MovedDrag: ($, { where }) => ($.model.over === where ? $.model : $.evolve({ over: $.props.disabledReason != null ? "none" : where })),
		ClickedDismissRefusals: ($) => $.evolve({ refused: [], showAll: false }),
		ClickedShowAllRefusals: ($) => $.evolve({ showAll: true }),
	},
	view: (h, model) => {
		const props = h.props
		const disabled = props.disabledReason != null
		const small = props.size === "sm"
		const hintId = h.id("hint")
		const promptId = h.id("prompt")
		const locale = localeOf(h, props.locale)
		const hint = describeAccept(props.accept, locale, uploadWords(h, locale))
		const multiple = props.multiple ?? props.accept?.maxFiles !== 1
		const over = model.over === "zone"
		return h.div.attrs(sx(styles.root)).children(
			h.div
				.key("zone")
				.attrs({
					"data-over": model.over === "none" ? undefined : model.over,
					...sx(styles.zone, small && styles.small, model.over === "page" && styles.waiting, over && styles.over, disabled && styles.disabled),
				})
				.onMount(ReceiveFiles({ page: props.page === true, disabled }).pipe(Mount.map(fromReceived)))
				.children(
					h.input
						.key("input")
						.attrs({
							type: "file",
							multiple: multiple ? "" : undefined,
							accept: acceptAttribute(props.accept),
							"aria-label": props.label,
							"aria-describedby": [promptId, hint !== "" || disabled ? hintId : ""].filter((id) => id !== "").join(" "),
							...sx(styles.input),
						})
						.disabled(disabled)
						.value("")
						.on("change", ({ files }) => DropzoneMessage.ReceivedFiles({ files })),
					h.span.attrs(sx(styles.badge, small && styles.badgeSmall, over && styles.badgeOver)).children(UploadGlyph(h, small ? 18 : 20)),
					h.span.attrs(sx(styles.text)).children(
						h.p.attrs({ id: promptId, ...sx(styles.prompt) }).children(
							over ? t(h, "dropzone.dropToUpload") : (props.prompt ?? [
									h.span.key("pointer").attrs(sx(styles.pointerOnly)).children(
										...tParts(h, multiple ? "dropzone.dropFilesOrChoose" : "dropzone.dropAFileOrChoose", { choose: h.span.attrs(sx(styles.choose)).children(t(h, "dropzone.choose")) }),
									),
									h.span.key("touch").attrs(sx(styles.touchOnly)).children(
										h.span.attrs(sx(styles.choose)).children(multiple ? t(h, "dropzone.chooseFiles") : t(h, "dropzone.chooseAFile")),
									),
								]),
						),
						disabled
							? h.p.attrs({ id: hintId, ...sx(styles.reason) }).children(props.disabledReason ?? "")
							: hint !== "" && h.p.attrs({ id: hintId, ...sx(styles.hint) }).children(hint),
					),
				),
			model.refused.length > 0 &&
				RefusalList(h, {
					refused: model.refused,
					showAll: model.showAll,
					onShowAll: DropzoneMessage.ClickedShowAllRefusals(),
					onDismiss: DropzoneMessage.ClickedDismissRefusals(),
				}),
			model.over !== "none" && props.page === true &&
				h.div.key("cover").attrs({ "aria-hidden": "true", ...sx(styles.cover) }).children(
					h.span.attrs(sx(styles.coverFrame)),
					h.span.attrs(sx(styles.coverCard)).children(
						UploadGlyph(h, 20),
						h.span.attrs(sx(styles.text)).children(h.span.children(t(h, "dropzone.dropToUpload")), h.span.attrs(sx(styles.hint)).children(props.label)),
					),
				),
		)
	},
})
