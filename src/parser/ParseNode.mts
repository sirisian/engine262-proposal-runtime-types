import type { ArrowInfo } from './Scope.mts';
import type { Character, UnicodeCharacter } from '#self';

export interface Position {
  /** 1-based */
  readonly line: number;
  readonly column: number;
}

export interface Location {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly start: Position;
  readonly end: Position;
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace ParseNode {
  /**
   * proposal-runtime-types: parts of the statement that OWNS a decorated block -
   * an `if`'s condition, a `for`'s initializer, condition and update. The block
   * node cannot reach them, and its reflection needs them.
   */
  export interface BlockParts {
    readonly condition?: BaseParseNode;
    readonly initializer?: BaseParseNode;
    readonly update?: BaseParseNode;
    /**
     * proposal-runtime-types #sec-reflection-shape-block: the binding a
     * `for`-`in` or `for`-`of` head introduces. A ForOfBlock reflection that
     * cannot say what it binds has lost what distinguishes it from a bare block.
     */
    readonly binding?: BaseParseNode;
    /**
     * proposal-runtime-types #sec-reflection-shape-block, the MatchArmBlock
     * fields: the `match`'s argument, the clause's pattern (absent for a
     * `default`), its guard (absent where unguarded), and its position among
     * its siblings.
     */
    readonly subject?: BaseParseNode;
    readonly pattern?: BaseParseNode;
    readonly guard?: BaseParseNode;
    readonly index?: number;
  }

  export interface BaseParseNode {
    // NOTE: while we could use `string` here, by limiting `type` to only those types defined in the `ParseNode`
    //       union we can ensure that new subtypes of `BaseParseNode` are correctly added to the union.
    readonly type: ParseNode['type'];
    readonly location: Location;
    readonly strict: boolean;
    readonly sourceText: string;
    readonly parent: ParseNode | undefined;
  }

  // A.1 Lexical Grammar
  // https://tc39.es/ecma262/#sec-lexical-grammar

  // PrivateIdentifier ::
  //   `#` IdentifierName
  export interface PrivateIdentifier extends BaseParseNode {
    readonly type: 'PrivateIdentifier';
    readonly name: string;
  }

  // IdentifierName ::
  //   IdentifierStart
  //   IdentifierName IdentifierPart
  export interface IdentifierName extends BaseParseNode {
    readonly type: 'IdentifierName';
    readonly name: string;
  }

  // NullLiteral ::
  //   `null`
  export interface NullLiteral extends BaseParseNode {
    readonly type: 'NullLiteral';
  }

  // BooleanLiteral ::
  //   `true`
  //   `false`
  export interface BooleanLiteral extends BaseParseNode {
    readonly type: 'BooleanLiteral';
    readonly value: boolean;
  }

  // NumericLiteral ::
  //   DecimalLiteral
  //   DecimalBigIntegerLiteral
  //   NonDecimalIntegerLiteral
  //   NonDecimalIntegerLiteral BigIntLiteralSuffix
  //   LegacyOctalIntegerLiteral
  export interface NumericLiteral extends BaseParseNode {
    readonly type: 'NumericLiteral';
    readonly value: number | bigint;
    /**
     * proposal-runtime-types: the literal's SOURCE TEXT, retained because
     * [[value]] has already lost information by the time anything can consult a
     * contextual type. `9007199254740993` is the double ...992 the moment the
     * lexer produces it, and #sec-literalvalueintype converts from "the
     * mathematical value denoted by the literal", which is exact. The text is
     * the only place that value still exists.
     */
    readonly SourceText?: string;
    /**
     * proposal-runtime-types #sec-imaginary-literals: set where the literal
     * carried the `i` suffix. [[value]] is then the magnitude on the imaginary
     * axis rather than a real value, so `4i` denotes `complex(0, 4)`.
     */
    readonly Imaginary?: boolean;
  }

  // StringLiteral ::
  //   `"` DoubleStringCharacters? `"`
  //   `'` SingleStringCharacters? `'`
  export interface StringLiteral extends BaseParseNode {
    readonly type: 'StringLiteral';
    readonly value: string;
  }

  // RegularExpressionLiteral ::
  //   `/` RegularExpressionBody `/` RegularExpressionFlags
  export interface RegularExpressionLiteral extends BaseParseNode {
    readonly type: 'RegularExpressionLiteral';
    readonly RegularExpressionBody: string;
    readonly RegularExpressionFlags: string;
  }

  // A.2 Expressions
  // https://tc39.es/ecma262/#sec-expressions

  // IdentifierReference :
  //   Identifier
  //   [~Yield] `yield`
  //   [~Await] `await`
  //
  // Identifier :
  //   IdentifierName but not ReservedWord
  export interface IdentifierReference extends BaseParseNode {
    readonly type: 'IdentifierReference';
    readonly escaped: boolean;
    readonly name: string;
  }

  // BindingIdentifier :
  //   Identifier
  //   [~Yield] `yield`
  //   [~Await] `await`
  //
  // Identifier :
  //   IdentifierName but not ReservedWord
  export interface BindingIdentifier extends BaseParseNode {
    readonly type: 'BindingIdentifier';
    readonly name: string;
  }

  // LabelIdentifier :
  //   Identifier
  //   [~Yield] `yield`
  //   [~Await] `await`
  //
  // Identifier :
  //   IdentifierName but not ReservedWord
  export interface LabelIdentifier extends BaseParseNode {
    readonly type: 'LabelIdentifier';
    readonly name: string;
  }

  // PrimaryExpression :
  //   `this`
  //   IdentifierReference
  //   Literal
  //   ArrayLiteral
  //   ObjectLiteral
  //   FunctionExpression
  //   ClassExpression
  //   GeneratorExpression
  //   AsyncFunctionExpression
  //   AsyncGeneratorExpression
  //   RegularExpressionLiteral
  //   TemplateLiteral
  //   CoverParenthesizedExpressionAndArrowParameterList
  export type PrimaryExpression =
    | ContractReturn
    | ThisExpression
    | IdentifierReference
    | Literal
    | ArrayLiteral
    | ObjectLiteral
    | FunctionExpression
    | ClassExpression
    | GeneratorExpression
    | AsyncFunctionExpression
    | AsyncGeneratorExpression
    | RegularExpressionLiteral
    | TemplateLiteral
    | CoverParenthesizedExpressionAndArrowParameterList
    | ParenthesizedExpression
    | DoExpression
    | TopicReference;

  // PrimaryExpression (partial) :
  //   `this`
  export interface ThisExpression extends BaseParseNode {
    readonly type: 'ThisExpression';
  }

  // CoverParenthesizedExpressionAndArrowParameterList :
  //   `(` Expression `)`
  //   `(` Expression `,` `)`
  //   `(` `)`
  //   `(` `...` BindingIdentifier `)`
  //   `(` `...` BindingPattern `)`
  //   `(` Expression `,` `...` BindingIdentifier `)`
  //   `(` Expression `.` `...` BindingPattern `)`
  export interface CoverParenthesizedExpressionAndArrowParameterList extends BaseParseNode {
    readonly type: 'CoverParenthesizedExpressionAndArrowParameterList';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly Arguments: readonly (ArgumentListElement | BindingRestElement | BindingElementLike)[];
    readonly arrowInfo?: ArrowInfo;
  }

  // CoverParenthesizedExpressionAndArrowParameterList (partial) :
  //   `(` Expression `)`
  //
  // ParenthesizedExpression (refined) :
  //   `(` Expression `)`
  export interface ParenthesizedExpression extends BaseParseNode {
    readonly type: 'ParenthesizedExpression';
    readonly Expression: Expression;
  }

  // Literal :
  //   NullLiteral
  //   BooleanLiteral
  //   NumericLiteral
  //   StringLiteral
  export type Literal =
    | NullLiteral
    | BooleanLiteral
    | NumericLiteral
    | StringLiteral;

  // ArrayLiteral :
  //   `[` `]`
  //   `[` Elision `]`
  //   `[` ElementList `]`
  //   `[` ElementList `,` `]`
  //   `[` ElementList `,` Elision `]`
  export interface ArrayLiteral extends BaseParseNode {
    readonly type: 'ArrayLiteral';
    readonly ElementList: ElementList;
    readonly hasTrailingComma: boolean;
    /** #sec-type-annotations: the type after a pattern that the literal covers, among the parameters of an arrow function. */
    readonly TypeAnnotation?: TypeAnnotation;
  }

  // ElementList :
  //   Elision? AssignmentExpression
  //   Elision? SpreadElement
  //   ElementList `,` Elision? AssignmentExpression
  //   ElementList `,` Elision? SpreadElement
  export type ElementList = readonly ElementListElement[];

  // NON-SPEC
  export type ElementListElement =
    | AssignmentExpressionOrHigher
    | SpreadElement
    | Elision;

  // Elision :
  //   `,`
  //   Elision `,`
  export interface Elision extends BaseParseNode {
    readonly type: 'Elision';
  }

  // SpreadElement :
  // `...` AssignmentExpression
  export interface SpreadElement extends BaseParseNode {
    readonly type: 'SpreadElement';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // ObjectLiteral :
  //   `{` `}`
  //   `{` PropertyDefinitionList `}`
  //   `{` PropertyDefinitionList `,` `}`
  export interface ObjectLiteral extends BaseParseNode {
    readonly type: 'ObjectLiteral';
    /** proposal-runtime-types (decorators.md): `@f { a: 1 }` */
    readonly Decorators?: readonly Decorator[] | null;
    readonly PropertyDefinitionList: PropertyDefinitionList;
    /** The same, for an object pattern. */
    readonly TypeAnnotation?: TypeAnnotation;
  }

  // PropertyDefinitionList :
  //   PropertyDefinition
  //   PropertyDefinitionList `,` PropertyDefinition
  export type PropertyDefinitionList = readonly PropertyDefinitionLike[];

  // PropertyDefinition :
  //   IdentifierReference
  //   CoverInitializedName
  //   PropertyName `:` AssignmentExpression
  //   MethodDefinition
  //   `...` AssignmentExpression
  export type PropertyDefinitionLike =
    | IdentifierReference
    | CoverInitializedName
    | PropertyDefinition
    | MethodDefinitionLike;

  // PropertyDefinition (partial) :
  //   PropertyName `:` AssignmentExpression
  //   `...` AssignmentExpression
  export interface PropertyDefinition extends BaseParseNode {
    readonly type: 'PropertyDefinition';
    readonly PropertyName: PropertyNameLike | null;
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
    // proposal-runtime-types: present for the typed own property form,
    // `{ (a: uint8): 1 }`, which declares the property's type at creation.
    readonly TypeAnnotation?: TypeAnnotation;
  }

  // PropertyName :
  //   LiteralPropertyName
  //   ComputedPropertyName
  //
  // LiteralPropertyName :
  //   IdentifierName
  //   StringLiteral
  //   NumericLiteral
  //
  // ComputedPropertyName :
  //   `[` AssignmentExpression `]`
  export type PropertyNameLike =
    | PropertyName
    | StringLiteral
    | NumericLiteral
    | IdentifierName;

  // PropertyName (partial) :
  //   ComputedPropertyName
  //
  // ComputedPropertyName :
  //   `[` AssignmentExpression `]`
  export interface PropertyName extends BaseParseNode {
    readonly type: 'PropertyName';
    readonly ComputedPropertyName: AssignmentExpressionOrHigher;
  }

  // CoverInitializedName :
  //   IdentifierReference Initializer
  export interface CoverInitializedName extends BaseParseNode {
    readonly type: 'CoverInitializedName';
    readonly IdentifierReference: IdentifierReference;
    readonly Initializer: Initializer | null;
  }

  // Initializer :
  //   `=` AssignmentExpression
  export type Initializer = AssignmentExpressionOrHigher;

  // TemplateLiteral :
  //   NoSubstitutionTemplate
  //   SubstitutionTemplate
  //
  // SubstitutionTemplate :
  //   TemplateHead Expression TemplateSpans
  //
  // TemplateSpans :
  //   TemplateTail
  //   TemplateMiddleList TemplateTail
  //
  // TemplateMiddleList :
  //   TemplateMiddle Expression
  //   TemplateMiddleList TemplateMiddle Expression
  export interface TemplateLiteral extends BaseParseNode {
    readonly type: 'TemplateLiteral';
    readonly TemplateSpanList: readonly string[];
    readonly ExpressionList: readonly Expression[];
  }

  // MemberExpression :
  //   PrimaryExpression
  //   MemberExpression `[` Expression `]`
  //   MemberExpression `.` IdentifierName
  //   MemberExpression TemplateLiteral
  //   SuperProperty
  //   MetaProperty
  //   `new` MemberExpression Arguments
  //   MemberExpression `.` PrivateIdentifier
  export type MemberExpressionOrHigher =
    | PrimaryExpression
    | MemberExpression
    | SuperProperty
    | MetaProperty
    // proposal-runtime-types
    | TypeArgumentsExpression
    | NewExpression;

  // MemberExpression :
  //   MemberExpression `[` Expression `]`
  //   MemberExpression `.` IdentifierName
  //   MemberExpression `.` PrivateIdentifier
  export interface MemberExpression extends BaseParseNode {
    readonly type: 'MemberExpression';

    /// MemberExpression : MemberExpression `[` Expression `]`
    // readonly MemberExpression: LeftHandSideExpression; // NOTE: Should be MemberExpressionOrHigher
    // readonly Expression: Expression | null;

    /// MemberExpression : MemberExpression `.` IdentifierName
    // readonly MemberExpression: LeftHandSideExpression; // NOTE: Should be MemberExpressionOrHigher
    // readonly IdentifierName: IdentifierName | null;

    /// MemberExpression : MemberExpression `.` PrivateIdentifier
    // readonly MemberExpression: LeftHandSideExpression; // NOTE: Should be MemberExpressionOrHigher
    // readonly PrivateIdentifier: PrivateIdentifier | null;

    readonly MemberExpression: LeftHandSideExpression; // NOTE: Should be MemberExpressionOrHigher
    readonly Expression: Expression | null;
    readonly IdentifierName: IdentifierName | null;
    readonly PrivateIdentifier: PrivateIdentifier | null;
    readonly LocationPath?: boolean;
  }

  // SuperProperty :
  //   super `[` Expression `]`
  //   super `.` IdentifierName
  export interface SuperProperty extends BaseParseNode {
    readonly type: 'SuperProperty';

    /// SuperProperty : super `[` Expression `]`
    // readonly Expression: Expression | null;

    /// SuperProperty : super `.` IdentifierName
    // readonly IdentifierName: IdentifierName | null;

    readonly Expression: Expression | null;
    readonly IdentifierName: IdentifierName | null;
  }

  // MetaProperty :
  //   NewTarget
  //   ImportMeta
  export type MetaProperty =
    | NewTarget
    | ImportMeta;

  // NewTarget :
  //   `new` `.` `target`
  export interface NewTarget extends BaseParseNode {
    readonly type: 'NewTarget';
  }

  // ImportMeta :
  //   `import` `.` `meta`
  export interface ImportMeta extends BaseParseNode {
    readonly type: 'ImportMeta';
  }

  // NewExpression :
  //   MemberExpression
  //   `new` NewExpression
  export type NewExpressionOrHigher =
    | MemberExpressionOrHigher
    | NewExpression;

  // NewExpression (partial) :
  //   `new` NewExpression
  //
  // MemberExpression (partial) :
  //   `new` MemberExpression Arguments
  /**
   * proposal-runtime-types sec-type-arguments-and-placement-new-in-expression-position: `new` `.` Arguments - TARGET-TYPED
   * CONSTRUCTION, constructing the type its position requires. Told from
   * `new.target` by the token after the dot.
   */
  export interface TargetTypedNew extends BaseParseNode {
    readonly type: 'TargetTypedNew';
    readonly Arguments: Arguments;
  }

  export interface NewExpression extends BaseParseNode {
    readonly type: 'NewExpression';

    // proposal-runtime-types placement form
    readonly PlacementArguments?: readonly AssignmentExpressionOrHigher[] | null;
    // NOTE: Should be NewExpressionOrHigher | MemberExpressionOrHigher
    readonly MemberExpression: LeftHandSideExpression;
    readonly Arguments: Arguments | null;
  }

  // CallExpression :
  //   CoverCallExpressionAndAsyncArrowHead
  //   SuperCall
  //   ImportCall
  //   CallExpression Arguments
  //   CallExpression `[` Expression `]`
  //   CallExpression `.` IdentifierName
  //   CallExpression TemplateLiteral
  //   CallExpression `.` PrivateIdentifier
  export type CallExpressionOrHigher =
    // CoverCallExpressionAndAsyncArrowHead
    | SuperCall
    | ImportCall
    | CallExpression
    | MemberExpression
    | TaggedTemplateExpression
    // proposal-runtime-types
    | TypeArgumentsExpression;

  // CallExpression (partial) :
  //   CoverCallExpressionAndAsyncArrowHead
  //   CallExpression Arguments
  //
  // CallMemberExpression (refined) :
  //   MemberExpression Arguments
  export interface CallExpression extends BaseParseNode {
    readonly type: 'CallExpression';
    readonly CallExpression: CallExpressionOrHigher | MemberExpressionOrHigher;
    readonly Arguments: Arguments;
    // proposal-runtime-types #sec-location-consuming-contexts: set when this
    // call occupies a position that consumes a LOCATION rather than a value -
    // the operand of `++`/`--`, or the operand of a `ref` argument. A call so
    // marked does not decay its returned reference at the call boundary, which
    // is what lets `first(a)++` write through to the element.
    LocationConsuming?: boolean;
    // NON-SPEC
    readonly arrowInfo?: ArrowInfo;
  }

  // CallExpression (partial) :
  //   CallExpression TemplateLiteral
  //
  // MemberExpression (partial) :
  //   MemberExpression TemplateLiteral
  export interface TaggedTemplateExpression extends BaseParseNode {
    readonly type: 'TaggedTemplateExpression';
    readonly MemberExpression: CallExpressionOrHigher | MemberExpressionOrHigher;
    readonly TemplateLiteral: TemplateLiteral;
    // NON-SPEC
    readonly arrowInfo?: ArrowInfo;
  }

  // SuperCall :
  //   `super` Arguments
  export interface SuperCall extends BaseParseNode {
    readonly type: 'SuperCall';
    readonly Arguments: Arguments;
  }

  // ImportCall :
  //   `import` `(` AssignmentExpression `,`? `)`
  //   `import` `(` AssignmentExpression `,` AssignmentExpression `,`? `)`
  //   `import` `.` `source` `(` AssignmentExpression `,`? `)`
  //   `import` `.` `source` `(` AssignmentExpression `,` AssignmentExpression `,`? `)`
  export interface ImportCall extends BaseParseNode {
    readonly type: 'ImportCall';
    readonly Phase: 'source' | 'defer' | 'evaluation';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
    readonly OptionsExpression?: AssignmentExpressionOrHigher;
  }

  // Arguments :
  //   `(` `)`
  //   `(` ArgumentList `)`
  //   `(` ArgumentList `,` `)`
  //
  // ArgumentList :
  //   AssignmentExpression
  //   `...` AssignmentExpression
  //   ArgumentList `,` AssignmentExpression
  //   ArgumentList `,` `...` AssignmentExpression
  export type Arguments = readonly ArgumentListElement[] & { readonly location: Location };

  // NON-SPEC
  export type ArgumentListElement =
    | AssignmentExpressionOrHigher
    | AssignmentRestElement
    | NamedArgument
    // proposal-runtime-types (references extension): a `ref` argument
    | RefExpression;

  // OptionalExpression :
  //   MemberExpression OptionalChain
  //   CallExpression OptionalChain
  //   OptionalExpression OptionalChain
  export interface OptionalExpression extends BaseParseNode {
    readonly type: 'OptionalExpression';
    // NOTE: The following doesn't match how this is handled in other nodes.
    readonly MemberExpression: MemberExpressionOrHigher | CallExpressionOrHigher | OptionalExpression;
    readonly OptionalChain: OptionalChain;
  }

  // OptionalChain :
  //   `?.` Arguments
  //   `?.` `[` Expression `]`
  //   `?.` IdentifierName
  //   `?.` PrivateIdentifier
  //   OptionalChain `?.` Arguments
  //   OptionalChain `?.` `[` Expression `]`
  //   OptionalChain `?.` IdentifierName
  //   OptionalChain `?.` PrivateIdentifier
  export interface OptionalChain extends BaseParseNode {
    readonly type: 'OptionalChain';

    /// OptionalChain : `?.` Arguments
    // readonly Arguments?: Arguments;

    /// OptionalChain : `?.` `[` Expression `]`
    // readonly Expression?: Expression;

    /// OptionalChain : `?.` IdentifierName
    // readonly IdentifierName?: IdentifierName;

    /// OptionalChain : `?.` PrivateIdentifier
    // readonly PrivateIdentifier?: PrivateIdentifier;

    /// OptionalChain : OptionalChain `?.` Arguments
    // readonly OptionalChain: OptionalChain | null;
    // readonly Arguments?: Arguments;

    /// OptionalChain : OptionalChain `?.` `[` Expression `]`
    // readonly OptionalChain: OptionalChain | null;
    // readonly Expression?: Expression;

    /// OptionalChain : OptionalChain `?.` IdentifierName
    // readonly OptionalChain: OptionalChain | null;
    // readonly IdentifierName?: IdentifierName;

    /// OptionalChain : OptionalChain `?.` PrivateIdentifier
    // readonly OptionalChain: OptionalChain | null;
    // readonly PrivateIdentifier?: PrivateIdentifier;

    readonly OptionalChain: OptionalChain | null;
    readonly Arguments?: Arguments;
    readonly Expression?: Expression;
    readonly IdentifierName?: IdentifierName;
    readonly PrivateIdentifier?: PrivateIdentifier;
  }

  // LeftHandSideExpression :
  //   NewExpression
  //   CallExpression
  //   OptionalExpression
  export type LeftHandSideExpression =
    | NewExpressionOrHigher
    | CallExpressionOrHigher
    | OptionalExpression;

  // UpdateExpression :
  //   LeftHandSideExpression
  //   LeftHandSideExpression [no LineTerminator here] `++`
  //   LeftHandSideExpression [no LineTerminator here] `--`
  //   `++` UnaryExpression
  //   `--` UnaryExpression
  export type UpdateExpressionOrHigher =
    | LeftHandSideExpression
    | UpdateExpression;

  // UpdateExpression (partial) :
  //   LeftHandSideExpression [no LineTerminator here] `++`
  //   LeftHandSideExpression [no LineTerminator here] `--`
  //   `++` UnaryExpression
  //   `--` UnaryExpression
  export interface UpdateExpression extends BaseParseNode {
    readonly type: 'UpdateExpression';

    /// UpdateExpression :
    ///   LeftHandSideExpression [no LineTerminator here] `++`
    ///   LeftHandSideExpression [no LineTerminator here] `--`
    // readonly LeftHandSideExpression: LeftHandSideExpression | null;
    // readonly operator: '++' | '--';

    /// UpdateExpression :
    ///   `++` UnaryExpression
    ///   `--` UnaryExpression
    // readonly operator: '++' | '--';
    // readonly UnaryExpression: UnaryExpressionOrHigher | null;

    readonly operator: '++' | '--';
    readonly LeftHandSideExpression: LeftHandSideExpression | null;
    readonly UnaryExpression: UnaryExpressionOrHigher | null;
  }

  // UnaryExpression :
  //   UpdateExpression
  //   `delete` UnaryExpression
  //   `void` UnaryExpression
  //   `typeof` UnaryExpression
  //   `+` UnaryExpression
  //   `-` UnaryExpression
  //   `~` UnaryExpression
  //   `!` UnaryExpression
  //   [+Await] AwaitExpression
  export type UnaryExpressionOrHigher =
    | UpdateExpressionOrHigher
    | UnaryExpression
    | AwaitExpression
    // proposal-runtime-types
    | TypeOperatorExpression;

  // UnaryExpression (partial) :
  //   `delete` UnaryExpression
  //   `void` UnaryExpression
  //   `typeof` UnaryExpression
  //   `+` UnaryExpression
  //   `-` UnaryExpression
  //   `~` UnaryExpression
  //   `!` UnaryExpression
  export interface UnaryExpression extends BaseParseNode {
    readonly type: 'UnaryExpression';
    readonly operator: 'delete' | 'void' | 'typeof' | '+' | '-' | '~' | '!';
    readonly UnaryExpression: UnaryExpressionOrHigher;
  }

  // proposal-runtime-types (references extension):
  // RefExpression : `ref` LeftHandSideExpression
  // A `ref` argument or `ref` return operand: evaluates its operand to a
  // Reference (a variable, a property, or an array element) and yields a
  // reference value, a borrow of that storage location.
  export interface RefExpression extends BaseParseNode {
    readonly type: 'RefExpression';
    readonly Expression: LeftHandSideExpression;
  }

  // ExponentiationExpression :
  //   UnaryExpression
  //   UpdateExpresion `**` ExponentiationExpression
  export type ExponentiationExpressionOrHigher =
    | UnaryExpressionOrHigher
    | ExponentiationExpression;

  // ExponentiationExpression (partial) :
  //   UpdateExpresion `**` ExponentiationExpression
  export interface ExponentiationExpression extends BaseParseNode {
    readonly type: 'ExponentiationExpression';
    readonly UpdateExpression: UpdateExpressionOrHigher;
    readonly ExponentiationExpression: ExponentiationExpressionOrHigher;
  }

  // MultiplicativeExpression :
  //   ExponentiationExpression
  //   MultiplicativeExpression MultiplicativeOperator ExponentiationExpression
  export type MultiplicativeExpressionOrHigher =
    | ExponentiationExpressionOrHigher
    | MultiplicativeExpression;

  // MultiplicativeExpression (partial) :
  //   MultiplicativeExpression MultiplicativeOperator ExponentiationExpression
  export interface MultiplicativeExpression extends BaseParseNode {
    readonly type: 'MultiplicativeExpression';
    readonly MultiplicativeExpression: MultiplicativeExpressionOrHigher;
    readonly MultiplicativeOperator: MultiplicativeOperator;
    readonly ExponentiationExpression: ExponentiationExpressionOrHigher;
  }

  // MultiplicativeOperator : one of
  //   `*`  `/`  `%`;
  export type MultiplicativeOperator = '*' | '/' | '%';

  // AdditiveExpression :
  //   MultiplicativeExpression
  //   AdditiveExpression `+` MultiplicativeExpression
  //   AdditiveExpression `-` MultiplicativeExpression
  export type AdditiveExpressionOrHigher =
    | MultiplicativeExpressionOrHigher
    | AdditiveExpression;

  // AdditiveExpression (partial) :
  //   AdditiveExpression `+` MultiplicativeExpression
  //   AdditiveExpression `-` MultiplicativeExpression
  export interface AdditiveExpression extends BaseParseNode {
    readonly type: 'AdditiveExpression';
    readonly operator: '+' | '-';
    readonly AdditiveExpression: AdditiveExpressionOrHigher;
    readonly MultiplicativeExpression: MultiplicativeExpressionOrHigher;
  }

  // ShiftExpression :
  //   AdditiveExpression
  //   ShiftExpression `<<` AdditiveExpression
  //   ShiftExpression `>>` AdditiveExpression
  //   ShiftExpression `>>>` AdditiveExpression
  export type ShiftExpressionOrHigher =
    | AdditiveExpressionOrHigher
    | ShiftExpression;

  // ShiftExpression (partial) :
  //   ShiftExpression `<<` AdditiveExpression
  //   ShiftExpression `>>` AdditiveExpression
  //   ShiftExpression `>>>` AdditiveExpression
  export interface ShiftExpression extends BaseParseNode {
    readonly type: 'ShiftExpression';
    readonly operator: '<<' | '>>' | '>>>';
    readonly ShiftExpression: ShiftExpressionOrHigher;
    readonly AdditiveExpression: AdditiveExpressionOrHigher;
  }

  // RelationalExpression :
  //   ShiftExpression
  //   RelationalExpression `<` ShiftExpression
  //   RelationalExpression `>` ShiftExpression
  //   RelationalExpression `<=` ShiftExpression
  //   RelationalExpression `>=` ShiftExpression
  //   RelationalExpression `instanceof` ShiftExpression
  //   RelationalExpression `in` ShiftExpression
  export type RelationalExpressionOrHigher =
    | ShiftExpressionOrHigher
    | RelationalExpression
    // proposal-runtime-types
    | IsExpression
    | TypedConversionExpression;

  // RelationalExpression (partial) :
  //   RelationalExpression `<` ShiftExpression
  //   RelationalExpression `>` ShiftExpression
  //   RelationalExpression `<=` ShiftExpression
  //   RelationalExpression `>=` ShiftExpression
  //   RelationalExpression `instanceof` ShiftExpression
  //   RelationalExpression `in` ShiftExpression
  //   PrivateIdentifier `in` ShiftExpression
  export interface RelationalExpression extends BaseParseNode {
    readonly type: 'RelationalExpression';
    readonly operator: '<' | '>' | '<=' | '>=' | 'instanceof' | 'in';
    readonly PrivateIdentifier?: PrivateIdentifier;
    readonly RelationalExpression?: RelationalExpressionOrHigher;
    readonly ShiftExpression: ShiftExpressionOrHigher;
  }

  // EqualityExpression :
  //   RelationalExpression
  //   EqualityExpression == RelationalExpression
  //   EqualityExpression != RelationalExpression
  //   EqualityExpression === RelationalExpression
  //   EqualityExpression !== RelationalExpression
  export type EqualityExpressionOrHigher =
    | RelationalExpressionOrHigher
    | EqualityExpression;

  // EqualityExpression (partial) :
  //   EqualityExpression == RelationalExpression
  //   EqualityExpression != RelationalExpression
  //   EqualityExpression === RelationalExpression
  //   EqualityExpression !== RelationalExpression
  export interface EqualityExpression extends BaseParseNode {
    readonly type: 'EqualityExpression';
    readonly operator: '==' | '!=' | '===' | '!==';
    readonly EqualityExpression: EqualityExpressionOrHigher;
    readonly RelationalExpression: RelationalExpressionOrHigher;
  }

  // BitwiseANDExpression :
  //   EqualityExpression
  //   BitwiseANDExpression `^&` EqualityExpression
  export type BitwiseANDExpressionOrHigher =
    | EqualityExpressionOrHigher
    | BitwiseANDExpression;

  // BitwiseANDExpression (partial) :
  //   BitwiseANDExpression `^&` EqualityExpression
  export interface BitwiseANDExpression extends BaseParseNode {
    readonly type: 'BitwiseANDExpression';
    readonly operator: '&';
    readonly A: BitwiseANDExpressionOrHigher;
    readonly B: EqualityExpressionOrHigher;
  }

  // BitwiseXORExpression :
  //   BitwiseANDExpression
  //   BitwiseXORExpression `^` BitwiseANDExpression
  export type BitwiseXORExpressionOrHigher =
    | BitwiseANDExpressionOrHigher
    | BitwiseXORExpression;

  // BitwiseXORExpression (partial) :
  //   BitwiseXORExpression `^` BitwiseANDExpression
  export interface BitwiseXORExpression extends BaseParseNode {
    readonly type: 'BitwiseXORExpression';
    readonly operator: '^';
    readonly A: BitwiseXORExpressionOrHigher;
    readonly B: BitwiseANDExpressionOrHigher;
  }

  // BitwiseORExpression :
  //   BitwiseXORExpression
  //   BitwiseORExpression `|` BitwiseXORExpression
  export type BitwiseORExpressionOrHigher =
    | BitwiseXORExpressionOrHigher
    | BitwiseORExpression;

  // BitwiseORExpression (partial) :
  //   BitwiseORExpression `|` BitwiseXORExpression
  export interface BitwiseORExpression extends BaseParseNode {
    readonly type: 'BitwiseORExpression';
    readonly operator: '|';
    readonly A: BitwiseORExpressionOrHigher;
    readonly B: BitwiseXORExpressionOrHigher;
  }

  // LogicalANDExpression :
  //   BitwiseORExpression
  //   LogicalANDExpression `&&` BitwiseORExpression
  export type LogicalANDExpressionOrHigher =
    | BitwiseORExpressionOrHigher
    | LogicalANDExpression;

  // LogicalANDExpression (partial) :
  //   LogicalANDExpression `&&` BitwiseORExpression
  export interface LogicalANDExpression extends BaseParseNode {
    readonly type: 'LogicalANDExpression';
    readonly LogicalANDExpression: LogicalANDExpressionOrHigher;
    readonly BitwiseORExpression: BitwiseORExpressionOrHigher;
  }

  // LogicalORExpression :
  //   LogicalANDExpression
  //   LogicalORExpression `||` LogicalANDExpression
  export type LogicalORExpressionOrHigher =
    | LogicalANDExpressionOrHigher
    | LogicalORExpression;

  // LogicalORExpression (partial) :
  //   LogicalORExpression `||` LogicalANDExpression
  export interface LogicalORExpression extends BaseParseNode {
    readonly type: 'LogicalORExpression';
    readonly LogicalORExpression: LogicalORExpressionOrHigher;
    readonly LogicalANDExpression: LogicalANDExpressionOrHigher;
  }

  // CoalesceExpression :
  //   CoalesceExpressionHead `??` BitwiseORExpression
  export interface CoalesceExpression extends BaseParseNode {
    readonly type: 'CoalesceExpression';
    readonly CoalesceExpressionHead: CoalesceExpressionHead;
    readonly BitwiseORExpression: BitwiseORExpressionOrHigher;
  }

  // CoalesceExpressionHead :
  //   CoalesceExpression
  //   BitwiseORExpression
  export type CoalesceExpressionHead =
    | BitwiseORExpressionOrHigher
    | CoalesceExpression;

  // ShortCircuitExpression :
  //   LogicalORExpression
  //   CoalesceExpression
  export type ShortCircuitExpressionOrHigher =
    | LogicalORExpressionOrHigher
    | CoalesceExpression;

  // proposal-runtime-types (ranges.md):
  // RangeExpression :
  //   ShortCircuitExpression? `..` ShortCircuitExpression?
  //   ShortCircuitExpression? `..=` ShortCircuitExpression
  // A range binds tighter than assignment and looser than `||` and `??`, so its
  // operands are ShortCircuitExpressions, and it is non-associative.
  export type RangeExpressionOrHigher =
    | ShortCircuitExpressionOrHigher
    | RangeExpression;

  // proposal-runtime-types (ranges.md "Types"): a bound per endpoint, null
  // exactly where that endpoint is null. This mirrors the shape-independent
  // endpoint view `RangeBounds` exposes -- start, end, startBound, endBound,
  // each absent where the shape has neither -- so nothing downstream has to
  // re-derive a range's shape from slot absence plus a boolean.
  export type RangeBound = 'closed' | 'open';

  export interface RangeExpression extends BaseParseNode {
    readonly type: 'RangeExpression';
    readonly RangeStart: ShortCircuitExpressionOrHigher | null;
    readonly RangeEnd: ShortCircuitExpressionOrHigher | null;
    readonly RangeStartBound: RangeBound | null;
    readonly RangeEndBound: RangeBound | null;
  }

  // ConditionalExpression :
  //   ShortCircuitExpression
  //   ShortCircuitExpression `?` AssignmentExpression `:` AssignmentExpression
  export type ConditionalExpressionOrHigher =
    | RangeExpressionOrHigher
    | ConditionalExpression;

  // ConditionalExpression (partial) :
  //   ShortCircuitExpression `?` AssignmentExpression `:` AssignmentExpression
  export interface ConditionalExpression extends BaseParseNode {
    readonly type: 'ConditionalExpression';
    readonly ShortCircuitExpression: RangeExpressionOrHigher;
    readonly AssignmentExpression_a: AssignmentExpressionOrHigher;
    readonly AssignmentExpression_b: AssignmentExpressionOrHigher;
  }

  // AssignmentExpression :
  //   ConditionalExpression
  //   [+Yield] YieldExpression
  //   ArrowFunction
  //   AsyncArrowFunction
  //   LeftHandSideExpression `=` AssignmentExpression
  //   LeftHandSideExpression AssignmentOperator AssignmentExpression
  //   LeftHandSideExpression LogicalAssignmentOperator AssignmentExpression
  export type AssignmentExpressionOrHigher =
    | ConditionalExpressionOrHigher
    | YieldExpression
    | ArrowFunction
    | AsyncArrowFunction
    | AssignmentExpression;

  // AssignmentExpression (partial) :
  //   LeftHandSideExpression `=` AssignmentExpression
  //   LeftHandSideExpression AssignmentOperator AssignmentExpression
  //   LeftHandSideExpression LogicalAssignmentOperator AssignmentExpression
  //
  export interface AssignmentExpression extends BaseParseNode {
    readonly type: 'AssignmentExpression';
    // NOTE: Should be LeftHandSideExpression, but some invalid nodes are allowed as they report early errors
    readonly LeftHandSideExpression: AssignmentExpressionOrHigher;
    readonly AssignmentOperator: '=' | AssignmentOperator | '&&=' | '||=' | '??=';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // AssignmentOperator : one of
  //   `*=`  `/=`  `%=`  `+=`  `-=`  `<<=`  `>>=`  `>>>=`  `&=`  `^=`  `|=`  `**=`
  export type AssignmentOperator = '*=' | '/=' | '%=' | '+=' | '-=' | '<<=' | '>>=' | '>>>=' | '&=' | '^=' | '|=' | '**=';

  // AssignmentRestElement :
  //   `...` DestructuringAssignmentTarget
  //
  // ArgumentList (partial) :
  //   `...` AssignmentExpression
  //   ArgumentList `,` `...` AssignmentExpression
  /**
   * proposal-runtime-types #sec-do-expressions.
   *
   * `do` Block is the plain form, whose value is its completion value and whose
   * Block carries the enclosing function's Return, Yield, and Await
   * permissions. `do *` opens a GeneratorBody instead - a function boundary,
   * where `yield` belongs to the do-generator and `return` sets its return
   * value rather than returning from the enclosing function.
   */
  /**
   * proposal-runtime-types #sec-pipeline-operator.
   *
   * `x |> f(%)` evaluates the left operand, binds it to the topic, and
   * evaluates the right with that binding in scope. Left-associative, and
   * looser than a range: `0..<10 |> sum(%)` pipes the range.
   */
  export interface PipelineExpression extends BaseParseNode {
    readonly type: 'PipelineExpression';
    readonly PipelineExpression: Expression;
    readonly Body: Expression;
  }

  /** The topic, `%`. Valid only inside a pipeline's right operand. */
  export interface TopicReference extends BaseParseNode {
    readonly type: 'TopicReference';
  }

  /**
   * proposal-runtime-types: an expression whose value belongs to its SITE.
   *
   * `constant { ... }` is evaluated at most once per site per realm; every later
   * evaluation reaching it answers with the stored value. That is the rule
   * ECMA-262 applies to a tagged template's strings array, generalized from a
   * frozen List of Strings to the value of a Block.
   */
  export interface ConstantExpression extends BaseParseNode {
    readonly type: 'ConstantExpression';
    readonly Block: Block;
  }

  export interface DoExpression extends BaseParseNode {
    readonly type: 'DoExpression';
    readonly Block?: Block;
    readonly GeneratorBody?: FunctionBodyLike;
    readonly async: boolean;
    readonly star: boolean;
  }

  export interface AssignmentRestElement extends BaseParseNode {
    readonly type: 'AssignmentRestElement';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
    /**
     * proposal-runtime-types: a rest inside the
     * arrow cover grammar may carry a type annotation, which the refinement to
     * BindingRestElement transfers. A spread at a CALL site never has one.
     */
    readonly TypeAnnotation?: TypeAnnotation | null;
  }

  // proposal-runtime-types: a named argument at a call site, `name: expr`. The
  // name selects a parameter of the called signature; the expression is its
  // value. Positional arguments and rest/spread are the other argument forms.
  export interface NamedArgument extends BaseParseNode {
    readonly type: 'NamedArgument';
    readonly Name: string;
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // NON-SPEC
  export type BinaryExpressionOrHigher =
    | BinaryExpression
    | UnaryExpressionOrHigher;

  // NON-SPEC
  export type BinaryExpression =
    | AssignmentExpression
    | LogicalORExpression
    | LogicalANDExpression
    | BitwiseORExpression
    | BitwiseXORExpression
    | BitwiseANDExpression
    | RelationalExpression
    | EqualityExpression
    | ShiftExpression
    | AdditiveExpression
    | MultiplicativeExpression
    | ExponentiationExpression;

  // Expression :
  //   AssignmentExpression
  //   Expression `,` AssignmentExpression
  export type Expression =
    | CommaOperator
    | AssignmentExpressionOrHigher
    | PipelineExpression;

  // Expression (partial) :
  //   Expression `,` AssignmentExpression
  export interface CommaOperator extends BaseParseNode {
    readonly type: 'CommaOperator';
    readonly ExpressionList: readonly AssignmentExpressionOrHigher[];
  }

  // A.3 Statements
  // https://tc39.es/ecma262/#sec-statements

  // Statement :
  //   BlockStatement
  //   VariableStatement
  //   EmptyStatement
  //   ExpressionStatement
  //   IfStatement
  //   BreakableStatement
  //   ContinueStatement
  //   BreakStatement
  //   [+Return] ReturnStatement
  //   WithStatement
  //   LabelledStatement
  //   ThrowStatement
  //   TryStatement
  //   DebuggerStatement
  export type Statement =
    | BlockStatement
    | VariableStatement
    | EmptyStatement
    | ExpressionStatement
    | IfStatement
    | BreakableStatement
    | ContinueStatement
    | BreakStatement
    | ReturnStatement
    | WithStatement
    | LabelledStatement
    | ThrowStatement
    | TryStatement
    | DebuggerStatement
    // proposal-runtime-types (references extension)
    | RefRebindingStatement;

  // Declaration :
  //   HoistableDeclaration
  //   ClassDeclaration
  //   LexicalDeclarationLike
  export type Declaration =
    | HoistableDeclaration
    | ClassDeclaration
    | LexicalDeclarationLike
    // proposal-runtime-types
    | TypeAliasDeclaration
    | InterfaceDeclaration
    | EnumDeclaration
    | MetaDeclaration
    | PrimitiveOperatorDeclaration;

  // HoistableDeclaration
  //   FunctionDeclaration
  //   GeneratorDeclaration
  //   AsyncFunctionDeclaration
  //   AsyncGeneratorDeclaration
  export type HoistableDeclaration =
    | FunctionDeclaration
    | GeneratorDeclaration
    | AsyncFunctionDeclaration
    | AsyncGeneratorDeclaration;

  // BreakableStatement :
  //   IterationStatement
  //   SwitchStatement
  export type BreakableStatement =
    | IterationStatement
    | SwitchStatement;

  // BlockStatement :
  //   Block
  export type BlockStatement =
    | Block;

  /**
   * proposal-runtime-types: a region scanned in a lexical MODE that is not
   * ECMAScript, awaiting the macro that decorates it.
   *
   * It is never evaluated. It exists so that a decoration can be attached to it,
   * FOUND by ExpansionSites - which walks a parse tree - and have its source
   * range spliced, which is how expansion replaces anything. Without a node
   * there is nothing to find and nothing to measure, which is why a mode cannot
   * be a purely lexical affair.
   *
   * After expansion the region is gone, replaced by the ordinary ECMAScript the
   * macro returned, and the re-parse sees nothing unusual.
   */
  export interface ModedRegion extends BaseParseNode {
    readonly type: 'ModedRegion';
    readonly Decorators?: readonly Decorator[] | null;
    /** The mode its import declared, e.g. `"jsx"`. */
    readonly Mode: string;
    /** The region's source text, delimiters included. */
    readonly RegionText: string;
    /** Whether it stands where a value is wanted, as `@jsx do { ... }` does. */
    readonly IsExpression: boolean;
    /** Whether the region was PARSED rather than captured - a mixed mode. */
    readonly Parsed?: boolean;
    /** The parsed Block, where [[Parsed]] is *true*. */
    readonly Block?: ParseNode;
  }

  // Block :
  //   `{` StatementList `}`
  export interface Block extends BaseParseNode {
    readonly type: 'Block';
    /** proposal-runtime-types (decorators.md): `@f { ... }` */
    readonly Decorators?: readonly Decorator[] | null;
    readonly StatementList: StatementList;
  }

  // StatementList :
  //   StatementListItem
  //   StatementList StatementListItem
  export type StatementList = readonly StatementListItem[];

  // StatementListItem :
  //   Statement
  //   Declaration
  export type StatementListItem =
    | Statement
    | Declaration;

  // LexicalDeclaration :
  //   LetOrConst BindingList `;`
  //   UsingDeclaration
  //   [+Await] AwaitUsingDeclaration
  export type LexicalDeclarationLike =
    | LexicalDeclaration
    | UsingDeclaration
    | AwaitUsingDeclaration;

  // LexicalDeclaration :
  //   LetOrConst BindingList `;`
  export interface LexicalDeclaration extends BaseParseNode {
    readonly type: 'LexicalDeclaration';
    /** proposal-runtime-types (decorators.md): `@f let x = 1;` */
    readonly Decorators?: readonly Decorator[] | null;
    readonly LetOrConst: LetOrConst;
    readonly BindingList: BindingList;
  }

  // UsingDeclaration :
  //   `using` [no LineTerminator here] BindingList `;`
  export interface UsingDeclaration extends BaseParseNode {
      readonly type: 'UsingDeclaration';
      readonly BindingList: BindingList;
  }

  // AwaitUsingDeclaration :
  //   `await` [no LineTerminator here] `using` [no LineTerminator here] BindingList `;`
  export interface AwaitUsingDeclaration extends BaseParseNode {
      readonly type: 'AwaitUsingDeclaration';
      readonly BindingList: BindingList;
  }

  // LetOrConst :
  //   `let`
  //   `const`
  export type LetOrConst =
    | 'let'
    | 'const'
    // proposal-runtime-types (explicit resource management): a `using`
    // declaration binds immutably and registers its value for disposal when the
    // enclosing block is left.
    | 'using';

  // BindingList :
  //   LexicalBinding
  //   BindingList `,` LexicalBinding
  export type BindingList = readonly LexicalBinding[];

  // LexicalBinding :
  //   BindingIdentifier Initializer?
  //   [+Pattern] BindingPattern Initializer
  export interface LexicalBinding extends BaseParseNode {
    readonly type: 'LexicalBinding';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly TypedInitializer?: TypedInitializer;
    // references extension: `let ref b = a[0]` binds b as an alias to the
    // initializer's storage location rather than to its value.
    readonly Ref?: boolean;

    // LexicalBinding : BindingIdentifier Initializer?
    readonly BindingIdentifier?: BindingIdentifier;

    // LexicalBinding : BindingPattern Initializer
    readonly BindingPattern?: BindingPattern;

    readonly Initializer: Initializer | null;
  }

  // VariableStatement :
  //   `var` VariableDeclarationList `;`
  export interface VariableStatement extends BaseParseNode {
    readonly type: 'VariableStatement';
    readonly VariableDeclarationList: VariableDeclarationList;
  }

  // VariableDeclarationList :
  //   VariableDeclaration
  //   VariableDeclarationList `,` VariableDeclaration
  export type VariableDeclarationList = readonly VariableDeclaration[];

  // VariableDeclaration :
  //   BindingIdentifier Initializer?
  //   BindingPattern Initializer
  export interface VariableDeclaration extends BaseParseNode {
    readonly type: 'VariableDeclaration';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly TypedInitializer?: TypedInitializer;
    readonly BindingPattern?: BindingPattern;
    readonly BindingIdentifier?: BindingIdentifier;
    readonly Initializer: Initializer | null;
  }

  // BindingPattern :
  //   ObjectBindingPattern
  //   ArrayBindingPattern
  export type BindingPattern =
    | ObjectBindingPattern
    | ArrayBindingPattern;

  // ObjectBindingPattern :
  //   `{` `}`
  //   `{` BindingRestProperty `}`
  //   `{` BindingPropertyList `}`
  //   `{` BindingPropertyList `,` BindingRestProperty? `}`
  export interface ObjectBindingPattern extends BaseParseNode {
    readonly type: 'ObjectBindingPattern';
    readonly BindingPropertyList: BindingPropertyList;
    readonly BindingRestProperty?: BindingRestProperty;
  }

  // ArrayBindingPattern :
  //   `[` Elision? BindingRestElement `]`
  //   `[` BindingElementList `]`
  //   `[` BindingElementList `,` Elision? BindingRestElement `]`
  export interface ArrayBindingPattern extends BaseParseNode {
    readonly type: 'ArrayBindingPattern';
    readonly BindingElementList: BindingElementList;
    readonly BindingRestElement: BindingRestElement;
  }

  // BindingRestProperty :
  //  `...` BindingIdentifier
  export interface BindingRestProperty extends BaseParseNode {
    readonly type: 'BindingRestProperty';
    readonly BindingIdentifier: BindingIdentifier;

    // proposal-runtime-types #sec-typed-destructuring: the type of what the
    // rest COLLECTS, an object type rather than a member type.
    readonly TypeAnnotation?: TypeAnnotation;
  }

  // BindingPropertyList :
  //   BindingProperty
  //   BindingPropertyList BindingProperty
  export type BindingPropertyList = readonly BindingPropertyLike[];

  // BindingElementList :
  //   BindingElisionElement
  //   BindingElementList `,` BindingElisionElement
  export type BindingElementList = readonly BindingElisionElement[];

  // BindingElisionElement :
  //   Elision? BindingElement
  export type BindingElisionElement =
    | BindingElementLike
    | Elision;

  // BindingProperty :
  //   SingleNameBinding
  //   PropertyName `:` BindingElement
  export type BindingPropertyLike =
    | BindingProperty
    | SingleNameBinding;

  // BindingProperty :
  //   PropertyName `:` BindingElement
  export interface BindingProperty extends BaseParseNode {
    readonly type: 'BindingProperty';
    readonly PropertyName: PropertyNameLike;
    readonly BindingElement: BindingElementLike;
  }

  // BindingElement :
  //   SingleNameBinding
  //   BindingPattern Initializer?
  export type BindingElementLike =
    | BindingElement
    | SingleNameBinding;

  // BindingElement (partial) :
  //   BindingPattern Initializer?
  export interface BindingElement extends BaseParseNode {
    /** OUTSTANDING item H: a destructured binding's annotation types the value being destructured. */
    readonly TypeAnnotation?: TypeAnnotation | null;
    readonly type: 'BindingElement';

    // proposal-runtime-types
    readonly Ref?: boolean;
    readonly BindingPattern: BindingPattern;
    readonly Initializer: Initializer | null;
  }

  // SingleNameBinding :
  //   BindingIdentifier Initializer?
  export interface SingleNameBinding extends BaseParseNode {
    readonly type: 'SingleNameBinding';

    // proposal-runtime-types
    readonly Ref?: boolean;
    readonly Optional?: boolean;
    readonly TypeAnnotation?: TypeAnnotation;
    readonly TypedInitializer?: TypedInitializer;
    readonly BindingIdentifier: BindingIdentifier;
    readonly Initializer: Initializer | null;
  }

  // BindingRestElement :
  //   `...` BindingIdentifier
  //   `...` BindingPattern
  export interface BindingRestElement extends BaseParseNode {
    readonly type: 'BindingRestElement';
    readonly BindingIdentifier?: BindingIdentifier;
    readonly BindingPattern?: BindingPattern;
    // proposal-runtime-types: a typed rest parameter carries an array type as its
    // annotation (`...args: [].<uint32>`).
    readonly TypeAnnotation?: TypeAnnotation | null;
  }

  // EmptyStatement :
  //   `;`
  export interface EmptyStatement extends BaseParseNode {
    readonly type: 'EmptyStatement';
  }

  // ExpressionStatement :
  //   [lookahead != `{`, `function`, `async` [no LineTerminator here] `function`, `class`, `let` `[` ] Expression `;`
  export interface ExpressionStatement extends BaseParseNode {
    readonly type: 'ExpressionStatement';
    readonly Expression: Expression;
  }

  // IfStatement :
  //   `if` `(` Expression `)` Statement `else` Statement
  //   `if` `(` Expression `)` Statement [lookahead ≠ `else`]
  export interface IfStatement extends BaseParseNode {
    readonly type: 'IfStatement';
    readonly Expression: Expression;
    readonly Statement_a: Statement;
    readonly Statement_b: Statement;
  }

  // IterationStatement :
  //   DoWhileStatement
  //   WhileStatement
  //   ForStatement
  //   ForInOfStatement
  export type IterationStatement =
    | DoWhileStatement
    | WhileStatement
    | ForStatement
    | ForInOfStatement;

  // DoWhileStatement :
  //   `do` Statement `while` `(` Expression `)` `;`
  export interface DoWhileStatement extends BaseParseNode {
    readonly type: 'DoWhileStatement';
    readonly Statement: Statement;
    readonly Expression: Expression;
  }

  // WhileStatement :
  //   `while` `(` Expression `)` Statement
  export interface WhileStatement extends BaseParseNode {
    readonly type: 'WhileStatement';
    readonly Expression: Expression;
    readonly Statement: Statement;
  }

  // ForStatement :
  //   `for` `(` [lookahead != `let` `[`] Expression? `;` Expression? `;` Expression? `)` Statement
  //   `for` `(` `var` VariableDeclarationList `;` Expression? `;` Expression? `)` Statement
  //   `for` `(` LexicalDeclaration Expression? `;` Expression? `)` Statement
  export interface ForStatement extends BaseParseNode {
    readonly type: 'ForStatement';

    /// ForStatement : `for` `(` [lookahead != `let` `[`] Expression? `;` Expression? `;` Expression? `)` Statement
    // Expression_a?: Expression;
    // Expression_b?: Expression;
    // Expression_c?: Expression;
    // Statement: Statement;

    /// ForStatement : `for` `(` `var` VariableDeclarationList `;` Expression? `;` Expression? `)` Statement
    // VariableDeclarationList: VariableDeclarationList;
    // Expression_a?: Expression;
    // Expression_b?: Expression;
    // Statement: Statement;

    /// ForStatement : `for` `(` LexicalDeclaration Expression? `;` Expression? `)` Statement
    // LexicalDeclaration?: LexicalDeclarationLike;
    // Expression_a?: Expression;
    // Expression_b?: Expression;
    // Statement: Statement;

    readonly VariableDeclarationList: VariableDeclarationList;
    readonly LexicalDeclaration?: LexicalDeclarationLike;
    readonly Expression_a?: Expression;
    readonly Expression_b?: Expression;
    readonly Expression_c?: Expression;
    readonly Statement: Statement;
  }

  // ForInOfStatement :
  //            `for`         `(` [lookahead != `let` `[`] LeftHandSideExpression               `in`           Expression `)` Statement
  //            `for`         `(` `var` ForBinding                                              `in`           Expression `)` Statement
  //            `for`         `(` ForDeclaration                                                `in`           Expression `)` Statement
  //            `for`         `(` [lookahead != { `let`, `async` `of` }] LeftHandSideExpression `of` AssignmentExpression `)` Statement
  //            `for`         `(` `var` ForBinding                                              `of` AssignmentExpression `)` Statement
  //            `for`         `(` [lookahead != `using` `of`] ForDeclaration                    `of` AssignmentExpression `)` Statement
  //   [+Await] `for` `await` `(` [lookahead != `let`] LeftHandSideExpression                   `of` AssignmentExpression `)` Statement
  //   [+Await] `for` `await` `(` `var` ForBinding                                              `of` AssignmentExpression `)` Statement
  //   [+Await] `for` `await` `(` [lookahead != `using` `of`] ForDeclaration                    `of` AssignmentExpression `)` Statement
  export type ForInOfStatement =
    | ForInStatement
    | ForOfStatement
    | ForAwaitStatement;

  // ForInOfStatement (partial) :
  //   `for` `(` [lookahead != `let` `[`] LeftHandSideExpression `in` Expression `)` Statement
  //   `for` `(` `var` ForBinding `in` Expression `)` Statement
  //   `for` `(` ForDeclaration `in` Expression `)` Statement
  export interface ForInStatement extends BaseParseNode {
    readonly type: 'ForInStatement';

    /// ForInStatement : `for` `(` [lookahead != `let` `[`] LeftHandSideExpression `in` Expression `)` Statement
    // LeftHandSideExpression?: LeftHandSideExpression;
    // Expression: Expression;
    // Statement: Statement;

    /// ForInStatement : `for` `(` `var` ForBinding `in` Expression `)` Statement
    // ForBinding?: ForBinding;
    // Expression: Expression;
    // Statement: Statement;

    /// ForInStatement : `for` `(` ForDeclaration `in` Expression `)` Statement
    // ForDeclaration?: ForDeclaration;
    // Expression: Expression;
    // Statement: Statement;

    readonly LeftHandSideExpression?: LeftHandSideExpression;
    readonly ForBinding?: ForBinding;
    readonly ForDeclaration?: ForDeclaration;
    readonly Expression: Expression;
    readonly Statement: Statement;
  }

  // ForInOfStatement (partial) :
  //   `for` `(` [lookahead != { `let`, `async` `of` }] LeftHandSideExpression `of` AssignmentExpression `)` Statement
  //   `for` `(` `var` ForBinding `of` AssignmentExpression `)` Statement
  //   `for` `(` [lookahead != `using` `of`] ForDeclaration `of` AssignmentExpression `)` Statement
  export interface ForOfStatement extends BaseParseNode {
    readonly type: 'ForOfStatement';

    /// ForOfStatement : `for` `(` [lookahead != { `let`, `async` `of` }] LeftHandSideExpression `of` AssignmentExpression `)` Statement
    // LeftHandSideExpression?: LeftHandSideExpression;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    /// ForOfStatement : `for` `(` `var` ForBinding `of` AssignmentExpression `)` Statement
    // ForBinding?: ForBinding;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    /// ForOfStatement : `for` `(` [lookahead != `using` `of`] ForDeclaration `of` AssignmentExpression `)` Statement
    // ForDeclaration?: ForDeclaration;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    readonly LeftHandSideExpression?: LeftHandSideExpression;
    readonly ForDeclaration?: ForDeclaration;
    readonly ForBinding?: ForBinding;
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
    readonly Statement: Statement;
  }

  // ForInOfStatement (partial) :
  //   [+Await] `for` `await` `(` [lookahead != `let`] LeftHandSideExpression `of` AssignmentExpression `)` Statement
  //   [+Await] `for` `await` `(` `var` ForBinding `of` AssignmentExpression `)` Statement
  //   [+Await] `for` `await` `(` [lookahead != `using` `of`] ForDeclaration `of` AssignmentExpression `)` Statement
  export interface ForAwaitStatement extends BaseParseNode {
    readonly type: 'ForAwaitStatement';

    /// ForOfStatement : `for` `await` `(` [lookahead != `let`] LeftHandSideExpression `of` AssignmentExpression `)` Statement
    // LeftHandSideExpression?: LeftHandSideExpression;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    /// ForOfStatement : `for` `await` `(` `var` ForBinding `of` AssignmentExpression `)` Statement
    // ForBinding?: ForBinding;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    /// ForOfStatement : `for` `await` `(` [lookahead != `using` `of`] ForDeclaration `of` AssignmentExpression `)` Statement
    // ForDeclaration?: ForDeclaration;
    // AssignmentExpression: AssignmentExpressionOrHigher;
    // Statement: Statement;

    readonly LeftHandSideExpression?: LeftHandSideExpression;
    readonly ForDeclaration?: ForDeclaration;
    readonly ForBinding?: ForBinding;
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
    readonly Statement: Statement;
  }

  // ForDeclaration :
  //   LetOrConst ForBinding
  //   [+Using] `using` [no LineTerminator here] ForBinding
  //   [+Using, +Await] `await` [no LineTerminator here] `using` [no LineTerminator here] ForBinding
  export type ForDeclaration =
    | ForDeclaration_LetOrConst
    | ForDeclaration_Using
    | ForDeclaration_AwaitUsing;

  // ForDeclaration (partial) :
  //   LetOrConst ForBinding
  export interface ForDeclaration_LetOrConst extends BaseParseNode {
    readonly type: 'ForDeclaration';
    readonly production: 'LetOrConst';
    readonly LetOrConst: LetOrConst;
    readonly ForBinding: ForBinding;
  }

  // ForDeclaration (partial) :
  //   [+Using] `using` [no LineTerminator here] ForBinding
  export interface ForDeclaration_Using extends BaseParseNode {
      readonly type: 'ForDeclaration';
      readonly production: 'Using';
      readonly ForBinding: ForBinding;
  }

  // ForDeclaration (partial) :
  //   [+Using, +Await] `await` [no LineTerminator here] `using`
  //     [no LineTerminator here] ForBinding
  export interface ForDeclaration_AwaitUsing extends BaseParseNode {
      readonly type: 'ForDeclaration';
      readonly production: 'AwaitUsing';
      readonly ForBinding: ForBinding;
  }

  // ForBinding :
  //   BindingIdentifier
  //   [+Pattern] BindingPattern
  export interface ForBinding extends BaseParseNode {
    readonly type: 'ForBinding';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    // references extension: `for (const ref p of a)` binds p as an alias to
    // each array element in turn.
    readonly Ref?: boolean;
    readonly BindingIdentifier?: BindingIdentifier;
    readonly BindingPattern?: BindingPattern;
  }

  // ContinueStatement :
  //   `continue` `;`
  //   `continue` [no LineTerminator here] LabelIdentifier `;`
  export interface ContinueStatement extends BaseParseNode {
    readonly type: 'ContinueStatement';
    readonly LabelIdentifier: LabelIdentifier | null;
  }

  // BreakStatement :
  //   `break` `;`
  //   `break` [no LineTerminator here] LabelIdentifier `;`
  export interface BreakStatement extends BaseParseNode {
    readonly type: 'BreakStatement';
    readonly LabelIdentifier: LabelIdentifier | null;
  }

  // ReturnStatement :
  //   `return` `;`
  //   `return` [no LineTerminator here] Expression `;`
  export interface ReturnStatement extends BaseParseNode {
    readonly type: 'ReturnStatement';
    readonly Expression: Expression | RefExpression | null;
  }

  // proposal-runtime-types (references extension):
  // RefRebindingStatement : `ref` BindingIdentifier `=` LeftHandSideExpression `;`
  // Rebinds an existing mutable ref binding to a different storage location.
  export interface RefRebindingStatement extends BaseParseNode {
    readonly type: 'RefRebindingStatement';
    readonly BindingIdentifier: BindingIdentifier;
    readonly Expression: LeftHandSideExpression;
  }

  // WithStatement :
  //   `with` `(` Expression `)` Statement
  export interface WithStatement extends BaseParseNode {
    readonly type: 'WithStatement';
    readonly Expression: Expression;
    readonly Statement: Statement;
  }

  // SwitchStatement :
  //   `switch` `(` Expression `)` CaseBlock
  export interface SwitchStatement extends BaseParseNode {
    readonly type: 'SwitchStatement';
    readonly Expression: Expression;
    readonly CaseBlock: CaseBlock;
  }

  // CaseBlock :
  //   `{` CaseClauses? `}`
  //   `{` CaseClauses? DefaultClause CaseClauses? `}`
  export interface CaseBlock extends BaseParseNode {
    readonly type: 'CaseBlock';
    readonly CaseClauses_a?: CaseClauses;
    readonly DefaultClause?: DefaultClause;
    readonly CaseClauses_b?: CaseClauses;
  }

  // CaseClauses :
  //   CaseClause
  //   CaseClauses CauseClause
  export type CaseClauses = readonly CaseClause[];

  // CaseClause :
  //   `case` Expression `:` StatementList?
  export interface CaseClause extends BaseParseNode {
    readonly type: 'CaseClause';
    readonly Expression: Expression;
    readonly StatementList: StatementList;
  }

  // DefaultClause :
  //   `default` `:` StatementList?
  export interface DefaultClause extends BaseParseNode {
    readonly type: 'DefaultClause';
    readonly StatementList: StatementList;
  }

  // LabelledStatement :
  //   LabelIdentifier `:` LabelledItem
  export interface LabelledStatement extends BaseParseNode {
    readonly type: 'LabelledStatement';
    readonly LabelIdentifier: LabelIdentifier;
    readonly LabelledItem: LabelledItem;
  }

  // LabelledItem :
  //   Statement
  //   FunctionDeclaration
  export type LabelledItem =
    | Statement
    | FunctionDeclaration; // SPEC QUESTION: why only |FunctionDeclaration| and not generators or async functions?

  // ThrowStatement :
  //   `throw` [no LineTerminator here] Expression `;`
  export interface ThrowStatement extends BaseParseNode {
    readonly type: 'ThrowStatement';
    readonly Expression: Expression;
  }

  // TryStatement :
  //   `try` Block Catch
  //   `try` Block Finally
  //   `try` Block Catch Finally
  export interface TryStatement extends BaseParseNode {
    readonly type: 'TryStatement';
    readonly Block: Block;
    readonly Catch: Catch | null;
    readonly Finally: Finally | null;

    // proposal-runtime-types: all catch clauses, the first of which is also
    // `Catch` so that flag-off consumers keep working.
    readonly CatchClauses?: readonly Catch[] | null;
  }

  // Catch :
  //   `catch` `(` CatchParameter `)` Block
  //   `catch` Block
  //
  // CatchParameter :
  //   BindingIdentifier
  //   BindingPattern
  export interface Catch extends BaseParseNode {
    readonly type: 'Catch';
    readonly CatchParameter: CatchParameter | null;
    readonly Block: Block;

    // proposal-runtime-types Catch : `catch` `(` CatchParameter TypeAnnotation? `)` Block
    readonly TypeAnnotation?: TypeAnnotation | null;
  }

  // Finally :
  //   `finally` Block
  export type Finally =
    | Block;

  // CatchParameter :
  //   BindingPattern
  //   BindingIdentifier
  export type CatchParameter =
    | BindingPattern
    | BindingIdentifier;

  // DebuggerStatement :
  //   `debugger` `;`
  export interface DebuggerStatement extends BaseParseNode {
    readonly type: 'DebuggerStatement';
  }

  // A.4 Functions and Classes
  // https://tc39.es/ecma262/#sec-functions-and-classes

  // UniqueFormalParameters :
  //   FormalParameters
  export type UniqueFormalParameters =
    | FormalParameters;

  // FormalParameters :
  //   [empty]
  //   FunctionRestParameter
  //   FormalParameterList
  //   FormalParameterList `,`
  //   FormalParameterList `,` FunctionRestParameter
  export type FormalParameters = readonly FormalParametersElement[];

  // NON-SPEC
  export type FormalParametersElement = FormalParameterList[number] | FunctionRestParameter;

  // FormalParameterList :
  //   FormalParameter
  //   FormalParameterList `,` FormalParameterList
  export type FormalParameterList = readonly FormalParameter[];

  // FunctionRestParameter :
  //   BindingRestElement
  export type FunctionRestParameter =
    | BindingRestElement;

  // FormalParameter :
  //   BindingElement
  export type FormalParameter =
    | BindingElementLike;

  // NON-SPEC
  export type FunctionLike =
    | FunctionDeclarationLike
    | FunctionExpressionLike;

  // NON-SPEC
  export type FunctionDeclarationLike =
    | FunctionDeclaration
    | GeneratorDeclaration
    | AsyncFunctionDeclaration
    | AsyncGeneratorDeclaration;

  // NON-SPEC
  export type FunctionExpressionLike =
    | FunctionExpression
    | GeneratorExpression
    | AsyncFunctionExpression
    | AsyncGeneratorExpression;

  // NON-SPEC
  export type FunctionBodyLike =
    | FunctionBody
    | GeneratorBody
    | AsyncBody
    | AsyncGeneratorBody;

  // FunctionDeclaration :
  //   `function` BindingIdentifier `(` FormalParameters `)` `{` FunctionBody `}`
  //   [+Default] `function` `(` FormalParameters `)` `{` FunctionBody `}`
  export interface FunctionDeclaration extends BaseParseNode {
    readonly type: 'FunctionDeclaration';
    /** proposal-runtime-types (decorators.md): `@f function g() {}` */
    readonly Decorators?: readonly Decorator[] | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly TypeParameters?: TypeParameters | null;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly FunctionBody: FunctionBody;
  }

  // FunctionExpression :
  //   `function` BindingIdentifier? `(` FormalParameters `)` `{` FunctionBody `}`
  export interface FunctionExpression extends BaseParseNode {
    readonly type: 'FunctionExpression';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly FunctionBody: FunctionBody;
  }

  // FunctionBody :
  //   FunctionStatementList
  export interface FunctionBody extends BaseParseNode {
    readonly type: 'FunctionBody';
    readonly directives: string[];
    readonly strict: boolean;
    readonly FunctionStatementList: FunctionStatementList;
  }

  // FunctionStatementList :
  //   StatementList
  export type FunctionStatementList = StatementList;

  // ArrowFunction :
  //  ArrowParameters [no LineTerminator here] `=>` ConciseBody
  export interface ArrowFunction extends BaseParseNode {
    readonly type: 'ArrowFunction';
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly ArrowParameters: ArrowParameters;
    readonly ConciseBody: ConciseBodyLike;
  }

  // ArrowParameters :
  //   BindingIdentifier
  //   CoverParenthesizedExpressionAndArrowParameterList
  //
  // CoverParenthesizedExpressionAndArrowParameterList refined as:
  //   ArrowFormalParameters (refined) :
  //    `(` UniqueFormalParameters `)`
  export type ArrowParameters = ArrowFormalParameters;

  // ConciseBody :
  //   ExpressionBody
  //   `{` FunctionBody `}`
  export type ConciseBodyLike =
    | FunctionBody
    | ConciseBody;

  // ConciseBody (partial) :
  //   ExpressionBody
  export interface ConciseBody extends BaseParseNode {
    readonly type: 'ConciseBody';
    readonly directives?: undefined;
    readonly ExpressionBody: ExpressionBody;
  }

  // ExpressionBody :
  //   AssignmentExpression
  export interface ExpressionBody extends BaseParseNode {
    readonly type: 'ExpressionBody';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // CoverParenthesizedExpressionAndArrowParameterList refined as:
  //   ArrowFormalParameters :
  //    `(` UniqueFormalParameters `)`
  export type ArrowFormalParameters =
    | UniqueFormalParameters;

  // AsyncArrowFunction :
  //   `async` AsyncArrowBindingIdentifier `=>` AsyncConciseBody
  //   CoverCallExpressionAndAsyncArrowHead `=>` AsyncConciseBody
  //
  // CoverCallExpressionAndAsyncArrowHead :
  //   MemberExpression Arguments
  //
  // AsyncArrowHead (refined) :
  //   `async` ArrowFormalParameters
  export interface AsyncArrowFunction extends BaseParseNode {
    readonly type: 'AsyncArrowFunction';
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly ArrowParameters: ArrowParameters;
    readonly AsyncConciseBody: AsyncConciseBodyLike;
  }

  // AsyncConciseBody :
  //   ExpressionBody
  //   `{` AsyncBody `}`
  export type AsyncConciseBodyLike =
    | AsyncConciseBody
    | AsyncBody;

  // AsyncConciseBody (partial) :
  //   ExpressionBody
  export interface AsyncConciseBody extends BaseParseNode {
    readonly type: 'AsyncConciseBody';
    readonly directives?: undefined;
    readonly ExpressionBody: ExpressionBody;
  }

  // MethodDefinition :
  //   ClassElementName `(` UniqueFormalParameters `)` `{` FunctionBody `}`
  //   GeneratorMethod
  //   AsyncMethod
  //   AsyncGeneratorMethod
  //   `get` ClassElementName `(` `)` `{` FunctionBody `}`
  //   `set` ClassElementName `(` PropertySetParameterList `)` `{` FunctionBody `}`
  export type MethodDefinitionLike =
    | MethodDefinition
    | GeneratorMethod
    | AsyncMethod
    | AsyncGeneratorMethod;

  // MethodDefinition (partial) :
  //   ClassElementName `(` UniqueFormalParameters `)` `{` FunctionBody `}`
  //   `get` ClassElementName `(` `)` `{` FunctionBody `}`
  //   `set` ClassElementName `(` PropertySetParameterList `)` `{` FunctionBody `}`
  export interface MethodDefinition extends BaseParseNode {
    /** The method's `where` clauses, if any. */
    readonly WhereClauses?: readonly WhereClause[];
    readonly type: 'MethodDefinition';

    // proposal-runtime-types #sec-generics: type parameters this method
    // declares of its own, applied with `.<...>` at the call or inferred from
    // its arguments.
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly Decorators?: readonly Decorator[] | null;
    readonly static?: boolean;
    readonly ClassElementName: ClassElementName;
    readonly PropertySetParameterList: PropertySetParameterList | null;
    readonly UniqueFormalParameters: UniqueFormalParameters | null;
    readonly FunctionBody: FunctionBody;
  }

  // PropertySetParameterList :
  //   FormalParameter
  export type PropertySetParameterList = [FormalParameter];

  // GeneratorDeclaration :
  //   `function` `*` BindingIdentifier `(` FormalParameters `)` `{` GeneratorBody `}`
  //   [+Default] `function` `*` `(` FormalParameters `)` `{` GeneratorBody `}`
  export interface GeneratorDeclaration extends BaseParseNode {
    readonly type: 'GeneratorDeclaration';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly GeneratorBody: GeneratorBody;
  }

  // GeneratorExpression :
  //   `function` `*` BindingIdentifier? `(` FormalParameters `)` `{` GeneratorBody `}`
  export interface GeneratorExpression extends BaseParseNode {
    readonly type: 'GeneratorExpression';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly GeneratorBody: GeneratorBody;
  }

  // GeneratorMethod :
  //   `*` ClassElementName `(` UniqueFormalParameters `)` `{` GeneratorBody `}`
  export interface GeneratorMethod extends BaseParseNode {
    readonly type: 'GeneratorMethod';

    // proposal-runtime-types #sec-generics: type parameters this method
    // declares of its own, applied with `.<...>` at the call or inferred from
    // its arguments.
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly Decorators?: readonly Decorator[] | null;
    readonly static?: boolean;
    readonly ClassElementName: ClassElementName;
    readonly PropertySetParameterList: null;
    readonly UniqueFormalParameters: UniqueFormalParameters;
    readonly GeneratorBody: GeneratorBody;
  }

  // GeneratorBody :
  //   FunctionBody
  export interface GeneratorBody extends BaseParseNode {
    readonly type: 'GeneratorBody';
    readonly directives: string[];
    readonly strict: boolean;
    readonly FunctionStatementList: FunctionStatementList;
  }

  // YieldExpression :
  //   `yield`
  //   `yield` [no LineTerminator here] AssignmentExpression
  //   `yield` [no LineTerminator here] `*` AssignmentExpression
  export interface YieldExpression extends BaseParseNode {
    readonly type: 'YieldExpression';
    readonly hasStar: boolean;
    readonly AssignmentExpression: AssignmentExpressionOrHigher | null;
  }

  // AsyncGeneratorDeclaration :
  //   `async` `function` `*` BindingIdentifier `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  //   [+Default] `async` `function` `*` `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  export interface AsyncGeneratorDeclaration extends BaseParseNode {
    readonly type: 'AsyncGeneratorDeclaration';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly AsyncGeneratorBody: AsyncGeneratorBody;
  }

  // AsyncGeneratorExpression :
  //   `async` `function` `*` BindingIdentifier? `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  export interface AsyncGeneratorExpression extends BaseParseNode {
    readonly type: 'AsyncGeneratorExpression';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly AsyncGeneratorBody: AsyncGeneratorBody;
  }

  // AsyncGeneratorMethod :
  //   `async` `*` ClassElementName `(` UniqueFormalParameters `)` `{` AsyncGeneratorBody `}`
  export interface AsyncGeneratorMethod extends BaseParseNode {
    readonly type: 'AsyncGeneratorMethod';

    // proposal-runtime-types #sec-generics: type parameters this method
    // declares of its own, applied with `.<...>` at the call or inferred from
    // its arguments.
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly Decorators?: readonly Decorator[] | null;
    readonly static?: boolean;
    readonly ClassElementName: ClassElementName;
    readonly PropertySetParameterList: null;
    readonly UniqueFormalParameters: UniqueFormalParameters;
    readonly AsyncGeneratorBody: AsyncGeneratorBody;
  }

  // AsyncGeneratorBody :
  //   FunctionBody
  export interface AsyncGeneratorBody extends BaseParseNode {
    readonly type: 'AsyncGeneratorBody';
    readonly directives: string[];
    readonly strict: boolean;
    readonly FunctionStatementList: FunctionStatementList;
  }

  // AsyncFunctionDeclaration :
  //   `async` `function` `*` BindingIdentifier `(` FormalParameters `)` `{` AsyncBody `}`
  //   [+Default] `async` `function` `*` `(` FormalParameters `)` `{` AsyncBody `}`
  export interface AsyncFunctionDeclaration extends BaseParseNode {
    readonly type: 'AsyncFunctionDeclaration';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly AsyncBody: AsyncBody;
  }

  // AsyncFunctionExpression :
  //   `async` `function` BindingIdentifier? `(` FormalParameters `)` `{` AsyncBody `}`
  export interface AsyncFunctionExpression extends BaseParseNode {
    readonly type: 'AsyncFunctionExpression';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly FormalParameters: FormalParameters;
    readonly AsyncBody: AsyncBody;
  }

  // AsyncMethod :
  //   `async` ClassElementName `(` UniqueFormalParameters `)` `{` AsyncBody `}`
  export interface AsyncMethod extends BaseParseNode {
    readonly type: 'AsyncMethod';

    // proposal-runtime-types #sec-generics: type parameters this method
    // declares of its own, applied with `.<...>` at the call or inferred from
    // its arguments.
    readonly TypeParameters?: TypeParameters | null;

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly Decorators?: readonly Decorator[] | null;
    readonly static?: boolean;
    readonly ClassElementName: ClassElementName;
    readonly PropertySetParameterList: null;
    readonly UniqueFormalParameters: UniqueFormalParameters;
    readonly AsyncBody: AsyncBody;
  }

  // AsyncBody :
  //   FunctionBody
  export interface AsyncBody extends BaseParseNode {
    readonly type: 'AsyncBody';
    readonly directives: string[];
    readonly strict: boolean;
    readonly FunctionStatementList: FunctionStatementList;
  }

  // AwaitExpression : `await` UnaryExpression
  export interface AwaitExpression extends BaseParseNode {
    readonly type: 'AwaitExpression';
    readonly UnaryExpression: UnaryExpressionOrHigher;
  }

  // pending

  // NON-SPEC
  export type ClassLike =
    | ClassDeclaration
    | ClassExpression;

  //  Decorator[Yield, Await] :
  //    @ DecoratorMemberExpression (subset of MemberExpression that only allows identifiers, e.g. A.B, no this.y or x[y])
  //    @ DecoratorParenthesizedExpression : `(` Expression[+In] `)`
  //    @ DecoratorCallExpression : DecoratorMemberExpression Arguments
  export type Decorator = Decorator_MemberExpression | Decorator_ParenthesizedExpression | Decorator_CallExpression;
  export interface Decorator_MemberExpression extends BaseParseNode {
    readonly type: 'Decorator';
    readonly subtype: 'MemberExpression';
    readonly MemberExpression: MemberExpression | IdentifierReference;
    readonly ParenthesizedExpression?: undefined;
    readonly CallExpression?: undefined;
  }
  export interface Decorator_ParenthesizedExpression extends BaseParseNode {
    readonly type: 'Decorator';
    readonly subtype: 'ParenthesizedExpression';
    readonly ParenthesizedExpression: Expression;
    readonly MemberExpression?: undefined;
    readonly CallExpression?: undefined;
  }
  export interface Decorator_CallExpression extends BaseParseNode {
    readonly type: 'Decorator';
    readonly subtype: 'CallExpression';
    readonly CallExpression: CallExpression;
    readonly MemberExpression?: undefined;
    readonly ParenthesizedExpression?: undefined;
  }

  // ClassDeclaration :
  //   DecoratorList? `class` BindingIdentifier ClassTail
  //   DecoratorList? [+Default] `class` ClassTail
  export interface ClassDeclaration extends BaseParseNode {
    readonly Decorators?: readonly Decorator[] | null;
    readonly type: 'ClassDeclaration';

    // proposal-runtime-types
    readonly ClassModifiers?: readonly string[] | null;
    readonly TypeParameters?: TypeParameters | null;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly ClassTail: ClassTail;
  }

  // ClassExpression :
  //   DecoratorList? `class` BindingIdentifier? ClassTail
  export interface ClassExpression extends BaseParseNode {
    readonly Decorators?: readonly Decorator[] | null;
    readonly type: 'ClassExpression';

    // proposal-runtime-types
    readonly ClassModifiers?: readonly string[] | null;
    readonly TypeParameters?: TypeParameters | null;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly ClassTail: ClassTail;
  }

  // ClassTail :
  //   ClassHeritage? `{` ClassBody? `}`
  export interface ClassTail extends BaseParseNode {
    readonly type: 'ClassTail';

    // proposal-runtime-types ImplementsClause : `implements` ImplementsList
    readonly ImplementsClause?: readonly TypeReference[] | null;
    readonly WhereClauses?: readonly WhereClause[] | null;
    readonly ClassHeritage: ClassHeritage | null;
    readonly ClassBody: ClassBody | null;
  }

  // ClassHeritage :
  //   `extends` LeftHandSideExpression
  export type ClassHeritage =
    | LeftHandSideExpression;

  // ClassBody :
  //   ClassElementList
  export type ClassBody =
    | ClassElementList;

  // ClassElementList :
  //   ClassElement
  //   ClassElementList ClassElement
  export type ClassElementList = readonly ClassElement[];

  // ClassElement :
  //   DecoratorList? MethodDefinition
  //   DecoratorList? `static` MethodDefinition
  //   DecoratorList? FieldDefinition `;`
  //   DecoratorList? `static` FieldDefinition `;`
  //   ClassStaticBlock
  //   `;`
  export type ClassElement =
    | MethodDefinitionLike
    | FieldDefinition
    | ClassStaticBlock
    // proposal-runtime-types
    | OperatorDefinition
    | AbstractMethodDefinition;

  // FieldDefinition :
  //   ClassElementName Initializer?
  //   accessor [nLTh] ClassElementName Initializer?
  export interface FieldDefinition extends BaseParseNode {
    readonly Decorators?: readonly Decorator[] | null;
    readonly accessor?: boolean;
    readonly type: 'FieldDefinition';

    // proposal-runtime-types
    readonly TypeAnnotation?: TypeAnnotation;
    readonly static?: boolean;
    // proposal-runtime-types: a `readonly` field may be assigned only in its own
    // initializer and in a constructor of the declaring class.
    readonly readonly?: boolean;
    /** proposal-runtime-types: the `protected` access modifier. */
    readonly protected?: boolean;
    readonly ClassElementName: ClassElementName;
    readonly Initializer: Initializer | null;
  }

  // ClassElementName :
  //   PropertyName
  //   PrivateIdentifier
  export type ClassElementName =
    | PropertyNameLike
    | PrivateIdentifier;

  // ClassStaticBlock :
  //   `static` `{` ClassStaticBlockBody `}`
  export interface ClassStaticBlock extends BaseParseNode {
    readonly type: 'ClassStaticBlock';
    readonly static: true;
    readonly ClassStaticBlockBody: ClassStaticBlockBody;
  }

  // ClassStaticBlockBody :
  //   ClassStaticBlockStatementList
  export interface ClassStaticBlockBody extends BaseParseNode {
    readonly type: 'ClassStaticBlockBody';
    readonly ClassStaticBlockStatementList: ClassStaticBlockStatementList;
  }

  // ClassStaticBlockStatementList :
  //   StatementList?
  export type ClassStaticBlockStatementList =
    | StatementList;

  // A.5 Scripts and Modules
  // https://tc39.es/ecma262/#sec-scripts-and-modules

  // Script :
  //   ScriptBody?
  export interface Script extends BaseParseNode {
    readonly admitsTypeNames?: boolean;
    readonly type: 'Script';
    readonly ScriptBody: ScriptBody | null;
  }

  // ScriptBody :
  //   StatementList
  export interface ScriptBody extends BaseParseNode {
    readonly type: 'ScriptBody';
    readonly StatementList: StatementList;
  }

  // Module :
  //   ModuleBody?
  export interface Module extends BaseParseNode {
    readonly type: 'Module';
    readonly ModuleBody: ModuleBody | null;
    readonly admitsTypeNames: boolean;
    readonly typeNameReferences: { exceptedFromAdmitting?: boolean }[];
    readonly hasTopLevelAwait: boolean;
  }

  // ModuleBody :
  //   ModuleItemList
  export interface ModuleBody extends BaseParseNode {
    readonly type: 'ModuleBody';
    readonly ModuleItemList: ModuleItemList;
  }

  // ModuleItemList :
  //   ModuleItem
  //   ModuleItemList ModuleItem
  export type ModuleItemList = readonly ModuleItem[];

  // ModuleItem :
  //   ImportDeclaration
  //   ExportDeclaration
  //   StatementListItem
  export type ModuleItem =
    | ImportDeclaration
    | ExportDeclaration
    | StatementListItem;

  // ModuleExportName :
  //   IdentifierName
  //   StringLiteral
  export type ModuleExportName =
    | IdentifierName
    | StringLiteral;

  // ImportDeclaration :
  //   `import` ImportClause             FromClause WithClause? `;`
  //   `import` ModuleSpecifier                     WithClause? `;`
  //   `import` `source` ImportedBinding FromClause WithClause? `;`
  export interface ImportDeclaration extends BaseParseNode {
    readonly type: 'ImportDeclaration';
    readonly ModuleSpecifier?: PrimaryExpression;
    readonly Phase: 'source' | 'defer' | 'evaluation';
    readonly ImportClause?: ImportClause;
    readonly ImportedBinding?: ImportedBinding;
    readonly FromClause?: FromClause;
    readonly WithClause?: WithClause;
  }

  // ImportClause :
  //   ImportedDefaultBinding
  //   NameSpaceImport
  //   NamedImports
  //   ImportedDefaultBinding `,` NameSpaceImport
  //   ImportedDefaultBinding `,` NamedImports
  export interface ImportClause extends BaseParseNode {
    readonly type: 'ImportClause';
    readonly ImportedDefaultBinding?: ImportedDefaultBinding;
    readonly NameSpaceImport?: NameSpaceImport;
    readonly NamedImports?: NamedImports;
  }

  // ImportedDefaultBinding :
  //   ImportedBinding
  export interface ImportedDefaultBinding extends BaseParseNode {
    readonly type: 'ImportedDefaultBinding';
    readonly ImportedBinding: ImportedBinding;
  }

  // NameSpaceImport :
  //   `*` `as` ImportedBinding
  export interface NameSpaceImport extends BaseParseNode {
    readonly type: 'NameSpaceImport';
    readonly ImportedBinding: ImportedBinding;
  }

  // NamedImports :
  //   `{` `}`
  //   `{` ImportsList `}`
  //   `{` ImportsList `,` `}`
  export interface NamedImports extends BaseParseNode {
    readonly type: 'NamedImports';
    readonly ImportsList: ImportsList;
  }

  // FromClause :
  //   `from` ModuleSpecifier
  export type FromClause =
    | ModuleSpecifier;

  // ImportsList :
  //   ImportSpecifier
  //   ImportsList `,` ImportSpecifier
  export type ImportsList = readonly ImportSpecifier[];

  // ImportSpecifier :
  //   ImportedBinding
  //   ModuleExportName `as` ImportedBinding
  export interface ImportSpecifier extends BaseParseNode {
    readonly type: 'ImportSpecifier';
    readonly ModuleExportName?: ModuleExportName;
    readonly ImportedBinding: ImportedBinding;
  }

  // ModuleSpecifier :
  //   StringLiteral
  export type ModuleSpecifier =
    | StringLiteral;

  // ImportedBinding :
  //   BindingIdentifier
  export type ImportedBinding =
    | BindingIdentifier;

  // WithClause :
  //   `with` `{` `}`
  //   `with` `{` WithEntries `,`? `}`
  export interface WithClause extends BaseParseNode {
    readonly type: 'WithClause';
    readonly WithEntries: WithEntries;
  }

  // WithEntries :
  //   AttributeKey `:` StringLiteral
  //   AttributeKey `:` StringLiteral `,` WithEntries
  export type WithEntries = readonly WithEntry[];
  export interface WithEntry extends BaseParseNode {
    readonly type: 'WithEntry';
    readonly AttributeKey: AttributeKey;
    readonly AttributeValue: StringLiteral;
  }

  // AttributeKey :
  //   IdentifierName
  //   StringLiteral
  export type AttributeKey =
    | IdentifierName
    | StringLiteral;

  export type ExportDeclaration =
    | ExportDeclaration_Declaration
    | ExportDeclaration_DefaultClass
    | ExportDeclaration_DefaultDeclaration
    | ExportDeclaration_DefaultExpression
    | ExportDeclaration_NamedExports
    | ExportDeclaration_NamedFrom
    | ExportDeclaration_VariableStatement;

  //   `export` ExportFromClause FromClause WithClause?;
  export interface ExportDeclaration_NamedFrom extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly ExportFromClause: ExportFromClauseLike;
    readonly FromClause: FromClause;
    readonly WithClause: undefined | WithClause;
    readonly Phase: 'defer' | 'evaluation';

    readonly AssignmentExpression?: undefined;
    readonly ClassDeclaration?: undefined;
    readonly Declaration?: null;
    readonly Decorators?: null;
    readonly default?: boolean;
    readonly HoistableDeclaration?: undefined;
    readonly NamedExports?: undefined;
    readonly VariableStatement?: undefined;
  }

  //   `export` NamedExports `;`
  export interface ExportDeclaration_NamedExports extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly NamedExports: NamedExports;

    readonly AssignmentExpression?: undefined;
    readonly ClassDeclaration?: undefined;
    readonly Declaration?: null;
    readonly Decorators?: null;
    readonly default?: boolean;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly HoistableDeclaration?: undefined;
    readonly VariableStatement?: undefined;
    readonly WithClause?: undefined;
  }

  //   `export` VariableStatement
  export interface ExportDeclaration_VariableStatement extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly VariableStatement: VariableStatement;

    readonly AssignmentExpression?: undefined;
    readonly ClassDeclaration?: undefined;
    readonly Declaration?: null;
    readonly Decorators?: null;
    readonly default?: boolean;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly HoistableDeclaration?: undefined;
    readonly NamedExports?: undefined;
    readonly WithClause?: undefined;
  }

