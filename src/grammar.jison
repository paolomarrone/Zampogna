/*
    Copyright (C) 2021-2026 Orastron Srl

    Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is 
    hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

    THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE 
    INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE 
    FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM 
    LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, 
    ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

    Author: Paolo Marrone
*/

%parse-param file

%{
function location(file, pos) {
    if (pos.range)
        return { file: file, start: pos.range[0], end: pos.range[1] }
}
%}

%%

program             : program_stmts0
                        {{ 
                            $$ = {
                                name: 'PROGRAM',
                                stmts: $1
                            }; 
                            return $$; 
                        }}
                    ;

program_stmts0      : program_stmts0 definition
                        {{
                            $1.push($2)
                        }}
                    | program_stmts0 end
                    | program_stmts0 NEWLINE include
                        {{
                            $1.push($3)
                        }}
                    | include
                        {{
                            $$ = [$1]
                        }}
                    |
                        {{
                            $$ = []
                        }}
                    ;

definition          : assignment
                    | block_def
                    ;

include             : INCLUDE PATH
                        {{
                            $$ = {
                                name: 'INCLUDE',
                                path: $2.slice(1, -1),
                                local: $2[0] === '"',
                                line: @1.first_line
                            }
                        }}
                    ;

block_def           : ids_list1 ASSIGN id LPAREN exprs_list0 RPAREN LBRACE block_stmts1 RBRACE
                        {{
                            $$ = {
                                name: 'BLOCK_DEF',
                                id: $3,
                                inputs: $5,
                                outputs: $1,
                                body: $8
                            }
                        }}
                    ;

anonym_block_def    : ids_list1 ASSIGN LBRACE block_stmts1 RBRACE
                        {{
                            $$ = {
                                name:    'ANONYM_BLOCK_DEF',
                                loc:     location(file, @3),
                                id:      {name: 'ID', val: ''},
                                inputs:  [],
                                outputs: $1,
                                body:    $4
                            }
                        }}
                    ;

if_then_else        : ids_list1 ASSIGN IF LPAREN expr RPAREN mayend LBRACE block_stmts1 RBRACE mayend ELSE mayend LBRACE block_stmts1 RBRACE
                        {{
                            $$ = {
                                name:       'IF_THEN_ELSE',
                                loc:        location(file, @3),
                                condition:  $5,
                                outputs:    $1,
                                if: {
                                    name:       'ANONYM_BLOCK_DEF',
                                    id:         {name: 'ID', val: ''},
                                    inputs:     [],
                                    outputs:    $1,
                                    body:       $9
                                },
                                else: {
                                    name:       'ANONYM_BLOCK_DEF',
                                    id:         {name: 'ID', val: ''},
                                    inputs:     [],
                                    outputs:    $1,
                                    body:       $15
                                }
                            }
                        }}
                    ;

end                 : NEWLINE
                    | SEMICOLON
                    ;

mayend              : end mayend
                    |
                    ;

ids_list1           : id
                        {{
                            $$ = [$1]
                        }}
                    | INIT id
                        {{
                            $2.init = true
                            $2.loc = location(file, @$)
                            $$ = [$2]
                        }}
                    | id COMMA ids_list1
                        {{
                            $$ = [$1].concat($3)
                        }}
                    ;

block_stmts1        : block_stmts1 block_stmt
                        {{
                            $1.push($2)
                        }}
                    | block_stmts1 end
                    | block_stmt
                        {{
                            $$ = [$1]
                        }}
                    | end
                        {{
                            $$ = []
                        }}
                    ;

block_stmt          : definition end
                    | anonym_block_def end
                    | if_then_else end
                    ;

assignment          : ids_list1 ASSIGN expr
                        {{
                            $$ = {
                                name: 'ASSIGNMENT',
                                expr: $3,
                                outputs: $1
                            }
                        }}
                    ;

expr                : and_expr
                    | expr OR and_expr
                        {{
                            $$ = {
                                name: 'OR_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

and_expr            : equality_expr
                    | and_expr AND equality_expr
                        {{
                            $$ = {
                                name: 'AND_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

equality_expr       : relational_expr
                    | equality_expr EQUAL relational_expr
                        {{
                            $$ = {
                                name: 'EQUAL_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | equality_expr NOTEQUAL relational_expr
                        {{
                            $$ = {
                                name: 'NOTEQUAL_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

relational_expr     : additive_expr
                    | relational_expr LESS additive_expr
                        {{
                            $$ = {
                                name: 'LESS_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | relational_expr LESSEQUAL additive_expr
                        {{
                            $$ = {
                                name: 'LESSEQUAL_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | relational_expr GREATER additive_expr
                        {{
                            $$ = {
                                name: 'GREATER_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | relational_expr GREATEREQUAL additive_expr
                        {{
                            $$ = {
                                name: 'GREATEREQUAL_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

additive_expr       : multiplicative_expr
                    | additive_expr PLUS multiplicative_expr
                        {{
                            $$ = {
                                name: 'PLUS_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | additive_expr MINUS multiplicative_expr
                        {{
                            $$ = {
                                name: 'MINUS_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

multiplicative_expr : unary_expr
                    | multiplicative_expr TIMES unary_expr
                        {{
                            $$ = {
                                name: 'TIMES_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    | multiplicative_expr DIV unary_expr
                        {{
                            $$ = {
                                name: 'DIV_EXPR',
                                loc: location(file, @$),
                                args: [$1, $3]
                            }
                        }}
                    ;

unary_expr          : primary_expr
                    | MINUS primary_expr
                        {{
                            $$ = {
                                name: 'UMINUS_EXPR',
                                loc: location(file, @$),
                                args: [$2]
                            }
                        }}
                    | PLUS primary_expr
                        {{
                            $$ = $2
                        }}
                    | NOT primary_expr
                        {{
                            $$ = {
                                name: 'NOT_EXPR',
                                loc: location(file, @$),
                                args: [$2]
                            }
                        }}
                    ;

primary_expr        : number
                    | id
                    | SAMPLERATE
                        {{
                            $$ = {
                                name: 'SAMPLERATE',
                                loc: location(file, @$),
                                val: "fs"
                            }
                        }}
                    | LPAREN expr RPAREN
                        {{
                            $$ = $2
                        }}
                    | fb_call
                    ;

id                  : ID
                        {{ 
                            $$ = { name: 'ID', val: yytext, loc: location(file, @$) };
                        }}
                    ;

number              : NUMBER
                        {{ 
                            $$ = { name: 'NUMBER', val: parseFloat(yytext), loc: location(file, @$) };
                        }}
                    ;

fb_call             : id LPAREN exprs_list0 RPAREN
                        {{
                            $$ = {
                                name: 'CALL_EXPR',
                                loc: location(file, @$),
                                id: $1,
                                args: $3
                            }
                        }}
                    ;

exprs_list0         :
                        {{
                            $$ = []
                        }}
                    | exprs_list1
                    ;

exprs_list1         : expr
                        {{
                            $$ = [$1]
                        }}
                    | expr COMMA exprs_list1
                        {{ 
                            $$ = [$1].concat($3) 
                        }}
                    ;
