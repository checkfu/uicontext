import { Layer } from "effect"
import { CreditsLive } from "../services/Credits.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ChangeHandoff, GetHandoff, GetHandoffOptions } from "./Handoff.ts"

/** What the hand-off panel reads and writes, on either host. */
export const HandoffLayer = Layer.mergeAll(GetHandoffOptions.layer, GetHandoff.layer, ChangeHandoff.layer).pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))
