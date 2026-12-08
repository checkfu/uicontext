// The app's entry: mounts the first screen on every surface, without React. Point package.json's
// "main" here, and swap Starter for your own root as the app grows. The polyfills come first.
import "./src/ui/uicontext/components/native/polyfills.ts"
import * as NativeApp from "@effect/ui-native/NativeApp"
import { Starter } from "./src/ui/uicontext/components/native/Starter.ts"

NativeApp.register(NativeApp.mount(Starter, {}))
