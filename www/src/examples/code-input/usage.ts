import type { Html } from "effect/ui/html"
import { CodeInput, type CodeProblem } from "../../../../src/CodeInput.ts"
import { FormField } from "../../../../src/FormControls.ts"

// keep `query` in your Model, and find `problems` when it changes; an empty list holds room for the first one
export const QueryField = <M>(h: Html.H<M>, query: string, problems: ReadonlyArray<CodeProblem>, onInput: (query: string) => M) =>
	FormField(h, { id: "query", label: "Query" }, (field) =>
		CodeInput(h, { field, language: "sql", value: query, problems, placeholder: "select …", onInput }))
