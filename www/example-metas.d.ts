// examples.plugin.ts serves it: every example file's metadata, keyed "./button/sizes.ts".
declare module "virtual:uicontext/example-metas" {
	const metas: Readonly<Record<string, import("./examples.plugin.ts").ExampleFileMeta>>
	export default metas
}
