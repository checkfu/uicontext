import { Query } from "effect/ui"
import { Schema } from "effect"
import { Contact, MailTag } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** People to suggest as recipients, most written-to first. */
export class ListContacts extends Query.Service<ListContacts>()("email/ListContacts", {
	success: Schema.Array(Contact),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.contacts))
}