  //   DecoratorList? `export` Declaration
  export interface ExportDeclaration_Declaration extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly Decorators: readonly Decorator[] | null;
    readonly Declaration: Declaration;

    readonly AssignmentExpression?: undefined;
    readonly ClassDeclaration?: undefined;
    readonly default?: boolean;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly HoistableDeclaration?: undefined;
    readonly NamedExports?: undefined;
    readonly VariableStatement?: undefined;
    readonly WithClause?: undefined;
  }

  //   `export` `default` HoistableDeclaration
  export interface ExportDeclaration_DefaultDeclaration extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly default: true;
    readonly HoistableDeclaration: HoistableDeclaration;

    readonly AssignmentExpression?: undefined;
    readonly ClassDeclaration?: undefined;
    readonly Declaration?: null;
    readonly Decorators?: null;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly NamedExports?: undefined;
    readonly VariableStatement?: undefined;
    readonly WithClause?: undefined;
  }

  //   DecoratorList? `export` `default` ClassDeclaration
  export interface ExportDeclaration_DefaultClass extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly Decorators: readonly Decorator[] | null;
    readonly default: true;
    readonly ClassDeclaration: ClassDeclaration;

    readonly AssignmentExpression?: undefined;
    readonly Declaration?: null;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly HoistableDeclaration?: undefined;
    readonly NamedExports?: undefined;
    readonly VariableStatement?: undefined;
    readonly WithClause?: undefined;
  }

  //   `export` `default` AssignmentExpression `;`
  export interface ExportDeclaration_DefaultExpression extends BaseParseNode {
    readonly type: 'ExportDeclaration';
    readonly default: true;
    readonly AssignmentExpression: AssignmentExpressionOrHigher;

    readonly ClassDeclaration?: undefined;
    readonly Declaration?: null;
    readonly Decorators?: null;
    readonly ExportFromClause?: undefined;
    readonly FromClause?: undefined;
    readonly HoistableDeclaration?: undefined;
    readonly NamedExports?: undefined;
    readonly VariableStatement?: undefined;
    readonly WithClause?: undefined;
  }

  // ExportFromClause :
  //   `*`
  //   `*` as ModuleExportName
  //   NamedExports
  export type ExportFromClauseLike =
    | NamedExports
    | ExportFromClause;

  // ExportFromClause (partial) :
  //   `*`
  //   `*` as ModuleExportName
  export interface ExportFromClause extends BaseParseNode {
    readonly type: 'ExportFromClause';
    readonly ModuleExportName?: ModuleExportName;
  }

  // NamedExports :
  //   `{` `}`
  //   `{` ExportsList `}`
  //   `{` ExportsList `,` `}`
  export interface NamedExports extends BaseParseNode {
    readonly type: 'NamedExports';
    readonly ExportsList: ExportsList;
  }

  // ExportsList :
  //   ExportSpecifier
  //   ExportsList `,` ExportSpecifier
  export type ExportsList = readonly ExportSpecifier[];

  // ExportSpecifier :
  //   ModuleExportName
  //   ModuleExportName `as` ModuleExportName
  export interface ExportSpecifier extends BaseParseNode {
    readonly type: 'ExportSpecifier';
    readonly localName: ModuleExportName;
    readonly exportName: ModuleExportName;
  }

  export type AssignmentPattern = ObjectAssignmentPattern | ArrayAssignmentPattern | AssignmentProperty | AssignmentElement | ParseNode.Elision;
  export type ObjectAssignmentPattern = {
    type: 'ObjectAssignmentPattern';
    AssignmentPropertyList: (AssignmentProperty | AssignmentPattern)[];
    AssignmentRestProperty: AssignmentRestProperty | undefined;
  }
  export type AssignmentProperty = {
    type: 'AssignmentProperty';
    IdentifierReference: ParseNode.IdentifierReference;
    Initializer?: ParseNode.Initializer | null | undefined;
  } | {
    type: 'AssignmentProperty';
    PropertyName: ParseNode.PropertyNameLike | null;
    AssignmentElement: AssignmentElement;
  }
  export type AssignmentElement = {
    type: 'AssignmentElement';
    DestructuringAssignmentTarget: ParseNode.AssignmentExpressionOrHigher;
    Initializer: ParseNode.Initializer | undefined | null;
  }

  export type ArrayAssignmentPattern = {
    type: 'ArrayAssignmentPattern';
    AssignmentElementList: AssignmentElisionElement[];
    AssignmentRestElement: AssignmentRestElement | undefined;
  }
  export type AssignmentElisionElement = ParseNode.Elision | AssignmentElement | AssignmentPattern;
  export type AssignmentRestProperty = {
    type: 'AssignmentRestProperty';
    DestructuringAssignmentTarget: ParseNode.AssignmentExpressionOrHigher;
  }

  // Helpers
  // NON-SPEC

  // Gets all keys of all constituents of a union
  type AllKeysOf<T> = T extends unknown ? keyof T : never;

  // Gets all values for a given key for all constituents of a union
  type AllValuesOf<T, K extends AllKeysOf<T>> = T extends unknown ? K extends keyof T ? T[K] : never : never;

  // NON-SPEC
  /**
   * Used internally to describe a node that is still in the process of being parsed. Unfinished nodes may not yet be
   * fully defined.
   */
  export type Unfinished<T extends ParseNode = ParseNode> = (
    // An unfinished node...

    // ...includes all properties of BaseParseNode
    & {
      type?: T['type'] & ParseNode['type'];
      location: {
        startIndex: number;
        endIndex: number;
        start: { line: number, column: number };
        end: { line: number, column: number };
      };
      strict: boolean;
      sourceText: string;
    }

    // ...includes all properties of all potential types, with each property marked as optional
    & {
      -readonly [K in Exclude<AllKeysOf<T>, 'location' | 'strict' | 'sourceText'>]?: AllValuesOf<T, K>;
    }
  );

  // NON-SPEC
  /**
   * Used internally to indicate a node that has finished parsing.
   */
  export type Finished<T extends BaseParseNode | Unfinished<ParseNode>, K extends T['type'] & ParseNode['type']> =
    T extends Unfinished<ParseNode> ? Extract<ParseNodesByType[K], T> :
    T;
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace ParseNode {
  export type WithStatementListChild =
    | ModuleBody
    | ScriptBody
    | Block
    | CaseClause
    | DefaultClause
    | ClassStaticBlockBody
    | FunctionBody
    | GeneratorBody
    | AsyncBody
    | AsyncGeneratorBody;

  // #region proposal-runtime-types
  // https://github.com/sirisian/proposal-runtime-types #sec-type-grammar
  // The type sublanguage. UnionType and IntersectionType are stored n-ary,
  // since canonicalization treats them as sets; every other node mirrors its
  // spec production. ArrayType and TupleType are the two refinements of the
  // spec's ArrayOrTupleType, and the parenthesized/function-type cover is
  // refined during parsing, so no cover node is materialized.

  export type Type =
    | UnionType
    | IntersectionType
    | SharedType
    | ReferenceType
    | KeyOfType
    | IndexedAccessType
    | PredefinedType
    | LiteralType
    | PatternType
    | RangeType
    | TypeReference
    | ComputedType
    | ArrayType
    | TupleType
    | ObjectType
    | ParenthesizedType
    | ParameterizedType
    | FunctionType;

  // TypeAnnotation : `:` Type
  export interface TypeAnnotation extends BaseParseNode {
    readonly type: 'TypeAnnotation';
    /** proposal-runtime-types (decorators.md): a return position's decorators. */
    readonly Decorators?: readonly Decorator[] | null;
    /**
     * proposal-runtime-types #sec-declared-narrowing: the parameter a NARROWING
     * PREDICATE names, for the second form of |TypeAnnotation| -
     * `: pet is Fish`. Present only in a return position; `Type` is then what a
     * *true* answer proves the named parameter to be, and the signature's own
     * return is `boolean`.
     */
    readonly NarrowsTarget?: string;
    readonly Type: Type;
  }

  // TypeAliasDeclaration :
  //   `type` [no LineTerminator here] BindingIdentifier TypeParameters? `=` Type WhereClauses? `;`
  export interface TypeAliasDeclaration extends BaseParseNode {
    readonly type: 'TypeAliasDeclaration';
    readonly BindingIdentifier: BindingIdentifier;
    readonly TypeParameters: TypeParameters | null;
    readonly Type: Type;
    readonly WhereClauses: readonly WhereClause[] | null;
  }

  // InterfaceDeclaration :
  //   `interface` BindingIdentifier TypeParameters? `{` InterfaceBody? `}`
  // InterfaceMember : TypeMember | OperatorDefinition
  export type InterfaceMember = TypeMember | IndexSignature | OperatorDefinition;
  export interface InterfaceDeclaration extends BaseParseNode {
    readonly type: 'InterfaceDeclaration';
    /** proposal-runtime-types: `partial interface X` extends an existing one. */
    readonly Partial?: boolean;
    readonly BindingIdentifier: BindingIdentifier;
    readonly TypeParameters: TypeParameters | null;
    /** proposal-runtime-types InterfaceHeritage: the types after `extends`, in the order written. */
    readonly Heritage?: readonly Type[];
    readonly InterfaceMemberList: readonly InterfaceMember[];
  }

  // EnumDeclaration :
  //   `enum` BindingIdentifier TypeAnnotation? `{` EnumMemberList? `,`? `}`
  export interface EnumDeclaration extends BaseParseNode {
    readonly type: 'EnumDeclaration';
    /** proposal-runtime-types (decorators.md): `@f enum E { ... }` */
    readonly Decorators?: readonly Decorator[] | null;
    readonly BindingIdentifier: BindingIdentifier;
    readonly TypeAnnotation: TypeAnnotation | null;
    readonly EnumMemberList: readonly EnumMember[];
  }

  // EnumMember : IdentifierName Initializer?
  export interface EnumMember extends BaseParseNode {
    readonly type: 'EnumMember';
    /** proposal-runtime-types (decorators.md): `@f Zero,` */
    readonly Decorators?: readonly Decorator[] | null;
    readonly IdentifierName: IdentifierName;
    readonly Initializer: Initializer | null;
  }

  // MetaDeclaration :
  //   `meta` [no LineTerminator here] TypeName `{` MetaHookList? `}`
  // MetaHook : `default` `=` AssignmentExpression `;` | MethodDefinition
  export type MetaHook = MetaDefaultHook | ClassElement;
  export interface MetaDeclaration extends BaseParseNode {
    readonly type: 'MetaDeclaration';
    readonly TypeName: TypeName;
    /**
     * #sec-meta-declarations:
     * `meta` [no LineTerminator here] TypeName TypeParameters? `{` MetaHookList `}`
     *
     * The production has carried `TypeParameters?` and this node did not, so
     * `meta NumberBounds<T: Ordered.<T>> { … }` - primitivemetadata.md's central
     * worked example - did not parse.
     */
    readonly TypeParameters?: TypeParameters | null;
    readonly MetaHookList: readonly MetaHook[];
  }

  export interface MetaDefaultHook extends BaseParseNode {
    readonly type: 'MetaDefaultHook';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // PrimitiveOperatorDeclaration :
  //   `primitive` [no LineTerminator here] TypeName TypeParameters? `{` OperatorDefinitionList? `}`
  export interface PrimitiveOperatorDeclaration extends BaseParseNode {
    readonly type: 'PrimitiveOperatorDeclaration';
    readonly TypeName: TypeName;
    /** The first list as written. */
    readonly TypeParameters: TypeParameters | null;
    /**
     * #sec-primitive-operator-blocks: each list of the header is decided as a
     * type's `.<...>` is (#sec-type-references), by the type it follows: a
     * pattern over the primitive's COMPONENTS where the primitive declares
     * parameters, and a pattern over METADATA otherwise. So `complex` takes
     * `<_><const T: P>` as `complex.<float64>.<{ phase: 1 }>` takes its
     * component and then its metadata, and `float32`, which declares none,
     * takes `<const D: Dimensions>`.
     */
    readonly ComponentParameters?: TypeParameters | null;
    readonly MetadataParameters?: TypeParameters | null;
    readonly OperatorDefinitionList: readonly OperatorDefinition[];
  }

  // OperatorDefinition :
  //   `static`? `operator` OperatorName OperatorTypeParameters? `(` FormalParameters `)` TypeAnnotation? `{` FunctionBody `}`
  //   `static`? `operator` OperatorName OperatorTypeParameters? `(` FormalParameters `)` TypeAnnotation? `;`
  //   `operator` Type `(` `)` TypeAnnotation? `{` FunctionBody `}`
  //   `*` `operator` `...` `(` `)` TypeAnnotation? `{` GeneratorBody `}`
  //   `*` `operator` `...` `(` `)` TypeAnnotation? `;`
  export interface OperatorDefinition extends BaseParseNode {
    readonly type: 'OperatorDefinition';
    // proposal-runtime-types: 'get' or 'set' for the index accessor pair, absent
    // for every other operator and for a plain `operator[]`.
    readonly AccessorKind?: 'get' | 'set';
    readonly static: boolean;
    readonly OperatorGenerator: boolean;
    readonly OperatorName: string | null;
    readonly Type: Type | null;
    readonly TypeParameters: TypeParameters | null;
    readonly FormalParameters: FormalParameters | null;
    readonly TypeAnnotation: TypeAnnotation | null;
    readonly FunctionBody: FunctionBody | null;
    readonly GeneratorBody: GeneratorBody | null;
  }

  // ClassElement :
  //   `abstract` ClassElementName `(` UniqueFormalParameters `)` TypeAnnotation? `;`
  export interface AbstractMethodDefinition extends BaseParseNode {
    readonly type: 'AbstractMethodDefinition';
    readonly static: false;
    /**
     * Which accessor form this is,
     * where it is one. Part A made `get x(): T;` and `set x(v: T);` abstract
     * members and finished both as this node type - deliberately, so nothing
     * downstream learns a second one - but nothing recorded WHICH, and the
     * member registry is kind-filtered: an abstract getter recorded as a method
     * is invisible to a walk asking for getters.
     */
    readonly Accessor?: 'get' | 'set' | undefined;
    readonly PropertySetParameterList?: undefined;
    readonly ClassElementName: ClassElementName;
    readonly UniqueFormalParameters: FormalParameters;
    readonly TypeAnnotation: TypeAnnotation | null;
  }

  // RelationalExpression :
  //   RelationalExpression [no LineTerminator here] `is` MatchPattern
  //
  // proposal-runtime-types `sec-is-pattern`: the right operand is "widened from
  // |Type| to |MatchPattern|, OF WHICH A |Type| IS ONE FORM, so every existing
  // `is` keeps its parse and its meaning" - which is why `Type` stays on this
  // node and a pattern arrives beside it rather than replacing it. A node with
  // `Type` set is the type pattern, spelled exactly as it was.
  export interface IsExpression extends BaseParseNode {
    readonly type: 'IsExpression';
    readonly Expression: RelationalExpressionOrHigher;
    readonly Type: Type | null;
    readonly Pattern?: MatchPattern | null;
  }

  /**
   * proposal-runtime-types `sec-match-patterns`.
   *
   * The pattern forms get their OWN node kinds rather than reusing
   * `ObjectBindingPattern`/`ArrayBindingPattern`: a binding pattern always binds
   * and admits defaults, while a match pattern TESTS, admits sub-patterns
   * everywhere, has `_` and combinators, and has no defaults - and an absent
   * optional member FAILS a pattern where a binding pattern yields *undefined*.
   */
  /**
   * proposal-runtime-types `sec-match-expression`.
   *
   * `match` is a CONTEXTUAL keyword, a keyword only in positions that are Syntax
   * Errors today. In EXPRESSION position there is no overlap at all, since a
   * call followed by `{` is already a Syntax Error there - which is why this
   * form needs no speculation where most `match` expressions appear.
   */
  export interface MatchExpression extends BaseParseNode {
    readonly type: 'MatchExpression';
    readonly Expression: ParseNode;
    readonly Clauses: readonly MatchClause[];
    /**
     * proposal-runtime-types: `match all`, whose value is EVERY arm that
     * matched rather than the first.
     *
     * A flag rather than a second node type, because the two share their clause
     * list, their patterns, their guards and their bodies - so everything that
     * walks a MatchExpression should keep walking both, and a second type would
     * silently miss one.
     */
    readonly All: boolean;
  }
  export interface MatchClause extends BaseParseNode {
    readonly type: 'MatchClause';
    /** *null* for a `default` clause, which matches anything and must be last. */
    readonly Pattern: MatchPattern | null;
    readonly Guard: ParseNode | null;
    readonly Body: ParseNode;
    readonly IsThrow: boolean;
    /** A BLOCK arm, whose value is its final expression statement or *void*. */
    readonly IsBlock: boolean;
  }

  /**
   * proposal-runtime-types decorators.md: `const e = @f Composite([0]);`
   *
   * A decorator on an ordinary expression. Which context fires is decided by
   * the VALUE the expression produces, not by its syntax - an array-backed
   * composite is `Reflect.Tuple` and an object-backed one `Reflect.Record`,
   * which is the same split the composites' intern key carries.
   */
  export interface DecoratedExpression extends BaseParseNode {
    readonly type: 'DecoratedExpression';
    readonly Decorators: readonly Decorator[];
    readonly Expression: ParseNode;
  }

  export type MatchPattern =
    | MatchOrPattern
    | MatchAndPattern
    | MatchNotPattern
    | MatchWildcardPattern
    | MatchBindingPattern
    | MatchLiteralPattern
    | MatchInterpolationPattern
    | MatchObjectPattern
    | MatchArrayPattern
    | MatchRangePattern
    | MatchRegExpPattern
    | MatchExtractorPattern
    | MatchJuxtapositionPattern
    | MatchExtendsPattern
    | MatchTypePattern;

  export interface MatchOrPattern extends BaseParseNode {
    readonly type: 'MatchOrPattern';
    readonly Left: MatchPattern;
    readonly Right: MatchPattern;
  }
  export interface MatchAndPattern extends BaseParseNode {
    readonly type: 'MatchAndPattern';
    readonly Left: MatchPattern;
    readonly Right: MatchPattern;
  }
  export interface MatchNotPattern extends BaseParseNode {
    readonly type: 'MatchNotPattern';
    readonly Operand: MatchPattern;
  }
  /**
   * `let x`, `const x`, or either with a type annotation.
   *
   * "A binding always matches and always binds - and it is written with `let` or
   * `const` because an unadorned name is a CONSTANT to compare against, not a
   * binding site."
   */
  export interface MatchBindingPattern extends BaseParseNode {
    readonly type: 'MatchBindingPattern';
    readonly Name: string;
    readonly IsConst: boolean;
    readonly TypeAnnotation: Type | null;
  }
  /** `_`: matches anything, binds nothing. */
  export interface MatchWildcardPattern extends BaseParseNode {
    readonly type: 'MatchWildcardPattern';
  }
  /** A literal, compared by MatchConstant with the bare-zero rule. */
  export interface MatchLiteralPattern extends BaseParseNode {
    readonly type: 'MatchLiteralPattern';
    readonly Template?: boolean;
    readonly Literal: ParseNode;
    /** Whether the source wrote a bare `0` rather than `+0` or `-0`. */
    readonly BareZero: boolean;
  }
  /** `${expr}`: evaluates and compares, the escape hatch from every other rule. */
  export interface MatchInterpolationPattern extends BaseParseNode {
    readonly type: 'MatchInterpolationPattern';
    readonly Expression: ParseNode;
  }
  /** A type, tested by IsOfType - the form every existing `is` already had. */
  /** `extends TypePattern` tests a Type Object, not membership of a value. */
  export interface MatchExtendsPattern extends BaseParseNode {
    readonly type: 'MatchExtendsPattern';
    readonly Type: Type;
    readonly Captures: readonly CaptureBinding[];
  }
  export interface MatchTypePattern extends BaseParseNode {
    readonly type: 'MatchTypePattern';
    readonly Type: Type;
  }
  /** `{ key: pattern, ... }`: presence by `in`, then the sub-pattern. */
  export interface MatchObjectPattern extends BaseParseNode {
    readonly type: 'MatchObjectPattern';
    readonly Properties: readonly MatchProperty[];
    /** `...let rest`: the remaining own enumerable members, as an object. */
    readonly Rest?: MatchBindingPattern | null;
  }
  export interface MatchProperty extends BaseParseNode {
    readonly type: 'MatchProperty';
    readonly Key: string | PropertyName;
    readonly Pattern: MatchPattern;
  }
  /** `[p1, p2, ...]`: matched through ITERATION, not an array test. */
  export interface MatchArrayPattern extends BaseParseNode {
    readonly type: 'MatchArrayPattern';
    readonly Elements: readonly MatchPattern[];
    readonly Rest?: MatchBindingPattern | null;
  }
  /** A range literal, matched by containment. */
  export interface MatchRangePattern extends BaseParseNode {
    readonly type: 'MatchRangePattern';
    readonly Range: ParseNode;
  }
  /**
   * `Expr(p1, p2, ...)`: matched through `Expr`'s `[Symbol.customMatcher]`.
   *
   * The typed protocol is "a method, usually static, from the subject to a
   * tuple or `null`": *null* is no match, a tuple is a match whose elements the
   * sub-patterns match positionally, and a COUNT MISMATCH is a runtime
   * TypeError - "so an extractor reached through `any` fails loudly rather than
   * part-matching".
   */
  export interface MatchExtractorPattern extends BaseParseNode {
    readonly type: 'MatchExtractorPattern';
    readonly Head: ParseNode;
    readonly Elements: readonly MatchPattern[];
  }
  /**
   * A JUXTAPOSITION, `P { x: let n }`: a head that denotes a type, followed by
   * an object pattern. #sec-match-patterns gives the production as
   * `MatchNamePattern ObjectMatchPattern`.
   *
   * The bracketed form is admitted only where an element is something a |Type|
   * cannot express, since `P [x]` otherwise reads as an |IndexedAccessType|.
   */
  export interface MatchJuxtapositionPattern extends BaseParseNode {
    readonly type: 'MatchJuxtapositionPattern';
    readonly Head: ParseNode;
    readonly Shape: MatchObjectPattern | MatchArrayPattern;
  }
  /** A regular expression literal, matched against the ENTIRE subject. */
  export interface MatchRegExpPattern extends BaseParseNode {
    readonly type: 'MatchRegExpPattern';
    readonly RegExp: RegularExpressionLiteral;
    readonly Shape: MatchObjectPattern | null;
  }

  // RelationalExpression :
  //   RelationalExpression `:=` Type
  export interface TypedConversionExpression extends BaseParseNode {
    readonly type: 'TypedConversionExpression';
    readonly Expression: RelationalExpressionOrHigher;
    readonly Type: Type;
  }

  // TypeOperatorExpression :
  //   `type` [no LineTerminator here] Type
  export interface TypeOperatorExpression extends BaseParseNode {
    readonly type: 'TypeOperatorExpression';
    readonly Type: Type;
  }

  // MemberExpression : MemberExpression TypeArguments
  // CallExpression : CallExpression TypeArguments
  export interface TypeArgumentsExpression extends BaseParseNode {
    readonly type: 'TypeArgumentsExpression';
    readonly Expression: LeftHandSideExpression;
    readonly TypeArguments: TypeArguments;
  }

  // TypedInitializer : `:=` AssignmentExpression
  export interface TypedInitializer extends BaseParseNode {
    readonly type: 'TypedInitializer';
    readonly AssignmentExpression: AssignmentExpressionOrHigher;
  }

  // UnionType : IntersectionType / UnionType `|` IntersectionType
  export interface UnionType extends BaseParseNode {
    readonly type: 'UnionType';
    readonly Types: readonly Type[];
  }

  // IntersectionType : PrimaryType / IntersectionType `&` PrimaryType
  export interface IntersectionType extends BaseParseNode {
    readonly type: 'IntersectionType';
    readonly Types: readonly Type[];
  }

  // PrimaryType : `shared` PrimaryType
  export interface SharedType extends BaseParseNode {
    readonly type: 'SharedType';
    readonly Type: Type;
  }

  // ReferenceType : `ref` PrimaryType
  export interface ReferenceType extends BaseParseNode {
    readonly type: 'ReferenceType';
    readonly Type: Type;
  }

  // KeyOfType : `keyof` PrimaryType
  export interface KeyOfType extends BaseParseNode {
    readonly type: 'KeyOfType';
    readonly Type: Type;
  }

  // IndexedAccessType : PostfixType `[` Type `]`
  // Indexed access `T[K]` is the type of the members of `T` named by the keys `K`.
  export interface IndexedAccessType extends BaseParseNode {
    readonly type: 'IndexedAccessType';
    readonly ObjectType: Type;
    readonly IndexType: Type;
  }

  // PredefinedType : one of `void` `null`
  export interface PredefinedType extends BaseParseNode {
    readonly type: 'PredefinedType';
    readonly keyword: 'void' | 'null';
  }

  // PatternType : RegularExpressionLiteral
  //
  // proposal-runtime-types (table-metadata-values): a pattern is a metadata
  // value, carried as its SOURCE and FLAGS rather than as a RegExp object, so
  // that one pattern written in two modules is one type. It is a sibling of
  // LiteralType rather than a kind of it, because a literal type's identity is
  // SameValue over a Value and a pattern's is its source and flags.
  export interface PatternType extends BaseParseNode {
    readonly type: 'PatternType';
    readonly Source: string;
    readonly Flags: string;
  }

  // RangeType : the range family, in type position
  //
  // proposal-runtime-types (table-metadata-values): a range is a metadata value,
  // carried as its ENDPOINTS AND BOUNDS rather than as a Range object, so that
  // one range written in two modules is one type. A sibling of PatternType for
  // the same reason: its identity is the shape, the bound at each endpoint the
  // shape has, and SameValue at each endpoint's value.
  export interface RangeType extends BaseParseNode {
    readonly type: 'RangeType';
    readonly RangeTypeStart: LiteralType | null;
    readonly RangeTypeEnd: LiteralType | null;
    readonly RangeTypeStartBound: RangeBound | null;
    readonly RangeTypeEndBound: RangeBound | null;
  }

  // LiteralType : NumericLiteral / `-` NumericLiteral / StringLiteral / `true` / `false`
  export interface LiteralType extends BaseParseNode {
    readonly type: 'LiteralType';
    readonly kind: 'number' | 'bigint' | 'imaginary' | 'string' | 'boolean';
    readonly SourceText?: string;
    readonly value: number | bigint | string | boolean;
    readonly negated: boolean;
  }

  // TypeName : IdentifierReference / TypeName `.` IdentifierName
  export interface TypeName extends BaseParseNode {
    readonly type: 'TypeName';
    readonly IdentifierReference: IdentifierReference;
    readonly MemberNames: readonly IdentifierName[];
  }

  // TypeReference : TypeName TypeArguments?
  export interface TypeReference extends BaseParseNode {
    readonly type: 'TypeReference';
    readonly TypeName: TypeName;
    readonly TypeArguments: TypeArguments | null;
  }

  /**
   * A parameterization whose operand is
   * any |PostfixType|, not only a |TypeName|.
   *
   * `TypeReference : TypeName TypeArguments?` attaches arguments to a NAME and
   * once, so every type that is not a bare name was unparameterizable inline:
   * an array, a generic application, an indexed access, a parenthesized type, a
   * function type, and an already-parameterized type. Each could be
   * parameterized the moment it was given a name, which made the rule turn on
   * whether a type had been named.
   */
  export interface ParameterizedType extends BaseParseNode {
    readonly type: 'ParameterizedType';
    readonly BaseType: Type;
    readonly TypeArguments: TypeArguments;
  }

  // TypeArguments : `.<` TypeArgumentList `,`? `>`
  export interface TypeArguments extends BaseParseNode {
    readonly type: 'TypeArguments';
    readonly TypeArgumentList: readonly Type[];
  }

  // ComputedType : TypeReference Arguments / ComputedType Arguments
  export interface ComputedType extends BaseParseNode {
    readonly type: 'ComputedType';
    readonly Callee: TypeReference | ComputedType;
    readonly Arguments: Arguments;
  }

  // ArrayOrTupleType : `[` `]` TypeArguments? / `[` ArrayExtent `]` TypeArguments
  export interface ArrayType extends BaseParseNode {
    readonly type: 'ArrayType';
    readonly ArrayExtent: AssignmentExpressionOrHigher | null;
    readonly TypeArguments: TypeArguments | null;
  }

  // ArrayOrTupleType : `[` TupleElementList `,`? `]`
  export interface TupleType extends BaseParseNode {
    readonly type: 'TupleType';
    readonly TupleElementList: readonly TupleElement[];
  }

  // TupleElement : Type Initializer? / `...` Type
  export interface TupleElement extends BaseParseNode {
    readonly type: 'TupleElement';
    readonly Type: Type;
    readonly Initializer: Initializer | null;
    readonly Rest: boolean;
  }

  // ObjectType : `{` TypeMemberList? TypeMemberSeparator? `}`
  export interface ObjectType extends BaseParseNode {
    readonly type: 'ObjectType';
    readonly TypeMemberList: readonly (TypeMember | IndexSignature)[];
  }

  // TypeMember : PropertyName `?`? TypeAnnotation Initializer? / PropertyName `?`? MethodSignature
  export interface TypeMember extends BaseParseNode {
    readonly Construct?: true;
    readonly type: 'TypeMember';
    /**
     * *null* for a CALL SIGNATURE (#sec-object-types): a MethodSignature with no
     * name. An object type of call signatures alone denotes the function type
     * they form, `{ (uint32): uint32 }` being `(uint32) => uint32` in braces.
     */
    readonly PropertyName: PropertyNameLike | null;
    readonly Readonly: boolean;
    readonly Optional: boolean;
    readonly TypeAnnotation: TypeAnnotation | null;
    readonly Initializer: Initializer | null;
    readonly MethodSignature: MethodSignature | null;
  }

  // IndexSignature : `[` BindingIdentifier TypeAnnotation `]` TypeAnnotation
  export interface IndexSignature extends BaseParseNode {
    readonly type: 'IndexSignature';
    readonly BindingIdentifier: BindingIdentifier;
    readonly KeyTypeAnnotation: TypeAnnotation;
    readonly ValueTypeAnnotation: TypeAnnotation;
  }

  // MethodSignature : TypeParameters? `(` FunctionTypeParameterList? `,`? `)` TypeAnnotation?
  export interface MethodSignature extends BaseParseNode {
    readonly type: 'MethodSignature';
    readonly TypeParameters: TypeParameters | null;
    readonly FunctionTypeParameterList: readonly FunctionTypeParameter[];
    readonly TypeAnnotation: TypeAnnotation | null;
    readonly WhereClauses?: readonly WhereClause[] | null;
  }

  // FunctionType : FunctionTypeParameters `=>` Type
  export interface FunctionType extends BaseParseNode {
    readonly Construct?: true;
    readonly type: 'FunctionType';
    /**
     * proposal-runtime-types #sec-function-types: `<T>(x: T) => T` is the type
     * of a GENERIC function; *null* where the type declares no parameters.
     */
    readonly TypeParameters: TypeParameters | null;
    readonly FunctionTypeParameterList: readonly FunctionTypeParameter[];
    readonly ReturnType: Type;
  }

  // FunctionTypeParameter : `ref`? Type / `ref`? BindingIdentifier `?`? TypeAnnotation
  //                       / `...` BindingIdentifier TypeAnnotation / `...` Type
  export interface FunctionTypeParameter extends BaseParseNode {
    readonly type: 'FunctionTypeParameter';
    readonly Ref: boolean;
    readonly Rest: boolean;
    /** proposal-runtime-types: a parameter default in a function type, `(a: uint8 = 1) => void`. */
    readonly Initializer: Expression | null;
    // proposal-runtime-types: true when this is a leading `this` parameter, whose
    // annotation supplies the signature's [[ThisType]] and is not an ordinary
    // parameter of the type.
    readonly IsThis: boolean;
    readonly BindingIdentifier: BindingIdentifier | null;
    readonly Optional: boolean;
    readonly TypeAnnotation: TypeAnnotation | null;
    readonly Type: Type | null;
  }

  // ParenthesizedType : `(` Type `)`
  export interface ParenthesizedType extends BaseParseNode {
    readonly type: 'ParenthesizedType';
    readonly Type: Type;
  }

  // TypeParameters : `<` GenericEntryList `,`? `>`
  export interface TypeParameters extends BaseParseNode {
    readonly type: 'TypeParameters';
    /**
     * The PARAMETERS of the list - its |TypeParameter| entries - in order. A
     * specialization list has none, and a mixed list has only its binders, so
     * every reader of a primary declaration's parameters reads this field
     * unchanged.
     */
    readonly TypeParameterList: readonly TypeParameter[];
    /**
     * proposal-runtime-types #sec-specialization-lists: the ARGUMENTS of the
     * list - fixed arguments, the wildcard `_`, and captures - in order. Kept
     * apart from TypeParameterList rather than interleaved with it, so that a
     * walker visiting every child visits each binder once.
     */
    readonly SpecializationEntryList?: readonly SpecializationEntry[];
    /**
     * Which of the two lists each entry of the written list went to, in source
     * order: the full |GenericEntryList| is recovered by taking the next item
     * of TypeParameterList for `'parameter'` and of SpecializationEntryList for
     * `'argument'`.
     */
    readonly EntryKinds?: readonly ('parameter' | 'argument')[];
    /**
     * #sec-type-parameters-static-semantics-early-errors: a PARAMETER LIST has
     * only |TypeParameter|s, a SPECIALIZATION LIST none (including `<>`), and
     * a MIXED LIST both.
     */
    readonly ListKind?: 'parameters' | 'specialization' | 'mixed';
    /** #sec-collectcaptures: every |CaptureBinding| of the list, in source order. */
    readonly Captures?: readonly CaptureBinding[];
  }

  /**
   * Where a |TypeParameters| stands, which decides what kind of list it may be
   * (#sec-type-parameters-static-semantics-early-errors): a function, method,
   * or operator may write a mixed list, a selector-prefixed overload; a class,
   * interface, alias, partial, or primitive block has one primary per family
   * and may not; and an expression, a signature, a meta declaration, or an
   * accessor declares parameters only.
   */
  export type GenericListContext =
    | 'function' | 'method' | 'operator'
    | 'class' | 'interface' | 'alias' | 'partial' | 'primitive'
    | 'expression' | 'signature' | 'meta' | 'accessor';

  // SpecializationEntry : Type / CaptureBinding / `...` CaptureBinding
  export interface SpecializationEntry extends BaseParseNode {
    readonly type: 'SpecializationEntry';
    /**
     * The entry's pattern: a |Type| (the wildcard `_` being the |TypeReference|
     * of that name) or a |CaptureBinding|, whose IsVariadic records the `...`.
     */
    readonly Pattern: Type | CaptureBinding;
  }

  // CaptureBinding :
  //   `const` BindingIdentifier TypeParameterHoles? TypeParameterDomain? TypeParameterConstraint?
  /**
   * proposal-runtime-types #sec-specialization-lists: a CAPTURE, binding the
   * argument that stands in its position while a specialization list is
   * matched. It may stand as a specialization entry, as a type argument of a
   * nested application (positionally or under the nested constructor's own
   * parameter name, which rides on the node as ArgumentName does on a type),
   * as the extent of an array type, or as a tuple element.
   */
  export interface CaptureBinding extends BaseParseNode {
    readonly type: 'CaptureBinding';
    readonly BindingIdentifier: BindingIdentifier;
    /** The count of `_` holes: a capture of a higher-kinded position. */
    readonly Arity: number;
    /** The written domain, or *null* where the capture takes its slot's (#sec-collectcaptures). */
    readonly TypeParameterDomain: Type | null;
    /** The `extends` bound on a type capture, or *null*. */
    readonly TypeParameterConstraint: Type | null;
    /** Written `...const X`: the capture binds the tuple of a run. */
    readonly IsVariadic: boolean;
  }

  // TypeParameter : BindingIdentifier TypeParameterConstraint? TypeParameterDefault?
  export interface TypeParameter extends BaseParseNode {
    /**
     * proposal-runtime-types #sec-parameterkind: for a higher-kinded parameter,
     * whether its domain is WRITTEN `type`. The checker refuses one that is not,
     * as the type error the operation's throw is.
     */
    HigherKindedDomainWritten?: boolean;
    readonly type: 'TypeParameter';
    readonly BindingIdentifier: BindingIdentifier;
    /**
     * proposal-runtime-types #sec-type-parameters: the VarianceModifier this
     * parameter was declared with, or *undefined* where it carries none - which
     * #sec-generic-variance makes invariant, "the conservative default".
     */
    readonly Variance?: 'covariant' | 'contravariant';
    /**
     * proposal-runtime-types #sec-higher-kinded-parameters: the count of `_`
     * holes after the name. 0 is an ordinary parameter standing for a type; n
     * > 0 is a higher-kinded parameter standing for a generic declaration of n
     * parameters, which is not itself a type.
     */
    readonly Arity?: number;
    readonly TypeParameterConstraint: Type | null;
    /**
     * A VALUE parameter: its domain is not `type` (#sec-parameter-kinds). When
     * *true*, TypeParameterConstraint is the domain; when *false*, it is the
     * `extends` bound or *null* - the spec's EffectiveConstraint either way.
     */
    readonly IsValueParameter: boolean;
    /** The written domain, `type` in `T: type` and `uint32` in `N: uint32`. */
    readonly TypeParameterDomain?: Type;
    /**
     * proposal-runtime-types #sec-type-parameters: declared with `...` - a
     * VARIADIC parameter, collecting any number of arguments into a tuple
     * (#sec-variadic-parameters). Its constraint is the type of what it
     * collects, as a rest parameter's annotation is.
     */
    readonly IsVariadic: boolean;
    readonly TypeParameterDefault: Type | null;
  }

  // WhereClause : `where` RefinementPredicate
  /**
   * #sec-checked-contracts: "Within a |WhereClause|
   * of a function declaration, `return` is a |PrimaryExpression| denoting the
   * value the function returns. It is a Syntax Error for `return` to occur as an
   * expression anywhere else, which costs nothing, since the token is
   * ungrammatical in expression position today and no program can be using it."
   */
  export interface ContractReturn extends BaseParseNode {
    readonly type: 'ContractReturn';
  }

  export interface WhereClause extends BaseParseNode {
    readonly type: 'WhereClause';
    readonly RefinementPredicate: RefinementPredicate;
  }

  // RefinementPredicate : AssignmentExpression / `if` `(` AssignmentExpression `)` `{` RefinementPredicate `}` (`else` `{` RefinementPredicate `}`)?
  export type RefinementPredicate = AssignmentExpressionOrHigher | ConditionalRefinement;

  export interface ConditionalRefinement extends BaseParseNode {
    readonly type: 'ConditionalRefinement';
    readonly Test: AssignmentExpressionOrHigher;
    readonly Consequent: RefinementPredicate;
    readonly Alternate: RefinementPredicate | null;
  }
  // #endregion proposal-runtime-types
}

/** https://tc39.es/ecma262/multipage/text-processing.html#sec-patterns */
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace ParseNode.RegExp {
  export interface NodeWithPosition {
    readonly position: number;
  }
  export interface Pattern {
    readonly type: 'Pattern';
    readonly Disjunction: Disjunction;
    readonly capturingGroups: readonly { readonly GroupName: string | undefined, readonly position: number }[];
  }
  export interface Disjunction {
    readonly type: 'Disjunction';
    readonly Alternative: Alternative;
    readonly Disjunction: Disjunction | undefined;
  }
  export interface Alternative {
    readonly type: 'Alternative';
    readonly Term: readonly Term[];
  }
  export type Term = Term_Assertion | Term_Atom;
  export interface Term_Assertion {
    readonly type: 'Term';
    readonly production: 'Assertion';
    readonly Assertion: Assertion;
  }
  export interface Term_Atom {
    readonly type: 'Term';
    readonly production: 'Atom';
    readonly Atom: Atom;
    readonly Quantifier: Quantifier | undefined;
    readonly leftCapturingParenthesesBefore: number;
    readonly capturingParenthesesWithin: number;
  }
  export type Assertion = Assertion_Plain | Assertion_LookaheadOrLookbehind;
  export interface Assertion_Plain {
    readonly type: 'Assertion';
    readonly production: '^' | '$' | 'b' | 'B' | 'A' | 'z';
  }
  export interface Assertion_LookaheadOrLookbehind {
    readonly type: 'Assertion';
    readonly production: '?=' | '?!' | '?<=' | '?<!';
    readonly Disjunction: Disjunction;
  }
  export interface Quantifier {
    readonly type: 'Quantifier';
    readonly QuantifierPrefix: QuantifierPrefix;
    readonly QuestionMark: boolean;
  }
  export type QuantifierPrefix = QuantifierPrefix_Plain | QuantifierPrefix_Count;
  export interface QuantifierPrefix_Plain {
    readonly type: 'QuantifierPrefix';
    readonly production: '*' | '+' | '?';
  }
  export interface QuantifierPrefix_Count {
    readonly type: 'QuantifierPrefix';
    readonly production: '{}';
    readonly DecimalDigits_a: number;
    readonly DecimalDigits_b: number | undefined;
  }
  export type Atom = Atom_PatternCharacter | Atom_Dot | Atom_AtomEscape | Atom_CharacterClass | Atom_Group | Atom_Modifier;
  export interface Atom_PatternCharacter {
    readonly type: 'Atom';
    readonly production: 'PatternCharacter'
    readonly PatternCharacter: Character;
  }
  export interface Atom_Dot {
    readonly type: 'Atom';
    readonly production: '.';
  }
  export interface Atom_AtomEscape {
    readonly type: 'Atom';
    readonly production: 'AtomEscape';
    readonly AtomEscape: AtomEscape;
  }
  export interface Atom_CharacterClass {
    readonly type: 'Atom';
    readonly production: 'CharacterClass';
    readonly CharacterClass: CharacterClass;
  }
  export interface Atom_Group {
    readonly type: 'Atom';
    readonly production: 'Group';
    readonly leftCapturingParenthesesBefore: number;
    readonly GroupSpecifier: string | undefined;
    readonly Disjunction: Disjunction;
  }
  export interface Atom_Modifier {
    readonly type: 'Atom';
    readonly production: 'Modifier';
    readonly leftCapturingParenthesesBefore: number;
    readonly Disjunction: Disjunction;
    readonly AddModifiers: RegularExpressionModifiers | undefined;
    readonly RemoveModifiers: RegularExpressionModifiers | undefined;
  }
  export type RegularExpressionModifier = 'i' | 'm' | 's';
  export type RegularExpressionModifiers = readonly RegularExpressionModifier[];
  export type AtomEscape = AtomEscape_DecimalEscape | AtomEscape_CharacterClassEscape | AtomEscape_CharacterEscape | AtomEscape_CaptureGroupName;
  export interface AtomEscape_DecimalEscape {
    readonly type: 'AtomEscape';
    readonly production: 'DecimalEscape';
    readonly DecimalEscape: DecimalEscape;
  }
  export interface AtomEscape_CharacterClassEscape {
    readonly type: 'AtomEscape';
    readonly production: 'CharacterClassEscape';
    readonly CharacterClassEscape: CharacterClassEscape;
  }
  export interface AtomEscape_CharacterEscape {
    readonly type: 'AtomEscape';
    readonly production: 'CharacterEscape';
    readonly CharacterEscape: CharacterEscape;
  }
  export interface AtomEscape_CaptureGroupName extends NodeWithPosition {
    readonly type: 'AtomEscape';
    readonly production: 'CaptureGroupName';
    readonly GroupName: string;
    readonly groupSpecifiersThatMatchSelf: readonly ParseNode.RegExp.Atom_Group[];
  }
  export type CharacterEscape = CharacterEscape_ControlEscape | CharacterEscape_AsciiLetter | CharacterEscape_0 | CharacterEscape_HexEscapeSequence | CharacterEscape_RegExpUnicodeEscapeSequence | CharacterEscape_IdentityEscape;
  export interface CharacterEscape_ControlEscape {
    readonly type: 'CharacterEscape';
    readonly production: 'ControlEscape';
    readonly ControlEscape: 'f' | 'n' | 'r' | 't' | 'v';
  }
  export interface CharacterEscape_AsciiLetter {
    readonly type: 'CharacterEscape';
    readonly production: 'AsciiLetter';
    readonly AsciiLetter: string;
  }
  export interface CharacterEscape_0 {
    readonly type: 'CharacterEscape';
    readonly production: '0';
  }
  export interface CharacterEscape_HexEscapeSequence {
    readonly type: 'CharacterEscape';
    readonly production: 'HexEscapeSequence';
    readonly HexEscapeSequence: HexEscapeSequence;
  }
  export interface CharacterEscape_RegExpUnicodeEscapeSequence {
    readonly type: 'CharacterEscape';
    readonly production: 'RegExpUnicodeEscapeSequence';
    readonly RegExpUnicodeEscapeSequence: RegExpUnicodeEscapeSequence;
  }
  export interface CharacterEscape_IdentityEscape {
    readonly type: 'CharacterEscape';
    readonly production: 'IdentityEscape';
    readonly IdentityEscape: Character;
  }
  export interface RegExpUnicodeEscapeSequence {
    readonly type: 'RegExpUnicodeEscapeSequence';
    readonly CodePoint?: number;
    readonly HexLeadSurrogate?: number | undefined;
    readonly HexTrailSurrogate?: number | undefined;
    readonly Hex4Digits?: number | undefined;
  }
  export interface DecimalEscape {
    readonly type: 'DecimalEscape';
    readonly position: number;
    readonly value: number;
  }
  export type CharacterClassEscape = CharacterClassEscape_Plain | CharacterClassEscape_UnicodePropertyValue;
  export interface CharacterClassEscape_Plain {
    readonly type: 'CharacterClassEscape';
    readonly production: 'd' | 'D' | 's' | 'S' | 'w' | 'W';
  }
  export interface CharacterClassEscape_UnicodePropertyValue {
    readonly type: 'CharacterClassEscape';
    readonly production: 'p' | 'P';
    readonly UnicodePropertyValueExpression: UnicodePropertyValueExpression;
  }
  export type UnicodePropertyValueExpression = UnicodePropertyValueExpression_Eq | UnicodePropertyValueExpression_Lone;
  export interface UnicodePropertyValueExpression_Eq {
    readonly type: 'UnicodePropertyValueExpression';
    readonly production: '=';
    readonly UnicodePropertyName: string;
    readonly UnicodePropertyValue: string;
  }
  export interface UnicodePropertyValueExpression_Lone {
    readonly type: 'UnicodePropertyValueExpression';
    readonly production: 'Lone';
    readonly LoneUnicodePropertyNameOrValue: string;
  }
  export interface CharacterClass {
    readonly type: 'CharacterClass';
    readonly invert: boolean;
    readonly ClassContents: ClassContents;
  }
  export type ClassContents = ClassContents_Empty | ClassContents_NonUnicodeSetMode | ClassContents_UnicodeSetMode;
  export interface ClassContents_Empty {
    readonly type: 'ClassContents';
    readonly production: 'Empty';
  }
  export interface ClassContents_UnicodeSetMode {
    readonly type: 'ClassContents';
    readonly production: 'ClassSetExpression';
    readonly ClassSetExpression: ClassSetExpression;
  }
  export interface ClassContents_NonUnicodeSetMode {
    readonly type: 'ClassContents';
    readonly production: 'NonEmptyClassRanges';
    readonly NonemptyClassRanges: NonEmptyClassRanges;
  }
  export type NonEmptyClassRanges = readonly ClassRange[];
  /** NON-SPEC */
  export type ClassRange = ClassAtom | readonly [start: ClassAtom, end: ClassAtom];
  export type ClassAtom = ClassAtom_Dash | ClassAtom_SourceCharacter | ClassAtom_ClassEscape;
  export interface ClassAtom_Dash {
    readonly type: 'ClassAtom';
    readonly production: '-';
  }
  export interface ClassAtom_SourceCharacter {
    readonly type: 'ClassAtom';
    readonly production: 'SourceCharacter';
    readonly SourceCharacter: string;
  }
  export interface ClassAtom_ClassEscape {
    readonly type: 'ClassAtom';
    readonly production: 'ClassEscape';
    readonly ClassEscape: ClassEscape;
  }
  export type ClassEscape = ClassEscape_Plain | ClassEscape_CharacterClassEscape | ClassEscape_CharacterEscape;
  export interface ClassEscape_Plain {
    readonly type: 'ClassEscape';
    readonly production: 'b' | '-';
  }
  export interface ClassEscape_CharacterClassEscape {
    readonly type: 'ClassEscape';
    readonly production: 'CharacterClassEscape';
    readonly CharacterClassEscape: CharacterClassEscape;
  }
  export interface ClassEscape_CharacterEscape {
    readonly type: 'ClassEscape';
    readonly production: 'CharacterEscape';
    readonly CharacterEscape: CharacterEscape;
  }
  export type ClassSetExpression = ClassUnion | ClassIntersection | ClassSubtraction;
  export interface ClassUnion {
    readonly type: 'ClassUnion';
    readonly union: readonly (ClassSetRange | ClassSetOperand)[];
  }
  export interface ClassIntersection {
    readonly type: 'ClassIntersection';
    readonly operands: readonly ClassSetOperand[];
  }
  export interface ClassSubtraction {
    readonly type: 'ClassSubtraction';
    readonly operands: readonly ClassSetOperand[];
  }
  export interface ClassSetRange {
    readonly type: 'ClassSetRange';
    readonly left: ClassSetCharacter;
    readonly right: ClassSetCharacter;
  }
  export type ClassSetOperand = ClassSetOperand_NestedClass | ClassSetOperand_ClassStringDisjunction | ClassSetOperand_ClassSetCharacter;
  export interface ClassSetOperand_NestedClass {
    readonly type: 'ClassSetOperand';
    readonly production: 'NestedClass';
    readonly NestedClass: NestedClass;
  }
  export interface ClassSetOperand_ClassStringDisjunction {
    readonly type: 'ClassSetOperand';
    readonly production: 'ClassStringDisjunction';
    readonly ClassStringDisjunction: ClassStringDisjunction;
  }
  export interface ClassSetOperand_ClassSetCharacter {
    readonly type: 'ClassSetOperand';
    readonly production: 'ClassSetCharacter';
    readonly ClassSetCharacter: ClassSetCharacter;
  }
  export type NestedClass = NestedClass_ClassContents | NestedClass_CharacterClassEscape;
  export interface NestedClass_ClassContents {
    readonly type: 'NestedClass';
    readonly production: 'ClassContents';
    readonly ClassContents: ClassContents;
    readonly invert: boolean;
  }
  export interface NestedClass_CharacterClassEscape {
    readonly type: 'NestedClass';
    readonly production: 'CharacterClassEscape';
    readonly CharacterClassEscape: CharacterClassEscape;
  }
  export interface ClassStringDisjunction {
    readonly type: 'ClassStringDisjunction';
    readonly ClassString: ClassSetCharacter[][];
  }
  export type ClassString = string;

  // For UnicodeCharacter:
  //     [lookahead ∉ ClassSetReservedDoublePunctuator] SourceCharacter but not ClassSetSyntaxCharacter
  //     \ ClassSetReservedPunctuator
  //     \b
  // For CharacterEscape:
  //     \ CharacterEscape[+UnicodeMode]
  export type ClassSetCharacter = ClassSetCharacter_UnicodeCharacter | ClassSetCharacter_CharacterEscape;
  export interface ClassSetCharacter_UnicodeCharacter {
    readonly type: 'ClassSetCharacter';
    readonly production: 'UnicodeCharacter';
    readonly UnicodeCharacter: UnicodeCharacter;
  }
  export interface ClassSetCharacter_CharacterEscape {
    readonly type: 'ClassSetCharacter';
    readonly production: 'CharacterEscape';
    readonly CharacterEscape: CharacterEscape;
  }

  // Not in RegExp section
  export interface HexEscapeSequence {
    readonly type: 'HexEscapeSequence';
    readonly HexDigit_a: string;
    readonly HexDigit_b: string;
  }

}

export type ParseNode =
  | ParseNode.ContractReturn
  | ParseNode.ConstantExpression
  | ParseNode.ModedRegion
  | ParseNode.PipelineExpression
  | ParseNode.TopicReference
  | ParseNode.DoExpression
  | ParseNode.PrivateIdentifier
  | ParseNode.IdentifierName
  | ParseNode.IdentifierReference
  | ParseNode.BindingIdentifier
  | ParseNode.LabelIdentifier
  | ParseNode.PropertyName
  | ParseNode.ThisExpression
  | ParseNode.NullLiteral
  | ParseNode.BooleanLiteral
  | ParseNode.NumericLiteral
  | ParseNode.StringLiteral
  | ParseNode.Elision
  | ParseNode.ArrayLiteral
  | ParseNode.SpreadElement
  | ParseNode.ObjectLiteral
  | ParseNode.PropertyDefinition
  | ParseNode.CoverInitializedName
  | ParseNode.MethodDefinition
  | ParseNode.FunctionDeclaration
  | ParseNode.FunctionExpression
  | ParseNode.FunctionBody
  | ParseNode.ArrowFunction
  | ParseNode.ExpressionBody
  | ParseNode.ConciseBody
  | ParseNode.GeneratorDeclaration
  | ParseNode.GeneratorExpression
  | ParseNode.GeneratorMethod
  | ParseNode.GeneratorBody
  | ParseNode.YieldExpression
  | ParseNode.AsyncGeneratorDeclaration
  | ParseNode.AsyncGeneratorExpression
  | ParseNode.AsyncGeneratorMethod
  | ParseNode.AsyncGeneratorBody
  | ParseNode.Decorator
  | ParseNode.ClassDeclaration
  | ParseNode.ClassExpression
  | ParseNode.ClassTail
  | ParseNode.FieldDefinition
  | ParseNode.ClassStaticBlock
  | ParseNode.ClassStaticBlockBody
  | ParseNode.AsyncFunctionDeclaration
  | ParseNode.AsyncFunctionExpression
  | ParseNode.AsyncMethod
  | ParseNode.AsyncBody
  | ParseNode.AsyncArrowFunction
  | ParseNode.AsyncConciseBody
  | ParseNode.RegularExpressionLiteral
  | ParseNode.CoverParenthesizedExpressionAndArrowParameterList
  | ParseNode.ParenthesizedExpression
  | ParseNode.SuperProperty
  | ParseNode.SuperProperty
  | ParseNode.NewTarget
  | ParseNode.ImportMeta
  | ParseNode.MemberExpression
  | ParseNode.NewExpression
  | ParseNode.TargetTypedNew
  | ParseNode.SuperCall
  | ParseNode.ImportCall
  | ParseNode.CallExpression
  | ParseNode.TemplateLiteral
  | ParseNode.TaggedTemplateExpression
  | ParseNode.OptionalExpression
  | ParseNode.OptionalChain
  | ParseNode.AssignmentRestElement
  | ParseNode.NamedArgument
  | ParseNode.UpdateExpression
  | ParseNode.AwaitExpression
  | ParseNode.UnaryExpression
  | ParseNode.RefExpression
  | ParseNode.RefRebindingStatement
  | ParseNode.ExponentiationExpression
  | ParseNode.MultiplicativeExpression
  | ParseNode.AdditiveExpression
  | ParseNode.ShiftExpression
  | ParseNode.RelationalExpression
  | ParseNode.EqualityExpression
  | ParseNode.BitwiseANDExpression
  | ParseNode.BitwiseXORExpression
  | ParseNode.BitwiseORExpression
  | ParseNode.LogicalANDExpression
  | ParseNode.LogicalORExpression
  | ParseNode.CoalesceExpression
  | ParseNode.ConditionalExpression
  | ParseNode.RangeExpression
  | ParseNode.AssignmentExpression
  | ParseNode.CommaOperator
  | ParseNode.LexicalDeclaration
  | ParseNode.UsingDeclaration
  | ParseNode.AwaitUsingDeclaration
  | ParseNode.LexicalBinding
  | ParseNode.ObjectBindingPattern
  | ParseNode.ArrayBindingPattern
  | ParseNode.BindingRestProperty
  | ParseNode.BindingProperty
  | ParseNode.BindingRestElement
  | ParseNode.BindingElement
  | ParseNode.SingleNameBinding
  | ParseNode.Block
  | ParseNode.VariableStatement
  | ParseNode.VariableDeclaration
  | ParseNode.EmptyStatement
  | ParseNode.ExpressionStatement
  | ParseNode.IfStatement
  | ParseNode.DoWhileStatement
  | ParseNode.WhileStatement
  | ParseNode.ForStatement
  | ParseNode.ForInStatement
  | ParseNode.ForOfStatement
  | ParseNode.ForDeclaration
  | ParseNode.ForBinding
  | ParseNode.ForAwaitStatement
  | ParseNode.SwitchStatement
  | ParseNode.CaseBlock
  | ParseNode.CaseClause
  | ParseNode.DefaultClause
  | ParseNode.ContinueStatement
  | ParseNode.BreakStatement
  | ParseNode.ReturnStatement
  | ParseNode.WithStatement
  | ParseNode.LabelledStatement
  | ParseNode.ThrowStatement
  | ParseNode.TryStatement
  | ParseNode.Catch
  | ParseNode.DebuggerStatement
  | ParseNode.ImportDeclaration
  | ParseNode.ImportClause
  | ParseNode.ImportedDefaultBinding
  | ParseNode.NameSpaceImport
  | ParseNode.NamedImports
  | ParseNode.ImportSpecifier
  | ParseNode.WithClause
  | ParseNode.WithEntry
  | ParseNode.ExportDeclaration
  | ParseNode.ExportFromClause
  | ParseNode.NamedExports
  | ParseNode.ExportSpecifier
  | ParseNode.Script
  | ParseNode.ScriptBody
  | ParseNode.Module
  | ParseNode.ModuleBody
  // proposal-runtime-types
  | ParseNode.TypeAnnotation
  | ParseNode.TypedInitializer
  | ParseNode.TypeAliasDeclaration
  | ParseNode.InterfaceDeclaration
  | ParseNode.EnumDeclaration
  | ParseNode.EnumMember
  | ParseNode.MetaDeclaration
  | ParseNode.MetaDefaultHook
  | ParseNode.PrimitiveOperatorDeclaration
  | ParseNode.OperatorDefinition
  | ParseNode.AbstractMethodDefinition
  | ParseNode.IsExpression
  | ParseNode.TypedConversionExpression
  | ParseNode.TypeOperatorExpression
  | ParseNode.TypeArgumentsExpression
  | ParseNode.UnionType
  | ParseNode.IntersectionType
  | ParseNode.SharedType
  | ParseNode.ReferenceType
  | ParseNode.KeyOfType
  | ParseNode.IndexedAccessType
  | ParseNode.ParameterizedType
  | ParseNode.PredefinedType
  | ParseNode.LiteralType
  | ParseNode.PatternType
  | ParseNode.RangeType
  | ParseNode.TypeName
  | ParseNode.TypeReference
  | ParseNode.TypeArguments
  | ParseNode.ComputedType
  | ParseNode.ArrayType
  | ParseNode.TupleType
  | ParseNode.TupleElement
  | ParseNode.ObjectType
  | ParseNode.TypeMember
  | ParseNode.IndexSignature
  | ParseNode.MethodSignature
  | ParseNode.FunctionType
  | ParseNode.FunctionTypeParameter
  | ParseNode.ParenthesizedType
  | ParseNode.TypeParameters
  | ParseNode.TypeParameter
  | ParseNode.SpecializationEntry
  | ParseNode.CaptureBinding
  | ParseNode.WhereClause
  | ParseNode.ConditionalRefinement
  | ParseNode.MatchObjectPattern
  | ParseNode.MatchProperty
  | ParseNode.MatchArrayPattern
  | ParseNode.MatchRangePattern
  | ParseNode.MatchRegExpPattern
  | ParseNode.MatchExtractorPattern
  | ParseNode.MatchJuxtapositionPattern
  | ParseNode.MatchExpression
  | ParseNode.DecoratedExpression
  | ParseNode.MatchClause
  // proposal-runtime-types `sec-match-patterns`
  | ParseNode.MatchOrPattern
  | ParseNode.MatchAndPattern
  | ParseNode.MatchNotPattern
  | ParseNode.MatchWildcardPattern
  | ParseNode.MatchBindingPattern
  | ParseNode.MatchLiteralPattern
  | ParseNode.MatchInterpolationPattern
  | ParseNode.MatchExtendsPattern
  | ParseNode.MatchTypePattern;

/**
 * A type that contains a mapping of {@link ParseNode} type names to their corresponding {@link ParseNode} type.
 *
 * You can use `ParseNodesByType[T]` instead of a conditional type like `Extract<ParseNode, { type: T }>` which is often
 * more expensive and can complicate assignability checks.
 */
export type ParseNodesByType = {
  [N in ParseNode as N['type']]: N;
};
