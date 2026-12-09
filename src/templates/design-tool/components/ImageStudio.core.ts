import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { ImageOp, ImageSource, MadeImage, madeNote, needsImage, requestProblem, takesCount } from "../domain/Imagery.ts"
import { MakeImages } from "../queries/Imagery.ts"

// The image studio with no view: make an image from a prompt, variations of the selected image, the
// selected image with its background cut out, or bigger. What comes back is new: Add to page puts it
// beside the page's layers, Use on layer swaps it into the selected image. Nothing already on the page
// changes until one of those is pressed. Hosts finish it with `Html.component(ImageStudioLogic)` or
// `Native.component(ImageStudioLogic)`.

export const ImageStudioEvents = UiSchema.TaggedEnum({
	/** new images, for the host to keep: the studio shows what the host passes back as `made` */
	Made: { images: Schema.Array(MadeImage) },
	RequestedAdd: { image: MadeImage },
	RequestedUse: { image: MadeImage },
})

export const ImageStudioMessage = UiSchema.TaggedEnum({
	PickedOp: { op: ImageOp },
	TypedPrompt: { prompt: Schema.String },
	PickedCount: { count: Schema.Number },
	PickedScale: { scale: Schema.Number },
	PressedMake: {},
	Made: { images: Schema.Array(MadeImage) },
	Failed: { reason: Schema.String },
	PressedAdd: { image: MadeImage },
	PressedUse: { image: MadeImage },
})

const Definition = /* @__PURE__ */ Component.define({
	name: "ImageStudio",
	props: Schema.Struct({
		/** the selected image layer, to work on */
		source: Schema.NullOr(ImageSource),
		/** the person can edit the file */
		canEdit: Schema.Boolean,
		/** the images made so far, newest first, kept by the host so they outlive the studio */
		made: Schema.Array(MadeImage),
	}),
	model: Schema.Struct({
		op: ImageOp, prompt: Schema.String, count: Schema.Number, scale: Schema.Number,
		making: Schema.Boolean, asks: Schema.Number, note: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String),
	}),
	message: ImageStudioMessage,
	events: ImageStudioEvents,
})

const Message = ImageStudioMessage

/** Why the studio can't make anything now, in plain words; null when it can. */
export const studioBlocked = (props: { readonly source: ImageSource | null; readonly canEdit: boolean }, op: ImageOp) =>
	!props.canEdit ? "You can view this file, not make images in it." : needsImage(op) && props.source === null ? "Select an image to work on." : null

export const ImageStudioLogic = Definition.logic({
	init: () => ({ op: "generate" as const, prompt: "", count: 2, scale: 2, making: false, asks: 0, note: null, error: null }),
	update: ($, message) => Message.match(message, {
		PickedOp: ({ op }) => $.evolve({ op, error: null }),
		TypedPrompt: ({ prompt }) => $.evolve({ prompt }),
		PickedCount: ({ count }) => $.evolve({ count }),
		PickedScale: ({ scale }) => $.evolve({ scale }),
		PressedMake: () => {
			const m = $.model
			const source = $.props.source ?? undefined
			const request = { op: m.op, prompt: m.prompt, ...(source === undefined ? {} : { source }), count: takesCount(m.op) ? m.count : 1, scale: m.scale }
			const problem = studioBlocked($.props, m.op) ?? requestProblem(request)
			if (problem !== null) return $.evolve({ error: problem })
			return $.evolve({ making: true, error: null, note: null, asks: m.asks + 1 }).run(
				MakeImages.make({ request, id: `studio-${$.props.made.length}-${m.asks}` }).pipe(Command.match({ onSuccess: (images) => Message.Made({ images }), onFailure: (e) => Message.Failed({ reason: e._tag === "ImageRefused" ? e.reason : "Couldn’t reach the image service. Try again." }) })),
			)
		},
		Made: ({ images }) => $.evolve({ making: false, note: madeNote($.model.op, images.length) }).emit(ImageStudioEvents.Made({ images })),
		Failed: ({ reason }) => $.evolve({ making: false, error: reason }),
		PressedAdd: ({ image }) => $.emit(ImageStudioEvents.RequestedAdd({ image })),
		PressedUse: ({ image }) => $.emit(ImageStudioEvents.RequestedUse({ image })),
	}),
})
