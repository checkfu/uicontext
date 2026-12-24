import { Query } from "effect/ui"
import { Schema } from "effect"
import { Label, MailTag } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

export class ListLabels extends Query.Service<ListLabels>()("email/ListLabels", {
	success: Schema.Array(Label),
	error: Unreachable,
	staleTime: "5 minutes",
	// kept between visits once main.ts has `savedData`
	persist: true,
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.labels))
}
