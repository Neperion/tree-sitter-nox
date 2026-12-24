/**
 * Tree-sitter grammar for Nox, for editors that highlight, fold and select
 * with tree-sitter (Neovim, Helix, Zed, Emacs). It follows the parser of
 * the Nox compiler (compiler/parser.nox in github.com/Neperion/nox); where Nox decides by the token after an operand
 * (`p*` is a dereference before `.`, `)` or `;`, a multiplication before
 * an operand), the conflicts below let tree-sitter try both readings.
 *
 * Generate and test: `tree-sitter generate && tree-sitter test`;
 * `python tools/tree_sitter_check.py PATH/TO/nox` parses every .nox file of
 * a checkout of Nox and lists those with syntax errors.
 */

// Binding powers, loosest to tightest (grammar/operators.json of Nox)
const PREC = {
  assign: 1, control: 2, range: 3, or: 4, and: 5, bind: 6, compare: 7,
  bitor: 8, bitxor: 9, bitand: 10, shift: 11, add: 12, mul: 13, decl: 14,
  prefix: 15, postfix: 16,
};

const KEYWORDS = ['align', 'and', 'break', 'by', 'compl', 'continue', 'defer', 'do', 'else', 'export',
  'extern', 'false', 'for', 'if', 'in', 'linksection', 'mut', 'namespace', 'noalias', 'null', 'or', 'orelse',
  'proc', 'return', 'static', 'struct', 'switch', 'true', 'try', 'undefined', 'union', 'using', 'volatile',
  'while', 'with'];

const commaSep = (rule, sep = ',') => optional(seq(rule, repeat(seq(sep, rule)), optional(sep)));

