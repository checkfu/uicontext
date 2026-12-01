// The preview bundles load before hydration. Hydration removes the server-only attribute
// after adopting the preview nodes, so early clicks and typing cannot be lost.
export const prerenderedPreviewAttrs = { inert: import.meta.env.SSR ? "" : undefined }
