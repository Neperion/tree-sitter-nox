# tree-sitter-nox

A [tree-sitter](https://tree-sitter.github.io) grammar for Nox, for editors
that highlight, fold, indent and select with tree-sitter (Neovim, Helix,
Zed, Emacs). It follows the parser of the Nox compiler
([`compiler/parser.nox`](https://github.com/Neperion/nox/blob/main/compiler/parser.nox));
`src/scanner.c` makes the
one decision the parser makes by looking ahead (whether a `*` or `&` after
an operand is postfix, `p*.x`, `x&`, or binary, `a * b`).

- `grammar.js`: the grammar. `queries/`: highlights, folds and indents
  (capture names of nvim-treesitter, which Helix shares).
- `test/corpus/`: examples and their trees (`tree-sitter test`).

The generated parser (`src/parser.c`, about 15 MB) is not kept here; make
it with the tree-sitter CLI (`npm install -g tree-sitter-cli`, and a C
compiler):

```
tree-sitter generate
tree-sitter test
```

`python tools/tree_sitter_check.py PATH/TO/nox` parses every `.nox` file
of a checkout of [the Nox repository](https://github.com/Neperion/nox)
with it and lists those that have syntax errors (the files of
`tests/errors` and the like, wrong on purpose, are left out). Run it
after a change to the language, which is decided there.

## Neovim (nvim-treesitter)

```lua
vim.filetype.add({ extension = { nox = 'nox' } })
vim.api.nvim_create_autocmd('User', { pattern = 'TSUpdate', callback = function()
  require('nvim-treesitter.parsers').nox = {
    install_info = { path = '/path/to/tree-sitter-nox', generate = true, queries = 'queries' },
  }
end })
```

then `:TSInstall nox` (the `main` branch of nvim-treesitter; on the older
`master` branch, `get_parser_configs().nox = { install_info = { url = ...,
files = { 'src/parser.c', 'src/scanner.c' } } }` after `tree-sitter
generate`, and copy `queries/` to `queries/nox/` on the runtime path).

## Helix

In `languages.toml`:

```toml
[[language]]
name = "nox"
scope = "source.nox"
file-types = ["nox"]
comment-token = "//"
indent = { tab-width = 4, unit = "    " }
language-servers = ["nox"]

[[grammar]]
name = "nox"
source = { path = "/path/to/tree-sitter-nox" }

[language-server.nox]
command = "/path/to/nox/bin/nox"
args = ["lsp"]
```

then `tree-sitter generate` here, `hx --grammar build`, and copy
`queries/*.scm` to `~/.config/helix/runtime/queries/nox/`.

## Licence

MIT ([LICENSE](LICENSE)), like Nox.
