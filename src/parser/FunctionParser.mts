import { ExpressionVarDeclarations, IsSimpleParameterList } from '../static-semantics/all.mts';
import { type Mutable } from '../utils/language.mts';
import { Throw } from '../host-defined/error-messages.mts';
import { getDeclarations, type ArrowInfo } from './Scope.mts';
import { isReservedWordStrict, Token } from './tokens.mts';
import { IdentifierParser } from './IdentifierParser.mts';
import type { ParseNode, ParseNodesByType } from './ParseNode.mts';
import { surroundingAgent } from '#self';

export enum FunctionKind {
  NORMAL = 0,
  ASYNC = 1,
}

interface ArrowParameterConversions {
  // proposal-runtime-types
  'BindingElement': ParseNode.BindingElement;
  'SingleNameBinding': ParseNode.SingleNameBinding;
  'IdentifierReference': ParseNode.SingleNameBinding;
  'BindingRestElement': ParseNode.BindingRestElement;
  'Elision': ParseNode.Elision;
  'ArrayLiteral': ParseNode.BindingElement;
  'ObjectLiteral': ParseNode.BindingElement;
  'AssignmentExpression': ParseNode.SingleNameBinding | ParseNode.BindingElement;
  'CoverInitializedName': ParseNode.SingleNameBinding;
  'PropertyDefinition': ParseNode.BindingRestProperty | ParseNode.BindingProperty;
  'SpreadElement': ParseNode.BindingRestElement;
  'AssignmentRestElement': ParseNode.BindingRestElement;
}

type ConvertArrowParameterResult<T> =
  T extends keyof ArrowParameterConversions ? ArrowParameterConversions[T] : never;

interface ConciseBodyInfo {
  'ConciseBody': ParseNode.ConciseBodyLike;
  'AsyncConciseBody': ParseNode.AsyncConciseBodyLike;
}

export abstract class FunctionParser extends IdentifierParser {
  /**
   * proposal-runtime-types: `return` statements with an operand seen inside the class constructor
   * currently being parsed, or null when not in one. Read by the class-body
   * early-error pass, which is the first point that knows whether the class is
   * typed - an annotation may appear AFTER the constructor.
   *
   * These live on `FunctionParser` because it is the lowest class all three
   * users descend from: the collector is filled in `StatementParser`, scoped in
   * `FunctionParser`, and consumed in `ExpressionParser`.
   */
  protected constructorReturns: ParseNode.ReturnStatement[] | null = null;

  /** Set by a constructor's parse just before its body; consumed by `parseFunctionBody`. */
  protected nextBodyIsConstructor = false;

  /** The collector `parseFunctionBody` just finished with, for its caller to read. */
  protected lastConstructorReturns: ParseNode.ReturnStatement[] | null = null;

  /** Declared here because a FORMAL PARAMETER may carry decorators (decorators.md) and the list parser lives further down the hierarchy. */
  protected abstract parseDecorators(): ParseNode.Decorator[] | null;

  abstract parseStatementList(token: string | Token, directives?: readonly string[]): ParseNode.StatementList;

  abstract parseAssignmentExpression(): ParseNode.AssignmentExpressionOrHigher;

  abstract parseBindingElement(options?: { allowTypedInitializer?: boolean, allowOptionalMarker?: boolean, ref?: boolean }): ParseNode.BindingElementLike;

  // proposal-runtime-types: implemented by TypeParser further up the mixin chain.
  abstract parseTypeAnnotation(allowDecorators?: boolean): ParseNode.TypeAnnotation;

  abstract parseTypedInitializer(): ParseNode.TypedInitializer;

  abstract parseTypeParameters(dotted?: boolean, context?: ParseNode.GenericListContext): ParseNode.TypeParameters;

  abstract parseBindingRestElement(): ParseNode.BindingRestElement;

