import { Command } from "effect/ui"
import { Schema } from "effect"
import { ImageRefused, ImageRequest, MadeImage } from "../domain/Imagery.ts"
import { Imagery } from "../services/Imagery.ts"
import { Unreachable } from "../../shared/sample.ts"

/** Makes images in the studio; a refusal says why. A new ask replaces one still going. */
export class MakeImages extends Command.Service<MakeImages>()("design-tool/MakeImages", {
	args: { request: ImageRequest, id: Schema.String },
	success: Schema.Array(MadeImage),
	error: Schema.Union([ImageRefused, Unreachable]),
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Imagery.useSync((imagery) => ({ request, id }) => imagery.make(request, id)))
}
