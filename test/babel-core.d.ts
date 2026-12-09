// The part of @babel/core the tests call, to compile an exported theme or design with StyleX.
declare module "@babel/core" {
	export const transformSync: (code: string, options: Record<string, unknown>) => { readonly code?: string | null; readonly metadata?: unknown } | null
}
