import {
  Assert, Parser, Throw,
} from '../index.mts';
import { isArray, OutOfRange } from '../utils/language.mts';
import type { PendingEarlyError, TokenData } from './Lexer.mts';
import type { ParseNode } from './ParseNode.mts';
import { surroundingAgent } from '#self';

export enum Flag {
  return = 1 << 0,
  await = 1 << 1,
  yield = 1 << 2,
  parameters = 1 << 3,
  newTarget = 1 << 4,
  importMeta = 1 << 5,
  superCall = 1 << 6,
  superProperty = 1 << 7,
  in = 1 << 8,
  default = 1 << 9,
  module = 1 << 10,
  classStaticBlock = 1 << 11,
}

export interface DeclarationInfo {
  readonly name: string;
  readonly node: ParseNode;
}

export function getDeclarations(node: ParseNode | readonly ParseNode[]): DeclarationInfo[] {
  if (isArray(node)) {
    return node.flatMap((n) => getDeclarations(n));
  }
  switch (node.type) {
    case 'LexicalBinding':
    case 'VariableDeclaration':
    case 'BindingRestElement':
    case 'ForBinding':
      if (node.BindingIdentifier) {
        return getDeclarations(node.BindingIdentifier);
      }
      if (node.BindingPattern) {
        return getDeclarations(node.BindingPattern);
      }
      return [];
    case 'BindingRestProperty':
      if (node.BindingIdentifier) {
        return getDeclarations(node.BindingIdentifier);
      }
      return [];
    case 'SingleNameBinding':
      return getDeclarations(node.BindingIdentifier);
    case 'ImportClause': {
      const d = [];
      if (node.ImportedDefaultBinding) {
        d.push(...getDeclarations(node.ImportedDefaultBinding));
      }
      if (node.NameSpaceImport) {
        d.push(...getDeclarations(node.NameSpaceImport));
      }
      if (node.NamedImports) {
        d.push(...getDeclarations(node.NamedImports));
      }
      return d;
    }
    case 'ImportSpecifier':
      return getDeclarations(node.ImportedBinding);
    case 'ImportedDefaultBinding':
    case 'NameSpaceImport':
      return getDeclarations(node.ImportedBinding);
    case 'NamedImports':
      return getDeclarations(node.ImportsList);
    case 'ObjectBindingPattern': {
      const declarations = getDeclarations(node.BindingPropertyList);
      if (node.BindingRestProperty) {
        declarations.push(...getDeclarations(node.BindingRestProperty));
      }
      return declarations;
    }
    case 'ArrayBindingPattern': {
      const declarations = getDeclarations(node.BindingElementList);
      if (node.BindingRestElement) {
        declarations.push(...getDeclarations(node.BindingRestElement));
      }
      return declarations;
    }
    case 'BindingElement':
      return getDeclarations(node.BindingPattern);
    case 'BindingProperty':
      return getDeclarations(node.BindingElement);
    case 'MatchBindingPattern':
      return [{ name: node.Name, node }];
    case 'CaptureBinding':
      return [{ name: node.BindingIdentifier.name, node }];
    case 'BindingIdentifier':
    case 'IdentifierName':
    case 'LabelIdentifier':
      return [{ name: node.name, node }];
    case 'PrivateIdentifier':
      return [{ name: `#${node.name}`, node }];
    case 'StringLiteral':
      return [{ name: node.value, node }];
    case 'Elision':
      return [];
    case 'ForDeclaration':
      return getDeclarations(node.ForBinding);
    case 'ExportSpecifier':
      return getDeclarations(node.exportName);
    case 'FunctionDeclaration':
    case 'GeneratorDeclaration':
    case 'AsyncFunctionDeclaration':
    case 'AsyncGeneratorDeclaration':
      Assert(!!node.BindingIdentifier);
      return getDeclarations(node.BindingIdentifier);
    case 'LexicalDeclaration':
    case 'UsingDeclaration':
    case 'AwaitUsingDeclaration':
      return getDeclarations(node.BindingList);
    case 'VariableStatement':
      return getDeclarations(node.VariableDeclarationList);
    case 'ClassDeclaration':
      Assert(!!node.BindingIdentifier);
      // A CASE joins the family its primary declares - and exports -
      // and declares no name of its own, lexical or exported, as its
      // BoundNames says.
      if (node.TypeParameters && node.TypeParameters.ListKind !== 'parameters') {
        return [];
      }
      return getDeclarations(node.BindingIdentifier);
    // proposal-runtime-types
    case 'TypeAliasDeclaration':
      if (node.TypeParameters && node.TypeParameters.ListKind !== 'parameters') {
        return [];
      }
      return getDeclarations(node.BindingIdentifier);
    case 'InterfaceDeclaration':
      // An interface CASE refines its family and declares no name.
      if (node.TypeParameters && node.TypeParameters.ListKind !== 'parameters') {
        return [];
      }
      return getDeclarations(node.BindingIdentifier);
    case 'EnumDeclaration':
      return getDeclarations(node.BindingIdentifier);
    default:
      throw OutOfRange.nonExhaustive(node);
  }
}

