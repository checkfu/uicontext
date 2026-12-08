import { Command, Component } from "effect/ui"
import { Effect } from "effect"
import { GetAnalytics } from "./GetAnalytics.ts"
import { GetDatabase } from "./GetDatabase.ts"
import { GetInbox } from "./GetInbox.ts"
import { GetNotify } from "./GetNotify.ts"
import { GetPage } from "./GetPage.ts"
import { GetVersions } from "./GetVersions.ts"
import { GetWorkspace } from "./GetWorkspace.ts"
import { ListTrash } from "./ListTrash.ts"

/** Asks for every read again: Try again after a failed load. */
export const ReloadDocs = Command.make("doc-workspace/ReloadDocs", {}, () =>
	Effect.as(Effect.all([GetWorkspace.invalidate(), GetPage.invalidate(), GetDatabase.invalidate(), ListTrash.invalidate(), GetInbox.invalidate(), GetVersions.invalidate(), GetAnalytics.invalidate(), GetNotify.invalidate()]), Component.noop))