  // FunctionDeclaration :
  //   `function` BindingIdentifier `(` FormalParameters `)` `{` FunctionBody `}`
  //   [+Default] `function` `(` FormalParameters `)` `{` FunctionBody `}`
  // FunctionExpression :
  //   `function` BindingIdentifier? `(` FormalParameters `)` `{` FunctionBody `}`
  // GeneratorDeclaration :
  //   `function` `*` BindingIdentifier `(` FormalParameters `)` `{` GeneratorBody `}`
  //   [+Default] `function` `*` `(` FormalParameters `)` `{` GeneratorBody `}`
  // GeneratorExpression :
  //   `function` BindingIdentifier? `(` FormalParameters `)` `{` GeneratorBody `}`
  // AsyncGeneratorDeclaration :
  //   `async` `function` `*` BindingIdentifier `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  //   [+Default] `async` `function` `*` `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  // AsyncGeneratorExpression :
  //   `async` `function` BindingIdentifier? `(` FormalParameters `)` `{` AsyncGeneratorBody `}`
  // AsyncFunctionDeclaration :
  //   `async` `function` BindingIdentifier `(` FormalParameters `)` `{` FunctionBody `}`
  //   [+Default] `async` `function` `(` FormalParameters `)` `{` AsyncBody `}`
  // Async`FunctionExpression :
  //   `async` `function` BindingIdentifier? `(` FormalParameters `)` `{` AsyncBody `}`
  parseFunction(isExpression: boolean, kind: FunctionKind) {
    const isAsync = kind === FunctionKind.ASYNC;
    const node = this.startNode<ParseNode.FunctionLike>();
    if (isAsync) {
      this.expect('async');
    }
    this.expect(Token.FUNCTION);
    const isGenerator = this.eat(Token.MUL);
    const genericNoName = surroundingAgent.feature('runtime-types') && this.test(Token.LT);
    if (!this.test(Token.LPAREN) && !genericNoName) {
      node.BindingIdentifier = this.scope.with({
        await: isExpression ? false : undefined,
        yield: isExpression ? false : undefined,
      }, () => this.parseBindingIdentifier());
      if (!isExpression) {
        this.scope.declare(node.BindingIdentifier, 'function');
      }
    } else if (isExpression === false && !this.scope.isDefault() && !genericNoName) {
      this.unexpected();
    } else {
      node.BindingIdentifier = null;
    }

    // proposal-runtime-types: a function may declare type parameters,
    // `function id<T>(x: T): T`, applied with `.<...>` at the call site. Parsed
    // only under the feature, before the formal parameter list.
    if (surroundingAgent.feature('runtime-types') && this.test(Token.LT)) {
      (node as Mutable<ParseNode.FunctionDeclaration>).TypeParameters = this.parseTypeParameters(false, isExpression ? 'expression' : 'function');
    }

    this.scope.with({
      default: false,
      await: isAsync,
      yield: isGenerator,
      lexical: true,
      variable: true,
      variableFunctions: true,
      parameters: false,
      classStaticBlock: false,
      newTarget: true,
    }, () => {
      this.scope.arrowInfoStack.push(null);
      this.scope.declareTypeParameters((node as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters);

      node.FormalParameters = this.parseFormalParameters();

      // proposal-runtime-types #sec-annotations-on-the-remaining-function-forms
      if (surroundingAgent.feature('runtime-types') && this.test(Token.COLON)) {
        node.TypeAnnotation = this.parseTypeAnnotation(true);
      }

      // proposal-runtime-types #sec-checked-contracts: "A function
      // declaration may carry `where` clauses ... between its return annotation
      // and its body. On an ordinary function they are the compile-time bound
      // over its generic parameters." The clause was implemented for dependent
      // record types and nowhere else, so this form - the one
      // #sec-check-elision names, and the one README's own
      // `where U <= Unit.Hour` uses - was a Syntax Error.
      if (surroundingAgent.feature('runtime-types') && this.test('where')) {
        (node as { WhereClauses?: ParseNode.WhereClause[] }).WhereClauses = this.parseWhereClauses(true);
      }

      // #sec-callable-overload-contracts: an OWNER - a declaration whose list holds
      // binders only - may omit its body: `function read<T: type>(): T;`
      // declares the labels and generic contract its cases keep, and an
      // application no case matches is then no viable overload. Nothing else
      // may omit a body.
      let body: ParseNode.FunctionBodyLike;
      if (surroundingAgent.feature('runtime-types') && !isExpression && this.test(Token.SEMICOLON)) {
        const list = (node as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters;
        if (!list || list.ListKind !== 'parameters' || isAsync || isGenerator) {
          this.raise(Throw.SyntaxError('$1', 'only an owner, whose generic list declares parameters only, may omit its body; give this function a body'));
        }
        const empty = this.startNode<ParseNode.FunctionBody>();
        this.expect(Token.SEMICOLON);
        (empty as unknown as { FunctionStatementList: ParseNode[] }).FunctionStatementList = [];
        body = this.finishNode(empty, 'FunctionBody') as ParseNode.FunctionBodyLike;
        (node as { BodylessOwner?: boolean }).BodylessOwner = true;
      } else {
        body = this.parseFunctionBody(isAsync, isGenerator, false);
      }
      this.setFunctionBodyGeneric(node, body.type, body);

      if (node.BindingIdentifier) {
        if (body.strict && (node.BindingIdentifier.name === 'eval' || node.BindingIdentifier.name === 'arguments' || isReservedWordStrict(node.BindingIdentifier.name))) {
          const bindingName = node.BindingIdentifier.name;
          this.addEarlyError(() => Throw.SyntaxError('$1 cannot be used as an identifier in strict mode', bindingName), node.BindingIdentifier);
        }
        if (isExpression) {
          if (this.scope.hasYield() && node.BindingIdentifier.name === 'yield') {
            this.addEarlyError(() => Throw.SyntaxError('yield cannot be used as an identifier inside generator functions'), node.BindingIdentifier);
          }
          if (this.scope.hasAwait() && node.BindingIdentifier.name === 'await') {
            this.addEarlyError(() => Throw.SyntaxError('await cannot be used as an identifier inside async functions'), node.BindingIdentifier);
          }
        }
      }

      this.validateFormalParameters(node.FormalParameters, body);

      this.scope.arrowInfoStack.pop();
    });

    const name = `${isAsync ? 'Async' : ''}${isGenerator ? 'Generator' : 'Function'}${isExpression ? 'Expression' : 'Declaration'}` as const;
    return this.finishNode(node, name);
  }

  private setFunctionBodyGeneric<T extends ParseNode.FunctionBodyLike['type']>(node: { [P in T]?: ParseNodesByType[T] }, type: T, body: ParseNodesByType[T]) {
    node[type] = body;
  }

  validateFormalParameters(parameters: ParseNode.FormalParameters, body: ParseNode.FunctionBodyLike | ParseNode.ConciseBody | ParseNode.AsyncConciseBody, wantsUnique = false) {
    // proposal-runtime-types README "Rest Parameters": "Two rests with
    // nothing typed between them are an error, since there is no boundary
    // between them and no assignment more right than another." An untyped rest
    // admits everything, so two adjacent rests where EITHER is untyped have no
    // boundary a type can draw - the first takes every argument, always - and
    // the README's own worked examples rely on the refusal. Two adjacent TYPED
    // rests stay legal (the design's `f(...a: [].<uint32>, ...b: [].<uint32>,
    // c)` example), split greedily by their element types.
    if (surroundingAgent.feature('runtime-types')) {
      for (let i = 0; i + 1 < parameters.length; i += 1) {
        const here = parameters[i]!;
        const next = parameters[i + 1]!;
        if (here.type === 'BindingRestElement' && next.type === 'BindingRestElement') {
          const typedHere = (here as { TypeAnnotation?: unknown }).TypeAnnotation;
          const typedNext = (next as { TypeAnnotation?: unknown }).TypeAnnotation;
          if (!typedHere || !typedNext) {
            this.addEarlyError(() => Throw.SyntaxError('$1', 'two rests with nothing typed between them have no boundary'), next);
          }
        }
      }
    }
    // #sec-expression-variables: a `var` in the block of a `do` expression or of
    // an arm of a `match` in a parameter has no body to be declared in, since the
    // one it would reach is the one being declared.
    parameters.flatMap((parameter) => ExpressionVarDeclarations(parameter, true)).forEach((declaration) => {
      this.addEarlyError(() => Throw.SyntaxError('a var declaration may not appear in an expression in a parameter'), declaration);
    });
    const isStrict = body.strict;
    const hasStrictDirective = body.directives && body.directives.includes('use strict');
    if (wantsUnique === false && !IsSimpleParameterList(parameters)) {
      wantsUnique = true;
    }

    if (hasStrictDirective) {
      parameters.forEach((p) => {
        // proposal-runtime-types (references extension): a `ref` parameter
        // makes the list non-simple (see IsSimpleParameterList), so it joins
        // defaults and patterns in refusing the directive.
        if (p.type !== 'SingleNameBinding' || p.Initializer || p.Ref === true) {
          this.addEarlyError(() => Throw.SyntaxError('Non-simple parameter cannot be used with "use strict" directive'), p);
        }
      });
    }

    const names = new Set();
    getDeclarations(parameters)
      .forEach((d) => {
        if (isStrict) {
          if (d.name === 'arguments' || d.name === 'eval') {
            this.addEarlyError(() => Throw.SyntaxError('$1 cannot be used as an identifier in strict mode', d.name), d.node);
          }
          if (isReservedWordStrict(d.name)) {
            this.addEarlyError(() => Throw.SyntaxError('$1 cannot be used as an identifier in strict mode', d.name), d.node);
          }
        }
        if (isStrict || wantsUnique) {
          if (names.has(d.name)) {
            this.addEarlyError(() => Throw.SyntaxError('Identifier has already been declared'), d.node);
          } else {
            names.add(d.name);
          }
        }
      });
  }

  convertArrowParameter<T extends ParseNode>(node: T): ConvertArrowParameterResult<T['type']>;

  convertArrowParameter(node: ParseNode) {
    switch (node.type) {
      case 'IdentifierReference': {
        const BindingIdentifier = this.repurpose(node, 'BindingIdentifier');
        const SingleNameBinding = this.startNode<ParseNode.SingleNameBinding>(node);
        SingleNameBinding.BindingIdentifier = BindingIdentifier;
        SingleNameBinding.Initializer = null;
        this.scope.declare(node, 'parameter');
        return this.finishNode(SingleNameBinding, 'SingleNameBinding');
      }
      case 'NamedArgument': {
        // `async (a: uint8) => a` is first
        // parsed as a CALL - `async(...)` - and inside a call `a: uint8` is a
        // NAMED ARGUMENT. Refining the cover to an AsyncArrowHead has to turn
        // that back into an annotated parameter, and did not: the node reached
        // `getDeclarations`, which has no case for it, and the engine threw
        // `OutOfRange.nonExhaustive` - a RangeError from an internal
        // exhaustiveness check rather than any diagnostic.
        //
        // A NamedArgument carries its annotation as an EXPRESSION (`uint8`
        // parsed as an IdentifierReference), and a parameter needs a
        // TypeAnnotation, so the refinement is a re-read rather than a
        // relabelling and there is no expression-to-type helper to do it.
        //
        // Reported as a Syntax Error until that refinement exists. This rejects
        // exactly the programs that already failed - the crash was a rejection
        // too - and says why, which the RangeError did not. The form is legal
        // per sec-annotations-on-the-remaining-function-forms, so this is an interim, not a rule.
        const candidate = (node as unknown as { TypeCandidate?: ParseNode.Type }).TypeCandidate;
        if (!candidate) {
          // The text after the colon was not a type, so this was a genuine
          // named argument in a position that turned out to be an arrow head.
          this.addEarlyError(() => Throw.SyntaxError(
            'an async arrow parameter must be a binding, optionally with a type annotation',
          ));
        }
        const ident = this.startNode<ParseNode.BindingIdentifier>(node);
        (ident as { name?: string }).name = (node as unknown as { Name: string }).Name;
        const BindingIdentifier = this.finishNode(ident, 'BindingIdentifier');
        const SingleNameBinding = this.startNode<ParseNode.SingleNameBinding>(node);
        SingleNameBinding.BindingIdentifier = BindingIdentifier;
        // `a: T = 5` was read as a named argument that stores to T.
        SingleNameBinding.Initializer = node.AssignmentExpression.type === 'AssignmentExpression' && node.AssignmentExpression.AssignmentOperator === '='
          ? node.AssignmentExpression.AssignmentExpression : null;
        if (candidate) {
          const ann = this.startNode<ParseNode.TypeAnnotation>(node);
          (ann as { Type?: ParseNode.Type }).Type = candidate;
          SingleNameBinding.TypeAnnotation = this.finishNode(ann, 'TypeAnnotation');
        }
        this.scope.declare(BindingIdentifier as unknown as ParseNode, 'parameter');
        return this.finishNode(SingleNameBinding, 'SingleNameBinding');
      }
      case 'BindingRestElement':
      case 'BindingElement':
        this.scope.declare(node, 'parameter');
        return node;
      case 'SingleNameBinding':
        // proposal-runtime-types: an annotated parameter was already built as a
        // binding inside the cover; it only needs its declaration.
        this.scope.declare(node, 'parameter');
        return node;
      // proposal-runtime-types #sec-reference-syntax: `async (ref a) => {}`
      // reaches the arrow through the call cover, so the head was parsed as
      // Arguments and the ref parameter arrives as a RefExpression argument.
      // Refinement turns it into the ref SingleNameBinding the direct
      // parenthesized cover builds; an operand that is not a plain name has no
      // parameter reading and is refused.
      case 'RefExpression': {
        if (node.Expression.type !== 'IdentifierReference') {
          this.addEarlyError(() => Throw.SyntaxError('A ref parameter must be a single name'), node);
          return node;
        }
        const BindingIdentifier = this.repurpose(node.Expression, 'BindingIdentifier');
        const SingleNameBinding = this.startNode<ParseNode.SingleNameBinding>(node);
        SingleNameBinding.BindingIdentifier = BindingIdentifier;
        SingleNameBinding.Initializer = null;
        SingleNameBinding.Ref = true;
        this.scope.declare(node.Expression, 'parameter');
        return this.finishNode(SingleNameBinding, 'SingleNameBinding');
      }
      case 'Elision':
        return node;
      case 'ArrayLiteral': {
        const { TypeAnnotation } = node;
        const BindingPattern = this.repurpose(node, 'ArrayBindingPattern', (asNew, asOld, asPartial) => {
          const BindingElementList: Mutable<ParseNode.BindingElementList> = [];
          asNew.BindingElementList = BindingElementList;
          for (const [i, p] of asOld.ElementList.entries()) {
            const c = this.convertArrowParameter(p);
            if (c.type === 'BindingRestElement') {
              if (i !== asOld.ElementList.length - 1) {
                this.addEarlyError(() => Throw.SyntaxError('Rest element must be last element'), c);
              }
              asNew.BindingRestElement = c;
            } else {
              BindingElementList.push(c);
            }
          }
          delete asPartial.ElementList;
          delete asPartial.TypeAnnotation;
        });
        const BindingElement = this.startNode<ParseNode.BindingElement>(node);
        BindingElement.BindingPattern = BindingPattern;
        if (TypeAnnotation) BindingElement.TypeAnnotation = TypeAnnotation;
        BindingElement.Initializer = null;
        return this.finishNode(BindingElement, 'BindingElement');
      }
      case 'ObjectLiteral': {
        const { TypeAnnotation } = node;
        const BindingPattern = this.repurpose(node, 'ObjectBindingPattern', (asNew, asOld, asPartial) => {
          const BindingPropertyList: Mutable<ParseNode.BindingPropertyList> = [];
          asNew.BindingPropertyList = BindingPropertyList;
          for (const p of asOld.PropertyDefinitionList) {
            const c = this.convertArrowParameter(p);
            if (c.type === 'BindingRestProperty') {
              asNew.BindingRestProperty = c;
            } else {
              BindingPropertyList.push(c);
            }
          }
          delete asPartial.PropertyDefinitionList;
          delete asPartial.TypeAnnotation;
        });
        const BindingElement = this.startNode<ParseNode.BindingElement>(node);
        BindingElement.BindingPattern = BindingPattern;
        if (TypeAnnotation) BindingElement.TypeAnnotation = TypeAnnotation;
        BindingElement.Initializer = null;
        return this.finishNode(BindingElement, 'BindingElement');
      }
      case 'AssignmentExpression': {
        const result = this.convertArrowParameter(node.LeftHandSideExpression) as ParseNode.Unfinished<ParseNode.SingleNameBinding | ParseNode.BindingElement>;
        result.Initializer = node.AssignmentExpression;
        return result as ParseNode.SingleNameBinding | ParseNode.BindingElement;
      }
      case 'CoverInitializedName': {
        const SingleNameBinding = this.repurpose(node, 'SingleNameBinding', (asNew, asOld, asPartial) => {
          asNew.BindingIdentifier = this.repurpose(asOld.IdentifierReference, 'BindingIdentifier');
          delete asPartial.IdentifierReference;
        });
        this.scope.declare(SingleNameBinding, 'parameter');
        return SingleNameBinding;
      }
      case 'PropertyDefinition': {
        let BindingProperty: ParseNode.BindingProperty | ParseNode.BindingRestProperty;
        if (node.PropertyName === null) {
          if (node.AssignmentExpression.type !== 'IdentifierReference') return this.unexpected(node.AssignmentExpression);
          BindingProperty = this.repurpose(node, 'BindingRestProperty', (asNew, asOld, asPartial) => {
            asNew.BindingIdentifier = this.repurpose(asOld.AssignmentExpression, 'BindingIdentifier');
            delete asPartial.AssignmentExpression;
          });
        } else {
          BindingProperty = this.repurpose(node, 'BindingProperty', (asNew, asOld, asPartial) => {
            asNew.BindingElement = this.convertArrowParameter(asOld.AssignmentExpression);
            delete asPartial.AssignmentExpression;
          });
        }
        this.scope.declare(node, 'parameter');
        return BindingProperty;
      }
      case 'SpreadElement':
      case 'AssignmentRestElement': {
        const BindingRestElement = this.repurpose(node, 'BindingRestElement', (asNew, asOld, asPartial) => {
          const { AssignmentExpression } = asOld;
          if (AssignmentExpression.type === 'AssignmentExpression') {
            this.addEarlyError(() => Throw.SyntaxError('Invalid assignment in rest element'), node);
          } else if (AssignmentExpression.type === 'IdentifierReference') {
            asNew.BindingIdentifier = this.repurpose(AssignmentExpression, 'BindingIdentifier');
          } else {
            asNew.BindingPattern = this.convertArrowParameter(AssignmentExpression).BindingPattern;
          }
          // The cover kept the rest's annotation; the binding is where it lives.
          // A SpreadElement (a call-site spread) has none, hence the read.
          const covered = asOld as { TypeAnnotation?: ParseNode.TypeAnnotation | null };
          if (covered.TypeAnnotation) {
            asNew.TypeAnnotation = covered.TypeAnnotation;
          }
          delete asPartial.AssignmentExpression;
        });
        this.scope.declare(BindingRestElement, 'parameter');
        return BindingRestElement;
      }
      default:
        return this.unexpected(node);
    }
  }

  parseArrowFunction(node: ParseNode.Unfinished<ParseNode.ArrowFunction | ParseNode.AsyncArrowFunction>, { arrowInfo, Arguments }: { arrowInfo?: ArrowInfo, Arguments: ParseNode.CoverParenthesizedExpressionAndArrowParameterList['Arguments'] }, kind: FunctionKind): ParseNode.ArrowFunction | ParseNode.AsyncArrowFunction {
    const isAsync = kind === FunctionKind.ASYNC;
    this.expect(Token.ARROW);
    if (arrowInfo) {
      const beforeArrow = <T extends { location: { startIndex: number } }>(nodes: readonly T[]) => nodes
        .filter((n) => n.location.startIndex < this.currentToken.startIndex);
      beforeArrow(arrowInfo.awaitExpressions).forEach((e) => {
        this.addEarlyError(() => Throw.SyntaxError('await cannot be used inside parameters of arrow functions'), e);
      });
      beforeArrow(arrowInfo.yieldExpressions).forEach((e) => {
        this.addEarlyError(() => Throw.SyntaxError('yield cannot be used inside parameters of arrow functions'), e);
      });
      if (isAsync) {
        beforeArrow(arrowInfo.awaitIdentifiers).forEach((e) => {
          this.addEarlyError(() => Throw.SyntaxError('await cannot be used as an identifier inside parameters of async functions'), e);
        });
      }
    }
    this.scope.with({
      default: false,
      lexical: true,
      variable: true,
      variableFunctions: true,
    }, () => {
      if (node.TypeParameters) this.scope.declareTypeParameters(node.TypeParameters);
      node.ArrowParameters = this.scope.with({
        parameters: true,
      }, () => Arguments.map((p) => this.convertArrowParameter(p)));
      this.scope.enterArrowBody();
      const body = this.parseConciseBody(isAsync);
      this.scope.exitArrowBody();
      this.validateFormalParameters(node.ArrowParameters, body, true);
      let bodyType: 'ConciseBody' | 'AsyncConciseBody';
      if (body.type === 'FunctionBody') {
        bodyType = 'ConciseBody';
      } else if (body.type === 'AsyncBody') {
        bodyType = 'AsyncConciseBody';
      } else {
        bodyType = body.type;
      }
      this.setConciseBodyGeneric(node, bodyType, body);
    });
    return this.finishNode(node, `${isAsync ? 'Async' : ''}ArrowFunction`);
  }

  private setConciseBodyGeneric<T extends 'ConciseBody' | 'AsyncConciseBody'>(node: { [P in T]?: ConciseBodyInfo[T] }, type: T, body: ConciseBodyInfo[T]) {
    node[type] = body;
  }

  parseConciseBody(isAsync: boolean): ParseNode.ConciseBody | ParseNode.FunctionBody | ParseNode.AsyncConciseBody | ParseNode.AsyncBody {
    if (this.test(Token.LBRACE)) {
      return this.parseFunctionBody(isAsync, false, true) as ParseNode.FunctionBody | ParseNode.AsyncBody;
    }
    const asyncBody = this.startNode<ParseNode.ConciseBody | ParseNode.AsyncConciseBody>();
    const exprBody = this.startNode<ParseNode.ExpressionBody>();
    // The body of an arrow function in a parameter's default is no part of that parameter.
    this.scope.with({ await: isAsync, parameters: false }, () => {
      exprBody.AssignmentExpression = this.parseAssignmentExpression();
    });
    asyncBody.ExpressionBody = this.finishNode(exprBody, 'ExpressionBody');
    return this.finishNode(asyncBody, `${isAsync ? 'Async' : ''}ConciseBody`);
  }

  // FormalParameter : `ref`? BindingElement
  // proposal-runtime-types: `ref` is contextual, consumed only when what
  // follows can begin a BindingElement, so a parameter named `ref` still works.
  parseFormalParameter(): ParseNode.FormalParameter {
    // proposal-runtime-types decorators.md: `d(@f a: uint32)` — a parameter
    // carries its own decorators, which take the ClassMethodParameter,
    // ClassSetterParameter, ClassOperatorParameter, or FunctionParameter
    // context depending on what declares the parameter list.
    let parameterDecorators: readonly ParseNode.Decorator[] | null = null;
    if (surroundingAgent.feature('runtime-types') && this.test(Token.AT)) {
      parameterDecorators = this.parseDecorators();
    }
    if (parameterDecorators) {
      const withDecorators = this.parseFormalParameterInner();
      (withDecorators as { Decorators?: readonly ParseNode.Decorator[] | null }).Decorators = parameterDecorators;
      return withDecorators;
    }
    return this.parseFormalParameterInner();
  }

  parseFormalParameterInner(): ParseNode.FormalParameter {
    // proposal-runtime-types #sec-reference-syntax: a ref parameter is a
    // SingleNameBinding - the borrow binds ONE name to ONE location, so a
    // BindingPattern after `ref` is not claimed and keeps its base meaning (a
    // parameter named ref followed by an unexpected token). Destructuring a
    // borrow is the pattern's own `{ (ref a) }` member form, which is a
    // deferred extension. The claim is same-line, as at every other site.
    if (surroundingAgent.feature('runtime-types') && this.test('ref')
        && !this.peekAhead().hadLineTerminatorBefore) {
      switch (this.peekAhead().type) {
        case Token.IDENTIFIER:
        case Token.YIELD:
        case Token.AWAIT: {
          this.next();
          const node = this.parseBindingElement({ ref: true });
          // A ref parameter may not carry a default. A default runs when the
          // caller supplies NO argument, and a value built by the callee has
          // no caller-side location to borrow, so the combination can never
          // bind; it is refused at parse rather than at the first defaulted
          // call.
          if (node.Initializer) {
            this.addEarlyError(() => Throw.SyntaxError('A ref parameter may not have a default value'), node.Initializer);
          }
          // proposal-runtime-types: nor an OPTIONAL marker, for the same
          // reason. `?` says the argument may be omitted, and a `ref`
          // parameter binds a LOCATION that an omitted argument does not
          // supply - so the pairing promised something no call could honour
          // and failed at every one of them, with a message about a missing
          // `ref` argument that never mentioned the `?`. The combination
          // exists only because `?` comes from SingleNameBinding and `ref`
          // from FormalParameter and neither production knows of the other.
          if ((node as { Optional?: boolean }).Optional === true) {
            this.addEarlyError(() => Throw.SyntaxError('A ref parameter may not be optional'), node);
          }
          return node;
        }
        default:
          break;
      }
    }
    return this.parseBindingElement();
  }

  parseFormalParameters(): ParseNode.FormalParameters {
    this.expect(Token.LPAREN);
    if (this.eat(Token.RPAREN)) {
      return [];
    }
    const params: Mutable<ParseNode.FormalParameters> = [];
    this.scope.with({ parameters: true }, () => {
      while (true) {
        // proposal-runtime-types decorators.md: a parameter carries its own
        // decorators, and a rest parameter IS a parameter. They were read
        // inside parseFormalParameter, which a rest never reaches, so
        // `@d ...a: [].<number>` was a Syntax Error while `@d a: number` was
        // not - a gap that predates the rest positions of this phase. Reading
        // them here serves both, since a decorator list is arbitrarily long and
        // cannot be looked past to see which follows.
        let pendingDecorators: readonly ParseNode.Decorator[] | null = null;
        if (surroundingAgent.feature('runtime-types') && this.test(Token.AT)) {
          pendingDecorators = this.parseDecorators();
        }
        // proposal-runtime-types #sec-type-annotations: `ref ...refs: Cs` - the
        // modifier distributes over the run the rest collects (the second-class
        // rule that binds no array is the binder's). Claimed same-line,
        // as at every other `ref` site.
        let refRest = false;
        if (surroundingAgent.feature('runtime-types') && this.test('ref')
            && this.peekAhead().type === Token.ELLIPSIS && !this.peekAhead().hadLineTerminatorBefore) {
          this.next(); // `ref`
          refRest = true;
        }
        if (this.test(Token.ELLIPSIS)) {
          const element = this.parseBindingRestElement();
          if (refRest) {
            (element as { Ref?: boolean }).Ref = true;
          }
          if (pendingDecorators) {
            (element as { Decorators?: readonly ParseNode.Decorator[] | null }).Decorators = pendingDecorators;
          }
          this.scope.declare(element, 'parameter');
          params.push(element);
          // proposal-runtime-types #sec-type-annotations: a rest is an ORDINARY
          // element of the parameter list. It
          // may be followed by further parameters and a list may hold several,
          // which is what the design's `f(a: string, ...args: [].<uint32>,
          // ...args2: [].<string>, callback: () => void)` needs. Which run each
          // rest takes is decided by the types (the assignment).
          //
          // With the feature OFF the base language's rule stands exactly: a
          // rest ends the list, and anything after it is a Syntax Error.
          if (!surroundingAgent.feature('runtime-types')) {
            this.expect(Token.RPAREN);
            break;
          }
        } else {
          const formal = this.parseFormalParameter();
          if (pendingDecorators) {
            (formal as { Decorators?: readonly ParseNode.Decorator[] | null }).Decorators = pendingDecorators;
          }
          this.scope.declare(formal, 'parameter');
          params.push(formal);
        }
        if (this.eat(Token.RPAREN)) {
          break;
        }
        this.expect(Token.COMMA);
        if (this.eat(Token.RPAREN)) {
          break;
        }
      }
    });
    return params;
  }

  parseUniqueFormalParameters(): ParseNode.UniqueFormalParameters {
    return this.parseFormalParameters();
  }

  parseFunctionBody(isAsync: boolean, isGenerator: boolean, isArrow: boolean): ParseNode.FunctionBodyLike {
    const node = this.startNode<ParseNode.FunctionBodyLike>();
    // Every function body funnels
    // through here, so the constructor-return collector is scoped ONCE, here,
    // rather than at each of the forms that parse a body. That is what makes
    // nesting correct without enumerating it: a function, arrow, or nested
    // class's constructor written INSIDE a constructor gets a fresh collector
    // (null unless it is itself a constructor body), so its own `return`
    // statements never reach the enclosing constructor's list. Doing this at
    // the constructor's call site instead would have collected them.
    const savedConstructorReturns = this.constructorReturns;
    this.constructorReturns = this.nextBodyIsConstructor ? [] : null;
    this.nextBodyIsConstructor = false;
    this.expect(Token.LBRACE);
    this.scope.with({
      newTarget: isArrow ? undefined : true,
      return: true,
      await: isAsync,
      yield: isGenerator,
      label: 'boundary',
    }, () => {
      node.directives = [];
      node.FunctionStatementList = this.parseStatementList(Token.RBRACE, node.directives);
      node.strict = node.strict || node.directives.includes('use strict');
    });
    this.lastConstructorReturns = this.constructorReturns;
    this.constructorReturns = savedConstructorReturns;
    let name: ParseNode.FunctionBodyLike['type'];
    if (isAsync) {
      name = isGenerator ? 'AsyncGeneratorBody' : 'AsyncBody';
    } else {
      name = isGenerator ? 'GeneratorBody' : 'FunctionBody';
    }
    return this.finishNode(node, name);
  }
}
