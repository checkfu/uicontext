import { Context, Effect, Layer, Ref } from "effect"
import { settle } from "../../../canvas/Scene.ts"
import type { FileVersion } from "../../../domain/FileVersion.ts"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { type DesignFile, type DesignPage, type DevStatus, FileNotFound, type FileSharing, type FileTokens, type Interaction, type PinnedThread } from "../domain/Design.ts"
import { seedFile } from "./seed.ts"

// Every read and write the design tool makes goes through this service: loading a file, saving its
// pages as people edit (autosave) with prototype links and handoff status, named versions, comment threads, sharing and design tokens. To use your
// backend (a sync engine, a document store), implement `Design` and point `DesignLive` at it. The
// editor keeps working on its own copy while a save is in flight, so a slow server never blocks a drag.

export class Design extends Context.Service<Design, {
	readonly file: (id: string) => Effect.Effect<DesignFile, FileNotFound | Unreachable>
	readonly savePages: (id: string, pages: ReadonlyArray<DesignPage>, wires: ReadonlyArray<Interaction>, dev: Readonly<Record<string, DevStatus>>, at: string) => Effect.Effect<FileVersion, FileNotFound>
	readonly saveVersion: (id: string, name: string, pages: ReadonlyArray<DesignPage>, at: string) => Effect.Effect<FileVersion, FileNotFound>
	readonly saveThreads: (id: string, threads: ReadonlyArray<PinnedThread>) => Effect.Effect<void, FileNotFound>
	readonly saveSharing: (id: string, sharing: FileSharing) => Effect.Effect<void, FileNotFound>
	readonly saveTokens: (id: string, tokens: FileTokens) => Effect.Effect<void, FileNotFound>
}>()("design-tool/Design") {
	/** The sample file in memory, with a short delay on every call. */
	static readonly sample = Layer.effect(Design, Effect.gen(function* () {
		const files = yield* Ref.make<Readonly<Record<string, DesignFile>>>({
			[seedFile.id]: { ...seedFile, pages: seedFile.pages.map((p) => ({ ...p, shapes: settle(p.shapes) })) },
		})
		const get = (id: string) => Effect.flatMap(Ref.get(files), (all) => (all[id] === undefined ? Effect.fail(new FileNotFound({ id })) : Effect.succeed(all[id])))
		const update = (id: string, f: (file: DesignFile) => DesignFile) => Effect.flatMap(get(id), (file) => Ref.update(files, (all) => ({ ...all, [id]: f(file) })))
		return {
			file: (id) => read(get(id)),
			savePages: (id, pages, wires, dev, at) => roundTrip(Effect.gen(function* () {
				const file = yield* get(id)
				const version: FileVersion = { id: `v-${Date.parse(at)}`, name: null, author: file.me.name, at }
				// a burst of saves keeps one autosave entry at the top
				const top = file.versions[0]
				const versions = top !== undefined && top.name === null && top.author === file.me.name ? [version, ...file.versions.slice(1)] : [version, ...file.versions]
				yield* update(id, (f) => ({ ...f, pages, wires, dev, versions }))
				return version
			})),
			saveVersion: (id, name, pages, at) => roundTrip(Effect.gen(function* () {
				const file = yield* get(id)
				const version: FileVersion = { id: `v-${Date.parse(at)}-named`, name, author: file.me.name, at }
				yield* update(id, (f) => ({ ...f, pages, versions: [version, ...f.versions], snapshots: { ...f.snapshots, [version.id]: pages } }))
				return version
			})),
			saveThreads: (id, threads) => roundTrip(update(id, (f) => ({ ...f, threads }))),
			saveSharing: (id, sharing) => roundTrip(update(id, (f) => ({ ...f, sharing }))),
			saveTokens: (id, tokens) => roundTrip(update(id, (f) => ({ ...f, ...tokens }))),
		}
	}))
}

export const DesignLive = Design.sample