export type ScopeFlagSetters =
  & { readonly [P in (keyof typeof Flag) & string]?: boolean; }
  & {
    readonly lexical?: boolean;
    readonly variable?: boolean;
    readonly variableFunctions?: boolean;
    readonly private?: boolean;
    readonly label?: LabelType | 'boundary';
    readonly strict?: boolean;
    /** The scope holds the names that a pattern binds. */
    readonly pattern?: boolean;
  };

export interface ScopeInfo {
  readonly flags: ScopeFlagSetters;
  readonly lexicals: Set<string>;
  readonly variables: Set<string>;
  readonly functions: Set<string>;
  /** The FUNCTION declarations of a name here, for recognising a later one as a possible overload. */
  readonly lexicalFunctions: Map<string, ParseNode[]>;
  readonly parameters: Set<string>;
  /**
   * proposal-runtime-types #sec-type-parameters-static-semantics-early-errors:
   * the type parameters of the generic callable whose scope this is. No binding
   * at this level may take one of these names, since it would rebind the
   * parameter for the whole body; a nested scope may.
   */
  readonly typeParameters: Set<string>;
}

export interface PrivateScopeInfo {
  readonly outer: PrivateScopeInfo | undefined;
  readonly names: Map<string, Set<'field' | 'method' | 'get' | 'set'>>;
}

export interface UndefinedPrivateAccessInfo {
  readonly node: ParseNode;
  readonly name: string;
  readonly scope: PrivateScopeInfo | undefined;
}

export interface ArrowInfo {
  readonly isAsync: boolean;
  hasTrailingComma: boolean;
  /** The result annotation after parameters that can only be those of an async arrow function. */
  TypeAnnotation?: ParseNode.TypeAnnotation | null;
  readonly yieldExpressions: ParseNode[];
  readonly awaitExpressions: ParseNode[];
  readonly awaitIdentifiers: ParseNode[];
  merge(other: ArrowInfo): void;
}

export interface AssignmentInfo {
  readonly type: 'assign' | 'arrow' | 'for';
  readonly earlyErrors: PendingEarlyError[];
  clear(): void;
}

export type LabelType = 'switch' | 'loop';

export interface Label {
  type: LabelType | null;
  readonly name?: string;
  readonly nextToken?: TokenData | null;
}

export class Scope {
  private readonly parser: Parser;

  private readonly scopeStack: ScopeInfo[] = [];

  /**
   * Function declarations that repeat a name of their block. They overload it
   * where one of them is checked code (#sec-checked-code), which is known once
   * the source text has been parsed.
   */
  readonly repeatedFunctions: { readonly node: ParseNode, readonly all: readonly ParseNode[], readonly name: string }[] = [];

  /** proposal-runtime-types: lets speculative parses verify no scope was pushed. */
  get depth() {
    return this.scopeStack.length;
  }

