# Try Meloc

The web page of [Meloc](https://github.com/meloc-project/meloc), at <https://meloc-project.github.io>. It executes modules inside the browser: nothing that is written in it leaves the page.

- `index.html` and `main.js`: the page, and the calculator that hides the module.
- `highlight.js`: the colors of the editor.
- `modules/`: the examples. `#app=order-total` opens `modules/order-total.meloc` as a calculator.
- `meloc.wasm`: [`meloc-web`](https://github.com/meloc-project/meloc-interpreter/tree/main/crates/meloc-web), the interpreter for browsers.

To try it on your computer, run `python3 -m http.server` in this folder and open <http://localhost:8000>.

## Other projects

- [Bulma](https://bulma.io) 1.0.4, MIT License, Jeremy Thomas.
- [Alpine.js](https://alpinejs.dev) 3.17.5, MIT License, Caleb Porzio and contributors.
- Four icons of [Font Awesome Free](https://fontawesome.com) 7.3.1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Fonticons, Inc.
