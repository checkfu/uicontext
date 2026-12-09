import { Context, Effect, Layer, Ref } from "effect"
import { settle } from "../../../canvas/Scene.ts"
import type { FileVersion } from "../../../domain/FileVersion.ts"
import { read, roundTrip, sampleFixture, type Unreachable } from "../../shared/sample.ts"
import { copyName, copyPages, type DesignFile, type LibraryOutcome, type DesignLibrary, type DesignPage, type DevStatus, FileNotFound, type FileSharing, type FileTokens, type Interaction, joinedOf, type LibraryChange, type PinnedThread, roleOf } from "../domain/Design.ts"
import { hugeFile } from "./huge.ts"
import { seedFile, seedFiles, seedFolders, seedPlaces } from "./seed.ts"
import { worstFiles, worstFolders, worstPlaces } from "./worst.ts"
import { applySettingsChange, type DesignSettings, SettingsRefused, type SettingsChange } from "../domain/Settings.ts"
import { seedSettings } from "./seedSettings.ts"
import type { GrantRequest } from "../../../domain/ClientGrant.ts"
import type { TriggerRequest } from "../../../domain/EventTrigger.ts"

// Every read and write the design tool makes goes through this service: the team's files and
// folders for the home, with what's changed there (new, renamed, copied, moved, trashed, deleted); loading a file, saving its
// pages as people edit (autosave) with prototype links and handoff status, named versions, comment threads, sharing and design tokens. To use your
// backend (a sync engine, a document store), implement `Design` and point `DesignLive` at it. The
// editor keeps working on its own copy while a save is in flight, so a slow server never blocks a drag.