  labels: Label[] = [];

  readonly arrowInfoStack: (ArrowInfo | null)[] = [];

  readonly assignmentInfoStack: AssignmentInfo[] = [];

  private arrowParameterCandidateDepth = 0;

  private arrowBodyDepth = 0;

  readonly exports = new Set<string>();

  readonly undefinedExports = new Map<string, ParseNode.ModuleExportName>();

  privateScope: PrivateScopeInfo | undefined;

  private readonly undefinedPrivateAccesses: UndefinedPrivateAccessInfo[] = [];

  /**
   * proposal-runtime-types #sec-partial-classes: where a `partial class` body is the outermost
   * class body, the private names it uses and does not declare are collected here instead of
   * being refused. They are names of the class the part extends, which the part may use where
   * it is in the source text that declares the class; that is judged where the class is known.
   */
  private partialPrivateSink: { readonly from: number, readonly names: string[] } | undefined;

  beginPartialPrivateNames(): void {
    if (this.privateScope === undefined && this.partialPrivateSink === undefined) {
      this.partialPrivateSink = { from: this.undefinedPrivateAccesses.length, names: [] };
    }
  }

  endPartialPrivateNames(): readonly string[] {
    const names = this.partialPrivateSink?.names ?? [];
    this.partialPrivateSink = undefined;
    return [...new Set(names)];
  }

  private flags: Flag = 0 as Flag;

  constructor(parser: Parser) {
    this.parser = parser;
  }

  /** Syntax lookahead needs the enclosing grammar flags, without publishing any bindings. */
  forLookahead(parser: Parser): Scope {
    const scope = new Scope(parser);
    scope.flags = this.flags;
    scope.privateScope = this.privateScope;
    return scope;
  }

  hasReturn() {
    return (this.flags & Flag.return) !== 0;
  }

  hasAwait() {
    return (this.flags & Flag.await) !== 0;
  }

  hasYield() {
    return (this.flags & Flag.yield) !== 0;
  }

  hasNewTarget() {
    return (this.flags & Flag.newTarget) !== 0;
  }

  hasSuperCall() {
    return (this.flags & Flag.superCall) !== 0;
  }

  hasSuperProperty() {
    return (this.flags & Flag.superProperty) !== 0;
  }

  hasImportMeta() {
    return (this.flags & Flag.importMeta) !== 0;
  }

  hasIn() {
    return (this.flags & Flag.in) !== 0;
  }

  inParameters() {
    return (this.flags & Flag.parameters) !== 0;
  }

  inClassStaticBlock() {
    return (this.flags & Flag.classStaticBlock) !== 0;
  }

  isDefault() {
    return (this.flags & Flag.default) !== 0;
  }

  isModule() {
    return (this.flags & Flag.module) !== 0;
  }

  inArrowParameterCandidate() {
    return this.arrowParameterCandidateDepth > 0;
  }

  enterArrowParameterCandidate() {
    this.arrowParameterCandidateDepth += 1;
  }

  exitArrowParameterCandidate() {
    this.arrowParameterCandidateDepth -= 1;
  }

  inArrowBody() {
    return this.arrowBodyDepth > 0;
  }

  enterArrowBody() {
    this.arrowBodyDepth += 1;
  }

  exitArrowBody() {
    this.arrowBodyDepth -= 1;
  }

