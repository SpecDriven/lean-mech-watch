/** The little of jsdom's API that the tests use (the package ships no types). */
declare module "jsdom" {
  export class JSDOM {
    constructor(html: string, options?: { readonly runScripts?: "outside-only" | "dangerously"; readonly url?: string })
    readonly window: Window & typeof globalThis
  }
}
