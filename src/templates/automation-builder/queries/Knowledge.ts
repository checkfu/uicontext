import { Command, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { KnowledgeFile, KnowledgeRefused, KnowledgeTag } from "../domain/Knowledge.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The builder's knowledge files, newest first. */
export class ListKnowledge extends Query.Service<ListKnowledge>()("automation-builder/ListKnowledge", {
	success: Schema.Array(KnowledgeFile),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, KnowledgeTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.knowledge))
}

/** Keeps the files, one by one; the first refusal stops the rest and says why. */
export class AddKnowledge extends Command.Service<AddKnowledge>()("automation-builder/AddKnowledge", {
	args: { files: Schema.Array(Schema.Struct({ name: Schema.String, size: Schema.Number })) },
	error: KnowledgeRefused,
	invalidates: () => [KnowledgeTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ files }) =>
		Effect.forEach(files, (file) => workflows.addKnowledge(file), { discard: true })))
}

export class RemoveKnowledge extends Command.Service<RemoveKnowledge>()("automation-builder/RemoveKnowledge", {
	args: { id: Schema.String },
	error: KnowledgeRefused,
	invalidates: () => [KnowledgeTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.removeKnowledge(id)))
}