  with<R>(flags: ScopeFlagSetters, f: () => R) {
    const oldFlags = this.flags;

    Object.entries(flags)
      .forEach(([k, v]) => {
        if (k in Flag && typeof Flag[k as keyof typeof Flag] === 'number') {
          if (v === true) {
            this.flags |= Flag[k as keyof typeof Flag];
          } else if (v === false) {
            this.flags &= ~Flag[k as keyof typeof Flag];
          }
        }
      });

    if (flags.lexical || flags.variable) {
      this.scopeStack.push({
        flags,
        lexicals: new Set(),
        variables: new Set(),
        functions: new Set(),
        lexicalFunctions: new Map(),
        parameters: new Set(),
        typeParameters: new Set(),
      });
    }

    if (flags.private) {
      this.privateScope = {
        outer: this.privateScope,
        names: new Map(),
      };
    }

    const oldLabels = this.labels;
    if (flags.label === 'boundary') {
      this.labels = [];
    } else if (flags.label) {
      this.labels.push({ type: flags.label });
    }

    const oldStrict = this.parser.state.strict;
    if (flags.strict === true) {
      this.parser.state.strict = true;
    } else if (flags.strict === false) {
      this.parser.state.strict = false;
    }

    const r = f();

    if (flags.label === 'boundary') {
      this.labels = oldLabels;
    } else if (flags.label) {
      this.labels.pop();
    }

    if (flags.private) {
      this.privateScope = this.privateScope!.outer;

      if (this.privateScope === undefined) {
        const sink = this.partialPrivateSink;
        this.undefinedPrivateAccesses.forEach(({ node, name, scope }, index) => {
          while (scope) {
            if (scope.names.has(name)) {
              return;
            }
            scope = scope.outer;
          }
          if (sink && index >= sink.from) {
            sink.names.push(name);
            return;
          }
          this.parser.addEarlyError(() => Throw.SyntaxError('Private identifier $1 not defined', name), node);
        });
        // What a part collected is judged with its class and is not reported again here.
        if (sink) this.undefinedPrivateAccesses.length = sink.from;
      }
    }

    if (flags.lexical || flags.variable) {
      this.scopeStack.pop();
    }

    this.parser.state.strict = oldStrict;
    this.flags = oldFlags;

    return r;
  }

  pushArrowInfo(isAsync = false) {
    this.arrowInfoStack.push({
      isAsync,
      hasTrailingComma: false,
      yieldExpressions: [],
      awaitExpressions: [],
      awaitIdentifiers: [],
      merge(other) {
        this.yieldExpressions.push(...other.yieldExpressions);
        this.awaitExpressions.push(...other.awaitExpressions);
        this.awaitIdentifiers.push(...other.awaitIdentifiers);
      },
    });
  }

  popArrowInfo() {
    const arrowInfo = this.arrowInfoStack.pop();
    Assert(!!arrowInfo);
    return arrowInfo;
  }

  get arrowInfo() {
    if (this.arrowInfoStack.length > 0) {
      return this.arrowInfoStack[this.arrowInfoStack.length - 1];
    }
    return undefined;
  }

  pushAssignmentInfo(type: 'assign' | 'arrow' | 'for') {
    const parser = this.parser;
    this.assignmentInfoStack.push({
      type,
      earlyErrors: [],
      clear() {
        this.earlyErrors.forEach((e) => {
          parser.earlyErrors.delete(e);
        });
      },
    });
  }

  popAssignmentInfo() {
    const assignmentInfo = this.assignmentInfoStack.pop();
    Assert(!!assignmentInfo);
    return assignmentInfo;
  }

  registerObjectLiteralEarlyError(error: PendingEarlyError) {
    for (let i = this.assignmentInfoStack.length - 1; i >= 0; i -= 1) {
      const info = this.assignmentInfoStack[i];
      info.earlyErrors.push(error);
      if (info.type !== 'assign') {
        break;
      }
    }
  }

  lexicalScope() {
    for (let i = this.scopeStack.length - 1; i >= 0; i -= 1) {
      const scope = this.scopeStack[i];
      if (scope.flags.lexical) {
        return scope;
      }
    }
    /* node:coverage ignore next */
    throw new RangeError();
  }

  variableScope() {
    for (let i = this.scopeStack.length - 1; i >= 0; i -= 1) {
      const scope = this.scopeStack[i];
      if (scope.flags.variable) {
        return scope;
      }
    }
    /* node:coverage ignore next */
    throw new RangeError();
  }