module.exports = grammar({
  name: 'nox',

  extras: $ => [/[ \t\r\n\f]/, $.comment],

  // a `*` / `&` that is postfix (src/scanner.c decides, as the parser does)
  externals: $ => [$._postfix_star, $._postfix_amp, $._prefix_star, $._error_sentinel],

  word: $ => $.identifier,

  supertypes: $ => [$._expression, $._statement],

  conflicts: $ => [
    [$._unary, $.typed_literal],
    [$.using_statement, $.with_statement],
    [$.capture],
    [$._primary, $.proc_literal],
    [$.expression_statement, $.with_statement],
    [$._simple_statement, $.with_statement],
    [$.labeled_statement, $.continue_statement],
    [$.with_statement, $._primary],
    [$.labeled_statement, $._primary],
    // `T{...}` after an expression that a block follows (`if x {`, `-> T {`)
    [$._expression, $.typed_literal],
    [$.typed_literal, $.proc_literal],
    // `if`, `switch`, loops and blocks are statements and expressions
    [$._block_statement, $._primary],
    [$.expression_statement, $._primary],
    // `[N]T` (a type) or `[a]` (an array literal)
    [$.array_literal, $.array_type],
    [$._expression, $.array_type],
    [$.parameter, $._primary],
    [$.capture, $._primary],
    [$.declaration, $._primary],
    [$.range_expression],
    [$.return_statement],
    [$.continue_statement],
    [$.compl_type],
    [$.proc_literal],
  ],

  rules: {
    source_file: $ => optional($._statements),

    // ------------------------------------------------------------ statements
    // A `;` ends every statement but those that end with their own block;
    // the last statement of a block may leave it out.
    _statements: $ => choice(
      seq(repeat1(choice(seq($._simple_statement, ';'), $._block_statement)), optional($._simple_statement)),
      $._simple_statement,
    ),

    _statement: $ => choice($._simple_statement, $._block_statement),

    _simple_statement: $ => choice(
      $.declaration,
      $.assignment,
      $.expression_statement,
      $.defer_statement,
      alias($.labeled_defer, $.labeled_statement),
      $.using_statement,
    ),

    _block_statement: $ => choice(
      $.block,
      $.if_statement,
      $.while_statement,
      $.for_statement,
      $.switch_statement,
      $.with_statement,
      $.export_statement,
      alias($.defer_block, $.defer_statement),
      $.labeled_statement,
    ),

    labeled_statement: $ => seq(field('label', $.label), choice(
      $.block, $.if_statement, $.while_statement, $.for_statement, $.switch_statement,
      $.with_statement, alias($.defer_block, $.defer_statement))),

    expression_statement: $ => $._expression,

    declaration: $ => prec.right(PREC.decl, seq(
      repeat(choice(
        seq('extern', optional(field('library', $.library_name))),
        'static', alias(token(prec(1, /static\.thread/)), 'static.thread'),
        alias(token(prec(1, /static\.group/)), 'static.group'),
        'noalias')),
      field('name', $._postfix),
      ':',
      optional(field('type', $._type)),
      optional(seq('=', field('value', $._expression))),
    )),

    assignment: $ => prec.right(PREC.assign, seq(
      field('left', $._expression),
      field('operator', choice('=', '*=', '/=', '%=', '+=', '-=', '<<=', '>>=', '&=', '^=', '|=')),
      field('right', $._expression),
    )),

    return_statement: $ => seq('return', optional($._expression)),
    break_statement: $ => prec.right(seq('break', optional($.label))),
    continue_statement: $ => seq('continue', optional($.label), optional($._expression)),
    defer_statement: $ => seq('defer', $._simple_statement),
    defer_block: $ => prec(1, seq('defer', $.block)),
    using_statement: $ => seq('using', $._expression),
    library_name: _ => token(prec(1, /"[^"\n]*"/)),          // `extern "kernel32" f: proc(...)`
    labeled_defer: $ => seq(field('label', $.label), $.defer_statement),
    export_statement: $ => seq('export', '{', commaSep($._expression), '}'),

    block: $ => seq('{', optional($._statements), '}'),

    if_statement: $ => prec.right(seq(
      'if', field('condition', $._expression), field('consequence', $.block),
      optional(seq('else', field('alternative', choice($.block, $.if_statement)))),
    )),

    while_statement: $ => seq('while', field('condition', $._expression), field('body', $.block)),

    for_statement: $ => seq('for', commaSep1($, $.for_item), field('body', $.block)),

    for_item: $ => seq(
      field('capture', choice($.capture_tuple, seq(choice($.identifier, $.quoted_identifier), optional(seq(':', optional($._type)))))),
      'in', field('iterable', $._expression),
      optional(seq('by', field('step', $._expression))),
    ),

    capture_tuple: $ => seq('(', commaSep(choice($.capture_tuple, seq($.identifier, optional(seq(':', optional($._type)))))), ')'),

    switch_statement: $ => seq('switch', field('value', $._expression), '{', repeat($.switch_prong), '}'),

    switch_prong: $ => choice(
      seq('else', $.block),
      seq(
        commaSep1($, seq($._expression, optional(seq('=>', $.capture)))),
        'do', $.block,
      ),
    ),

    with_statement: $ => prec.right(seq('with',
      commaSep1($, choice(seq('using', $._expression), $.declaration, $._expression)),
      choice($._block_statement, $._simple_statement))),

    // ------------------------------------------------------------ expressions
    _expression: $ => choice(
      $.binary_expression,
      $.orelse_expression,
      $.bind_expression,
      $.range_expression,
      $.ternary_expression,
      $._unary,
    ),

    binary_expression: $ => {
      const table = [
        [PREC.or, 'or'], [PREC.and, 'and'],
        [PREC.compare, choice('==', '!=', '<', '>', '<=', '>=')],
        [PREC.bitor, '|'], [PREC.bitxor, '^'], [PREC.bitand, '&'],
        [PREC.shift, choice('<<', '>>')], [PREC.add, choice('+', '-')], [PREC.mul, choice('*', '/', '%')],
      ];
      return choice(...table.map(([p, op]) => prec.left(p, seq(
        field('left', $._expression), field('operator', op), field('right', $._expression)))));
    },

    orelse_expression: $ => prec.left(PREC.bitor, seq($._expression, 'orelse', $._expression)),

    bind_expression: $ => prec.left(PREC.bind, seq($._expression, '=>', field('capture', $.capture))),

    capture: $ => choice(
      seq($.identifier, ':', optional($._type)),
      $._unary,
    ),

    range_expression: $ => prec.left(PREC.range, choice(
      seq($._expression, choice('..', '..='), $._expression),
      seq($._expression, '..'),
      seq(choice('..', '..='), $._expression),
      '..',
    )),

    ternary_expression: $ => prec.right(PREC.control, seq(
      field('consequence', $._expression), 'if', field('condition', $._expression),
      'else', field('alternative', $._expression))),

    _unary: $ => choice(
      $.unary_expression,
      $.try_expression,
      $.pointer_type,
      $.optional_type,
      $.slice_type,
      $.array_type,
      $.many_pointer_type,
      $.compl_type,
      $.align_type,
      $.linksection_type,
      $._postfix,
    ),

    _type: $ => $._unary,

    unary_expression: $ => prec(PREC.prefix, seq(field('operator', choice('-', '~', '!')), $._unary)),
    try_expression: $ => prec(PREC.prefix, seq('try', $._unary)),
    pointer_type: $ => prec(PREC.prefix, seq(alias($._prefix_star, '*'), optional('mut'), optional('volatile'), $._unary)),
    optional_type: $ => prec(PREC.prefix, seq('?', $._unary)),
    slice_type: $ => prec(PREC.prefix, seq('[', ']', $._unary)),
    array_type: $ => prec(PREC.prefix, seq('[', choice('.', $._expression), ']', $._unary)),
    many_pointer_type: $ => prec(PREC.prefix, seq('[', alias($._prefix_star, '*'), optional('mut'), ']', optional('volatile'), $._unary)),
    compl_type: $ => prec(PREC.prefix, seq('compl', optional($._unary))),
    align_type: $ => prec(PREC.prefix, seq('align', '(', $._expression, ')', $._unary)),
    linksection_type: $ => prec(PREC.prefix, seq('linksection', '(', $._expression, ')', $._unary)),

    _postfix: $ => choice(
      $.call_expression,
      $.index_expression,
      $.member_expression,
      $.dereference,
      $.address_of,
      $.unwrap_expression,
      $.typed_literal,
      $._primary,
    ),

    call_expression: $ => prec(PREC.postfix, seq(
      field('function', $._postfix), field('arguments', $.arguments))),
    arguments: $ => seq('(', commaSep($._expression), ')'),

    index_expression: $ => prec(PREC.postfix, seq(
      $._postfix, '[', choice($._expression, '&', seq('mut', choice('&', alias($._postfix_amp, '&')))), ']')),

    member_expression: $ => prec(PREC.postfix, seq(
      field('object', $._postfix), '.', field('member', choice($._member_name, $.integer)))),

    dereference: $ => prec(PREC.postfix, seq($._postfix, alias($._postfix_star, '*'))),
    address_of: $ => prec(PREC.postfix, seq($._postfix, choice(
      alias($._postfix_amp, '&'), seq('mut', choice('&', alias($._postfix_amp, '&')))))),
    unwrap_expression: $ => prec(PREC.postfix, seq($._postfix, '?')),

    // no static precedence: after `if x`, `while x`, `-> T`, a `{` opens the block (GLR tries both)
    typed_literal: $ => prec.dynamic(-1, seq(field('type', $._postfix), optional('.'), $.field_initializers)),

    field_initializers: $ => seq('{', commaSep(choice(
      seq('.', field('field', $._member_name), '=', $._expression),
      $._expression)), '}'),

    // ------------------------------------------------------------ operands
    _primary: $ => choice(
      $.identifier,
      $.quoted_identifier,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.integer,
      $.float,
      $.string,
      $.raw_string,
      $.character,
      $.format_string,
      $.boolean,
      $.null,
      $.undefined,
      $.enum_literal,
      $.anonymous_literal,
      $.parenthesized_expression,
      $.tuple_literal,
      $.array_literal,
      $.proc_literal,
      $.struct_type,
      $.union_type,
      $.namespace_literal,
      alias('namespace', $.primitive_type),
      $.if_statement,
      $.switch_statement,
      $.while_statement,
      $.for_statement,
      $.block,
      $.labeled_statement,
    ),

    enum_literal: $ => seq('.', $._member_name),
    anonymous_literal: $ => seq('.', $.field_initializers),
    parenthesized_expression: $ => seq('(', $._expression, ')'),
    tuple_literal: $ => choice(seq('(', ')'), seq('(', $._tuple_item, ',', commaSep($._tuple_item), ')')),
    // `(kind:, end:) = f()`, `.pair => (a:, b:) do`: the parts declare names
    _tuple_item: $ => choice($._expression, alias($.tuple_declaration, $.declaration)),
    tuple_declaration: $ => seq(field('name', $.identifier), ':', optional(field('type', $._type))),
    array_literal: $ => seq('[', commaSep($._expression), ']'),

    proc_literal: $ => prec.right(seq(
      'proc',
      repeat(seq('.', choice(
        alias(choice('inline', 'noinline', 'suspending', 'vertex', 'fragment'), $.modifier),
        seq(alias('kernel', $.modifier), '(', commaSep($._expression), ')'),       // the workgroup's size
        seq(alias(choice('callconv', 'linksection'), $.modifier), '(', $._expression, ')')))),
      field('parameters', $.parameters),
      optional(choice(
        seq('->', field('return_type', $._type), optional(field('body', $.block))),
        seq('->', field('body', $.block)),
        field('body', $.block))),
    )),

    parameters: $ => seq('(', commaSep(choice($.parameter, alias('..', $.variadic))), ')'),

    parameter: $ => choice(
      seq(optional('noalias'), field('name', choice($.identifier, $.quoted_identifier)), ':', optional(field('type', $._type)),
        optional(seq('=', field('default', $._expression)))),
      field('type', $._type),
    ),

    struct_type: $ => choice(
      seq('struct', '.', alias('opaque', $.modifier)),          // no fields: only pointers to it
      seq('struct', optional($._type_modifier), optional($._ones_clear), '{', commaSep($.field_declaration, choice(',', ';')), '}')),
    // `struct.packed.ones_clear(0x1F)`: a register's bits a write of 1 clears
    _ones_clear: $ => seq('.', alias('ones_clear', $.modifier), '(', $._expression, ')'),
    union_type: $ => seq('union', optional($._type_modifier), '{', commaSep($.variant_declaration, choice(',', ';')), '}'),
    _type_modifier: $ => seq('.', alias(choice('packed', 'ordered', 'raw', 'tag', 'open'), $.modifier),
      optional(seq('(', commaSep($._expression), ')'))),

    field_declaration: $ => seq(optional('using'), field('name', $._field_name), ':', field('type', $._type),
      optional(seq('=', field('default', $._expression)))),
    variant_declaration: $ => choice(
      seq(field('name', $._field_name), optional(seq(':', optional(field('type', $._type)))),
        optional(seq('=', field('value', $._expression)))),
      seq('using', field('name', $._field_name), ':', field('type', $._type))),        // (of a `union.raw`)
    _field_name: $ => choice($.identifier, $.quoted_identifier),

    namespace_literal: $ => prec(1, seq('namespace', '{', optional($._statements), '}')),

    // after a `.`, keywords are names too (`T.is.union()`, `.struct`)
    _member_name: $ => choice($.identifier, $.quoted_identifier, alias(choice(...KEYWORDS), $.identifier)),

    // ------------------------------------------------------------ tokens
    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,
    quoted_identifier: _ => /@"(?:[^"\\\n]|\\.)*"/,
    label: _ => token(choice(/@[A-Za-z0-9_]+/, /@@"(?:[^"\\\n]|\\.)*"/)),

    integer: _ => token(choice(
      /0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*/, /0b[01](?:_?[01])*/, /0o[0-7](?:_?[0-7])*/, /[0-9](?:_?[0-9])*/)),
    float: _ => token(choice(
      /0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*(?:\.[0-9A-Fa-f](?:_?[0-9A-Fa-f])*)?[Pp][+-]?[0-9]+/,
      /0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*\.[0-9A-Fa-f](?:_?[0-9A-Fa-f])*/,
      /[0-9](?:_?[0-9])*(?:\.[0-9](?:_?[0-9])*)?[Ee][+-]?[0-9]+/,
      /[0-9](?:_?[0-9])*\.[0-9](?:_?[0-9])*/)),

    string: $ => seq('"', repeat(choice($.string_content, $.escape_sequence)), token.immediate('"')),
    string_content: _ => token.immediate(prec(1, /[^"\\\n]+/)),
    escape_sequence: _ => token.immediate(/\\(?:[nrt\\'"{}0]|x[0-9A-Fa-f]{2}|u\{[0-9A-Fa-f]{1,6}\})/),
    raw_string: _ => /`(?:[^`]|``)*`/,
    character: _ => /'(?:[^'\\\n]|\\.)*'/,

    format_string: $ => seq('f"', repeat(choice(
      alias($.format_content, $.string_content), $.escape_sequence, $.interpolation)), token.immediate('"')),
    format_content: _ => token.immediate(prec(1, /[^"\\{\n]+/)),
    interpolation: $ => seq(token.immediate('{'), $._expression, optional('='), optional($.format_spec), '}'),
    format_spec: _ => /#[^}"\n]*/,

    boolean: _ => choice('true', 'false'),
    null: _ => 'null',
    undefined: _ => 'undefined',

    comment: _ => token(seq('//', /[^\n]*/)),
  },
});

function commaSep1($, rule) {
  return seq(rule, repeat(seq(',', rule)), optional(','));
}
