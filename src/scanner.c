// The one decision Nox's grammar makes by looking ahead: whether a `*` or
// a `&` after an operand is postfix (`p*` dereferences, `x&` takes the
// address) or binary (multiplication, bit and). As in noxc/syntax/parser.py
// (`star_amp_reading`), the next token decides: postfix unless it starts an
// operand, and `.`, `[`, `*`, `&`, `?` always make it postfix (`p*.x`,
// `a&[..]`). `x*(...)` and `x*-y` read both ways in Nox (the type of `x`
// decides); here, without types, they are postfix when written without
// spaces around the `*` (`f*(1)`), binary otherwise (`a * (b + c)`).
#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <string.h>

enum TokenType { POSTFIX_STAR, POSTFIX_AMP, PREFIX_STAR, ERROR_SENTINEL };

void *tree_sitter_nox_external_scanner_create(void) { return NULL; }
void tree_sitter_nox_external_scanner_destroy(void *payload) { (void)payload; }
unsigned tree_sitter_nox_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload; (void)buffer;
    return 0;
}
void tree_sitter_nox_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload; (void)buffer; (void)length;
}

static bool is_space(int32_t c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f'; }
static bool is_word_start(int32_t c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'; }
static bool is_word(int32_t c) { return is_word_start(c) || (c >= '0' && c <= '9'); }

// keywords that begin an operand (parser.py OPERAND_KEYWORDS)
static const char *OPERAND_KEYWORDS[] = {
    "true", "false", "null", "undefined", "proc", "struct", "union", "namespace", "compl", "try", "align", NULL,
};
// the other keywords: what follows them is never an operand of a `*`
static const char *KEYWORDS[] = {
    "and", "break", "by", "continue", "defer", "do", "else", "export", "extern", "for", "if", "in", "mut",
    "noalias", "or", "orelse", "return", "static", "switch", "using", "volatile", "while", "with", NULL,
};

static bool listed(const char *word, const char **list) {
    for (int i = 0; list[i]; i++) {
        if (strcmp(word, list[i]) == 0) return true;
    }
    return false;
}

bool tree_sitter_nox_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    bool star = valid_symbols[POSTFIX_STAR], amp = valid_symbols[POSTFIX_AMP], prefix = valid_symbols[PREFIX_STAR];
    if (!star && !amp && !prefix) return false;
    if (valid_symbols[ERROR_SENTINEL]) return false;      // error recovery: every symbol is valid
    bool space_before = false;
    while (is_space(lexer->lookahead)) {
        space_before = true;
        lexer->advance(lexer, true);
    }
    int32_t op = lexer->lookahead;
    if (!((op == '*' && (star || prefix)) || (op == '&' && amp))) return false;
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    int32_t c = lexer->lookahead;
    if (c == '=') return false;                       // `*=`, `&=`: one token
    bool space_after = false;
    while (is_space(c)) {
        space_after = true;
        lexer->advance(lexer, false);
        c = lexer->lookahead;
    }
    if (op == '*' && prefix) {
        // the pointer type `*T`, where a type can start: alone, or where the
        // `*` could also follow an operand (`[3]*u8`, `proc() -> *T`), before
        // what starts a type
        if (!star || is_word_start(c) || c == '[' || c == '*' || c == '?' || c == '(') {
            lexer->result_symbol = PREFIX_STAR;
            return true;
        }
    }
    if (op == '*' && !star) return false;
    bool postfix;
    if ((c == '!' || c == '-') && op == '*') {
        // `p* != q`, `p* -= 1`, `p* -> T`: an operator follows
        lexer->advance(lexer, false);
        int32_t d = lexer->lookahead;
        if (c == '!' ? d == '=' : (d == '=' || d == '>')) postfix = true;
        else postfix = c == '-' && !space_before && !space_after;   // `p*-1`; `a * -b`, `a * !b` (no such thing)
    } else if (c == '!') {
        lexer->advance(lexer, false);
        postfix = lexer->lookahead == '=';                          // `x& != y`
    } else if (c == '.' || c == '[' || c == '*' || c == '&' || c == '?') {
        postfix = true;
    } else if (op == '*' && c == '(') {
        postfix = !space_before && !space_after;      // `f*(1)`; `a * (b)`
    } else if (is_word_start(c)) {
        char word[16];
        int n = 0;
        while (is_word(lexer->lookahead) && n < 15) {
            word[n++] = (char)lexer->lookahead;
            lexer->advance(lexer, false);
        }
        word[n] = 0;
        if (is_word(lexer->lookahead)) postfix = false;                       // a long name
        else if (n == 1 && word[0] == 'f' && lexer->lookahead == '"') postfix = false;   // f"..."
        else postfix = listed(word, KEYWORDS) && !listed(word, OPERAND_KEYWORDS);
    } else {
        // digits, quotes, `(`, `-`, `~`, `!`, `@`, a range: an operand follows (binary);
        // `)`, `]`, `}`, `,`, `;`, `=`, `:`, the end: nothing does (postfix)
        postfix = !((c >= '0' && c <= '9') || c == '"' || c == '\'' || c == '`' || c == '(' ||
                    c == '-' || c == '~' || c == '!' || c == '@');
    }
    if (!postfix) return false;
    lexer->result_symbol = op == '*' ? POSTFIX_STAR : POSTFIX_AMP;
    return true;
}