  /**
   * proposal-runtime-types #sec-type-parameters-static-semantics-early-errors:
   * records a generic callable's type parameters on the scope of its parameters
   * and body. Called inside that scope, before its formal parameters.
   */
  declareTypeParameters(list: ParseNode.TypeParameters | null | undefined): void {
    const names = this.variableScope().typeParameters;
    for (const p of list?.TypeParameterList ?? []) {
      names.add(p.BindingIdentifier.name);
    }
  }

  private rebindsTypeParameter(scope: ScopeInfo, d: { name: string, node: ParseNode }, how: string, fix: string): void {
    if (scope.typeParameters.has(d.name)) {
      this.parser.addEarlyError(() => Throw.SyntaxError('$1', `\`${d.name}\` is a type parameter of this declaration, and ${how} would rebind it for the whole body; ${fix}`), d.node);
    }
  }

  declare(node: ParseNode | readonly ParseNode[], type: 'private', extraType?: 'field' | 'method' | 'get' | 'set'): void;

  declare(node: ParseNode | readonly ParseNode[], type: 'lexical' | 'lexical-allow-let' | 'import' | 'function' | 'parameter' | 'variable' | 'export'): void;

  declare(node: ParseNode | readonly ParseNode[], type: 'lexical' | 'lexical-allow-let' | 'import' | 'function' | 'parameter' | 'variable' | 'export' | 'private', extraType?: 'field' | 'method' | 'get' | 'set') {
    const declarations = getDeclarations(node);
    declarations.forEach((d) => {
      switch (type) {
        case 'lexical':
        case 'lexical-allow-let':
        case 'import': {
          if (type === 'lexical' && d.name === 'let') {
            this.parser.addEarlyError(() => Throw.SyntaxError('Let in lexical binding'), d.node);
          }
          const scope = this.lexicalScope();
          if (scope.lexicals.has(d.name)
              || scope.variables.has(d.name)
              || scope.functions.has(d.name)
              || scope.parameters.has(d.name)) {
            // #sec-is-pattern: this name is declared by a test, not by a declaration a reader would look for.
            this.parser.addEarlyError(() => (scope.flags.pattern ? Throw.SyntaxError('Identifier $1 is bound by two patterns of this test', d.name)
              : ['MatchBindingPattern', 'CaptureBinding'].includes((d.node as ParseNode).type) ? Throw.SyntaxError('Identifier $1 already declared: the code after this test sees the name that the test binds, because the other outcome of the test leaves', d.name)
              : Throw.SyntaxError('Identifier $1 already declared', d.name)), d.node);
          }
          this.rebindsTypeParameter(scope, d as never, 'a declaration at the top of its body', 'rename the binding, or declare it in a nested block');
          scope.lexicals.add(d.name);
          if (scope === this.scopeStack[0] && this.undefinedExports.has(d.name)) {
            this.undefinedExports.delete(d.name);
          }
          break;
        }
        case 'function': {
          const scope = this.lexicalScope();
          this.rebindsTypeParameter(scope, d as never, 'a function declared at the top of its body', 'rename the binding, or declare it in a nested block');
          // proposal-runtime-types: a repeat of a name ALREADY DECLARED BY A
          // FUNCTION may be an OVERLOAD; a name bound by `let`, `const` or
          // `class` never is. The DUPLICATE is caught by the checker, early.
          //
          // The relaxation is GATED ON THE FEATURE. Without `runtime-types`
          // there are no overloads, so the ECMAScript Early Error is the whole
          // rule: #sec-block-static-semantics-early-errors makes a duplicate
          // lexically declared name a Syntax Error, and dropping it for every
          // realm meant `{ async function f() {} async function* f() {} }` -
          // which every engine refuses - was accepted here.
          const mayOverload = surroundingAgent.feature('runtime-types')
            && scope.lexicalFunctions.has(d.name);
          if (scope.lexicals.has(d.name) && !mayOverload) {
            this.parser.addEarlyError(() => Throw.SyntaxError('Function $1 already declared', d.name), d.node);
          } else if (mayOverload) {
            this.repeatedFunctions.push({ node: d.node, all: scope.lexicalFunctions.get(d.name)!, name: d.name });
          }
          if (scope.flags.variableFunctions) {
            scope.functions.add(d.name);
          } else {
            if (scope.variables.has(d.name)) {
              this.parser.addEarlyError(() => Throw.SyntaxError('Function $1 already declared', d.name), d.node);
            }
            scope.lexicals.add(d.name);
            if (mayOverload) scope.lexicalFunctions.get(d.name)!.push(d.node);
            else scope.lexicalFunctions.set(d.name, [d.node]);
          }
          if (scope === this.scopeStack[0] && this.undefinedExports.has(d.name)) {
            this.undefinedExports.delete(d.name);
          }
          break;
        }
        case 'parameter':
          this.rebindsTypeParameter(this.variableScope(), d as never, 'a parameter of the same name', 'rename one of them');
          this.variableScope().parameters.add(d.name);
          break;
        case 'variable':
          for (let i = this.scopeStack.length - 1; i >= 0; i -= 1) {
            const scope = this.scopeStack[i];
            scope.variables.add(d.name);
            if (scope.lexicals.has(d.name) || (!scope.flags.variableFunctions && scope.functions.has(d.name))) {
              this.parser.addEarlyError(() => Throw.SyntaxError('Variable $1 already declared', d.name), d.node);
            }
            if (i === 0 && this.undefinedExports.has(d.name)) {
              this.undefinedExports.delete(d.name);
            }
            if (scope.flags.variable) {
              // A `var` hoists to this scope from any block, and for an
              // ordinary parameter it aliases the parameter's binding; a type
              // parameter has no binding to alias, so it would replace it.
              this.rebindsTypeParameter(scope, d as never, '`var`, which hoists to the top of the body,', 'rename the binding, or declare it with `let` in a nested block');
              break;
            }
          }
          break;
        case 'export':
          if (this.exports.has(d.name)) {
            this.parser.addEarlyError(() => Throw.SyntaxError('Export identifier $1 already declared', d.name), d.node);
          } else {
            this.exports.add(d.name);
          }
          break;
        case 'private': {
          const types = this.privateScope!.names.get(d.name);
          if (types) {
            let duplicate = true;
            switch (extraType) {
              case 'field':
              case 'method':
                break;
              case 'set':
              case 'get':
                duplicate = types.has(extraType) || types.has('field') || types.has('method');
                types.add(extraType);
                break;
              default:
                break;
            }
            if (duplicate) {
              this.parser.addEarlyError(() => Throw.SyntaxError('Private identifier $1 already declared', d.name), d.node);
            }
          } else if (extraType) {
            this.privateScope!.names.set(d.name, new Set([extraType]));
          }
          break;
        }
        /* node:coverage ignore next 2 */
        default:
          throw new RangeError(type);
      }
    });
  }

  checkUndefinedExports(NamedExports: ParseNode.NamedExports) {
    const scope = this.variableScope();
    NamedExports.ExportsList.forEach((n) => {
      const name = n.localName.type === 'IdentifierName' ? n.localName.name : n.localName.value;
      if (!scope.lexicals.has(name) && !scope.variables.has(name)) {
        this.undefinedExports.set(name, n.localName);
      }
    });
  }

  checkUndefinedPrivate(PrivateIdentifier: ParseNode.PrivateIdentifier) {
    if (this.parser.state.allowAllPrivateNames) {
      return;
    }
    const [{ node, name }] = getDeclarations(PrivateIdentifier);

    if (!this.privateScope) {
      this.parser.addEarlyError(() => Throw.SyntaxError('Private identifier $1 not defined', name), node);
      return;
    }

    let scope: PrivateScopeInfo | undefined = this.privateScope;
    while (scope) {
      if (scope.names.has(name)) {
        return;
      }
      scope = scope.outer;
    }

    this.undefinedPrivateAccesses.push({
      node,
      name,
      scope: this.privateScope,
    });
  }
}
