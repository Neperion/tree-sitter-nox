; Nox highlights for tree-sitter (capture names of nvim-treesitter / Helix).
; Later patterns win in Neovim; Helix takes the first: specific ones come first.

(comment) @comment

; ------------------------------------------------------------ declarations
(declaration name: (identifier) @function
  value: (proc_literal))
(declaration name: (member_expression member: (identifier) @function.method)
  value: (proc_literal))
(declaration name: (identifier) @function
  type: (proc_literal))
(declaration name: (identifier) @type
  value: [(struct_type) (union_type)])
(declaration name: (identifier) @module
  value: [(namespace_literal) (call_expression function: (identifier) @_import (#eq? @_import "import"))])

(parameter name: (identifier) @variable.parameter)
(field_declaration name: (_) @variable.member)
(variant_declaration name: (_) @constant)
(field_initializers field: (_) @variable.member)
(enum_literal (identifier) @constant)

; ALL_CAPS constants, PascalCase types
((identifier) @constant
  (#match? @constant "^[A-Z][A-Z0-9_]+$"))
((identifier) @type
  (#match? @type "^[A-Z][a-z0-9]+[A-Za-z0-9]*$"))

(call_expression function: (identifier) @function.call)
(call_expression function: (member_expression member: (identifier) @function.method.call))
(call_expression function: (dereference (identifier) @function.call))
((call_expression function: (identifier) @function.builtin)
  (#any-of? @function.builtin "import" "compile_error" "panic" "unreachable" "caller_location"))
(member_expression member: (identifier) @variable.member)

((identifier) @type.builtin
  (#match? @type.builtin "^([iu][0-9]+|f(16|32|64|80|128)|isize|usize|int|bool|char|str|type|Self|void|Never|c_char)$"))
((identifier) @variable.builtin
  (#any-of? @variable.builtin "self" "this"))
(primitive_type) @type.builtin

(label) @label
(quoted_identifier) @variable
(modifier) @keyword.modifier

; ------------------------------------------------------------ literals
(integer) @number
(float) @number.float
(boolean) @boolean
(null) @constant.builtin
(undefined) @constant.builtin
(character) @character
(string) @string
(raw_string) @string
(library_name) @string
(format_string) @string
(escape_sequence) @string.escape
(format_spec) @string.special
(interpolation ["{" "}"] @punctuation.special)

; ------------------------------------------------------------ keywords
["proc" "struct" "union" "namespace"] @keyword.type
["if" "else" "switch" "do"] @keyword.conditional
["for" "while" "in" "by"] @keyword.repeat
["return"] @keyword.return
["break" "continue" "defer" "try"] @keyword
["with" "using" "export"] @keyword.import
["and" "or" "orelse"] @keyword.operator
["extern" "static" "static.thread" "static.group" "mut" "noalias" "volatile" "align" "compl" "linksection"] @keyword.modifier

; ------------------------------------------------------------ operators
["=" "*=" "/=" "%=" "+=" "-=" "<<=" ">>=" "&=" "^=" "|=" "==" "!=" "<" ">" "<=" ">="
 "+" "-" "*" "/" "%" "&" "|" "^" "<<" ">>" "~" "!" "?" ".." "..=" "=>" "->"] @operator
["(" ")" "[" "]" "{" "}"] @punctuation.bracket
["," ";" ":" "."] @punctuation.delimiter
