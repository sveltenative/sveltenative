# Svelte Native

Svelte Native lets you write Svelte components with HTML elements and CSS, and run them as native iOS and Android apps and on the web, from one codebase.

Svelte Native is in early development and not ready for use.

## How it works

- Svelte's custom renderer sends the component tree to a Rust core, which matches CSS selectors, computes styles, and lays out the tree with Taffy.
- Hermes runs the app's JavaScript on each device.
- UIKit and Android Views draw the HTML elements, and `@sveltenative/ui` provides native components for richer controls.

## License

MIT