export class Design extends Context.Service<Design, {
	readonly library: () => Effect.Effect<DesignLibrary, Unreachable>
	/** makes a change to the files; a copy says how many layers lost a link on the way */
	readonly changeLibrary: (change: LibraryChange, at: string) => Effect.Effect<LibraryOutcome, FileNotFound | Unreachable>
	readonly file: (id: string) => Effect.Effect<DesignFile, FileNotFound | Unreachable>
	readonly savePages: (id: string, pages: ReadonlyArray<DesignPage>, wires: ReadonlyArray<Interaction>, dev: Readonly<Record<string, DevStatus>>, at: string) => Effect.Effect<FileVersion, FileNotFound>
	readonly saveVersion: (id: string, name: string, pages: ReadonlyArray<DesignPage>, at: string) => Effect.Effect<FileVersion, FileNotFound>
	readonly saveThreads: (id: string, threads: ReadonlyArray<PinnedThread>) => Effect.Effect<void, FileNotFound>
	readonly saveSharing: (id: string, sharing: FileSharing) => Effect.Effect<void, FileNotFound>
	readonly saveTokens: (id: string, tokens: FileTokens) => Effect.Effect<void, FileNotFound>
	/** stores a picture dropped or pasted on the canvas, read from its local `preview`, and answers with its address */
	readonly storeImage: (preview: string, name: string) => Effect.Effect<string, Unreachable>
	readonly settings: () => Effect.Effect<DesignSettings, Unreachable>
	readonly changeSettings: (change: SettingsChange, at: string) => Effect.Effect<void, SettingsRefused>
	/** lets an AI client act for the reader; its token is in this answer and nowhere after */
	readonly makeGrant: (request: GrantRequest, at: string) => Effect.Effect<{ readonly grant: string; readonly token: string }, SettingsRefused>
	/** adds a hook or a poll; a hook's secret is in this answer and nowhere after */
	readonly addTrigger: (request: TriggerRequest, at: string) => Effect.Effect<{ readonly trigger: string; readonly secret: string | null }, SettingsRefused>
}>()("design-tool/Design") {
	/** The sample team's files in memory, with a short delay on every call; `?fixture=huge` in development adds a 1,000-layer file,
	 * `worst` files named every hard way, and `empty` starts with none. */
	static readonly sample = Layer.effect(Design, Effect.gen(function* () {
		const fixture = sampleFixture()
		const start = fixture === "huge" ? [hugeFile, ...seedFiles] : fixture === "worst" ? [...seedFiles, ...worstFiles] : fixture === "empty" ? [] : seedFiles
		const files = yield* Ref.make<Readonly<Record<string, DesignFile>>>(Object.fromEntries(start.map((f) => [f.id, { ...f, pages: f.pages.map((p) => ({ ...p, shapes: settle(p.shapes) })) }])))
		const places = yield* Ref.make<Readonly<Record<string, { readonly folder: string | null; readonly trashed: boolean }>>>(
			fixture === "huge" ? { ...seedPlaces, huge: { folder: null, trashed: false } } : fixture === "worst" ? { ...seedPlaces, ...worstPlaces } : fixture === "empty" ? {} : seedPlaces,
		)
		const folders = yield* Ref.make(fixture === "worst" ? [...seedFolders, ...worstFolders] : fixture === "empty" ? [] : seedFolders)
		const settings = yield* Ref.make(seedSettings)
		const made = yield* Ref.make(0)
		const get = (id: string) => Effect.flatMap(Ref.get(files), (all) => (all[id] === undefined ? Effect.fail(new FileNotFound({ id })) : Effect.succeed(all[id])))
		const update = (id: string, f: (file: DesignFile) => DesignFile) => Effect.flatMap(get(id), (file) => Ref.update(files, (all) => ({ ...all, [id]: f(file) })))
		const place = (id: string, f: (at: { readonly folder: string | null; readonly trashed: boolean }) => { readonly folder: string | null; readonly trashed: boolean }) =>
			Effect.andThen(get(id), Ref.update(places, (all) => ({ ...all, [id]: f(all[id] ?? { folder: null, trashed: false }) })))
		const change = (c: LibraryChange, at: string): Effect.Effect<void | LibraryOutcome, FileNotFound> => {
			switch (c._tag) {
				case "CreateFile": {
					const me = seedFile.me
					const file: DesignFile = {
						...seedFile, id: c.id, name: c.name, project: "Drafts", pages: [{ id: c.page, name: "Page 1", shapes: [] }], wires: [], dev: {}, threads: [], snapshots: {},
						versions: [{ id: `${c.id}-v1`, name: null, author: me.name, at }],
						sharing: { general: "restricted", entries: [{ id: me.id, name: me.name, kind: "person", role: "owner", lockedReason: "Owner", you: true }] },
					}
					return Effect.andThen(Ref.update(files, (all) => ({ ...all, [c.id]: file })), Ref.update(places, (all) => ({ ...all, [c.id]: { folder: c.folder, trashed: false } })))
				}
				case "RenameFile":
					return update(c.id, (f) => ({ ...f, name: c.name }))
				case "DuplicateFile":
					return Effect.gen(function* () {
						const from = yield* get(c.id)
						const all = yield* Ref.get(files)
						const me = from.me
						const { pages, skipped } = copyPages(from)
						const copy: DesignFile = {
							...from, id: c.copy, pages, name: copyName(from.name, Object.values(all).map((f) => f.name)), threads: [], snapshots: {},
							versions: [{ id: `${c.copy}-v1`, name: null, author: me.name, at }],
							sharing: { general: "restricted", entries: [{ id: me.id, name: me.name, kind: "person", role: "owner", lockedReason: "Owner", you: true }] },
						}
						const at0 = (yield* Ref.get(places))[c.id]
						yield* Ref.update(files, (x) => ({ ...x, [c.copy]: copy }))
						yield* Ref.update(places, (x) => ({ ...x, [c.copy]: { folder: at0?.folder ?? null, trashed: false } }))
						return { skipped }
					})
				case "JoinFile":
					return update(c.id, (f) => joinedOf(f.sharing) ? f : { ...f, sharing: { ...f.sharing, entries: [...f.sharing.entries, { id: f.me.id, name: f.me.name, kind: "person", role: "edit", you: true }] } })
				case "MoveFile":
					return place(c.id, (p) => ({ ...p, folder: c.folder }))
				case "TrashFile":
					return place(c.id, (p) => ({ ...p, trashed: true }))
				case "RestoreFile":
					return place(c.id, (p) => ({ ...p, trashed: false }))
				case "DeleteFile":
					return Effect.andThen(get(c.id), Ref.update(files, (all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== c.id))))
				case "CreateFolder":
					return Ref.update(folders, (all) => [...all, { id: c.id, name: c.name }])
				case "RenameFolder":
					return Ref.update(folders, (all) => all.map((f) => (f.id === c.id ? { ...f, name: c.name } : f)))
				case "DeleteFolder":
					// its files go to the top
					return Effect.andThen(
						Ref.update(folders, (all) => all.filter((f) => f.id !== c.id)),
						Ref.update(places, (all) => Object.fromEntries(Object.entries(all).map(([id, p]) => [id, p.folder === c.id ? { ...p, folder: null } : p]))),
					)
			}
		}
		return {
			library: () => read(Effect.gen(function* () {
				const all = yield* Ref.get(files)
				const at = yield* Ref.get(places)
				return {
					folders: yield* Ref.get(folders),
					files: Object.values(all).map((f) => ({
						id: f.id,
						name: f.name,
						folder: at[f.id]?.folder ?? null,
						trashed: at[f.id]?.trashed ?? false,
						edited: f.versions[0]?.at ?? "",
						pages: f.pages.length,
						role: roleOf(f.sharing),
						...(joinedOf(f.sharing) ? {} : { joined: false }),
						cover: f.pages[0]?.shapes ?? [],
					})),
				}
			})),
			changeLibrary: (c, at) => roundTrip(Effect.map(change(c, at), (done) => done ?? { skipped: 0 })),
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
			// the sample keeps each picture where it is, in the page's memory, for as long as the page is open
			storeImage: (preview) => roundTrip(Effect.succeed(preview)),
			saveVersion: (id, name, pages, at) => roundTrip(Effect.gen(function* () {
				const file = yield* get(id)
				const version: FileVersion = { id: `v-${Date.parse(at)}-named`, name, author: file.me.name, at }
				yield* update(id, (f) => ({ ...f, pages, versions: [version, ...f.versions], snapshots: { ...f.snapshots, [version.id]: pages } }))
				return version
			})),
			saveThreads: (id, threads) => roundTrip(update(id, (f) => ({ ...f, threads }))),
			saveSharing: (id, sharing) => roundTrip(update(id, (f) => ({ ...f, sharing }))),
			saveTokens: (id, tokens) => roundTrip(update(id, (f) => ({ ...f, ...tokens }))),
			settings: () => read(Ref.get(settings)),
			changeSettings: (change, at) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(made, (x) => x + 1)
				const current = yield* Ref.get(settings)
				const next = applySettingsChange(current, change, { me: current.me, fresh: `made-${n}`, at })
				if (next._tag === "Refused") return yield* Effect.fail(new SettingsRefused({ reason: next.reason }))
				yield* Ref.set(settings, next.settings)
			})),
			makeGrant: (request, at) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(made, (x) => x + 1)
				const id = `grant-made-${n}`
				const current = yield* Ref.get(settings)
				const next = applySettingsChange(current, { _tag: "Grant", id, request }, { me: current.me, fresh: id, at })
				if (next._tag === "Refused") return yield* Effect.fail(new SettingsRefused({ reason: next.reason }))
				yield* Ref.set(settings, next.settings)
				// the sample's token; a backend makes a random one and keeps only its digest
				return { grant: id, token: `dz_${n.toString(36).padStart(6, "0")}_q7Lm2Vx9` }
			})),
			addTrigger: (request, at) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(made, (x) => x + 1)
				const id = `trigger-made-${n}`
				const current = yield* Ref.get(settings)
				const next = applySettingsChange(current, { _tag: "AddTrigger", id, request }, { me: current.me, fresh: id, at })
				if (next._tag === "Refused") return yield* Effect.fail(new SettingsRefused({ reason: next.reason }))
				yield* Ref.set(settings, next.settings)
				// the sample's secret; a backend makes a random one and keeps only its digest
				return { trigger: id, secret: request._tag === "Hook" ? `whsec_${n.toString(36).padStart(6, "0")}Rt4Kp` : null }
			})),
		}
	}))
}

export const DesignLive = Design.sample
