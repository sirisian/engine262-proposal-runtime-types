import { InterfaceTypeContextOf } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { RefinedBaseOf, SameType } from './relations.mts';
import { EvaluatedRefinement, PublishedConstructContract } from './runtime.mts';
import type { FunctionRecord, TypeRecord } from './records.mts';
import { resolvedDeclaration, declarationModuleEnvironment, tieAliasKnot } from './resolving-aliases.mts';
import { IsRepeatedClass, MentionsClassByDeclaration, WithClassesByDeclaration } from './repeated-classes.mts';
import {
  type EnvironmentRecord, LexicalClassFamily, ClassFamilyIdentityOf, ClassTypeEnvironmentOf,
  SpecializedClassConstructor, LookupClassType, isTypeObject, IsSymbolicPropertyKey, InitializedSymbolKey,
} from '#self';

/** Instantiate checked declaration dependencies in this call's lexical context.
 * The shared checking result stays symbolic. No argument value, property access,
 * specialization evaluation or mutable source-name lookup supplies an identity.
 */
export function InstantiateCheckedBindings(bindings: ReadonlyMap<string, TypeRecord>,
  environment: EnvironmentRecord, application?: TypeRecord, unevaluated?: Extract<TypeRecord, { Kind: 'nominal' }>[]): Map<string, TypeRecord> {
  return instantiateDependencies(bindings, environment, application, 'declarations', unevaluated);
}

/** #sec-dependent-result-instantiation: the type that a value is compared with where the type was worked out and not written. */
export function InstantiateInferredType(type: TypeRecord, environment: EnvironmentRecord, unevaluated?: Extract<TypeRecord, { Kind: 'nominal' }>[]): TypeRecord {
  return instantiateDependencies(new Map([['result', type]]), environment, undefined, 'inferred', unevaluated).get('result')!;
}

/** Close retained key declarations without changing nominal result evidence. */
export function InstantiateLexicalSymbolKeys(type: TypeRecord, environment: EnvironmentRecord): TypeRecord {
  if (type.Kind === 'primitive' || type.Kind === 'any' || type.Kind === 'void' || type.Kind === 'literal') return type;
  return instantiateDependencies(new Map([['result', type]]), environment, undefined, 'keys').get('result')!;
}

function instantiateDependencies(bindings: ReadonlyMap<string, TypeRecord>, environment: EnvironmentRecord,
  application: TypeRecord | undefined, reading: 'declarations' | 'inferred' | 'keys', unevaluated?: Extract<TypeRecord, { Kind: 'nominal' }>[]): Map<string, TypeRecord> {
  const contexts = new Map<EnvironmentRecord, Map<TypeRecord, TypeRecord>>();
  const walk = (type: TypeRecord, context = environment): TypeRecord => {
    let seen = contexts.get(context);
    if (!seen) contexts.set(context, seen = new Map());
    const prior = seen.get(type);
    if (prior) return prior;
    // A completed nominal has its own captured context. Never rebind it to an
    // activation of the same source declaration visible at this call.
    if (type.Kind === 'nominal' && !type.LibraryName && (type.DeclarationIdentity || type.Constructor)
      && !(application?.Kind === 'nominal' && type.Declaration === application.Declaration
        && type.DeclarationIdentity === application.DeclarationIdentity)) return reading === 'inferred' ? WithClassesByDeclaration(type) : type;
    const copy = { ...type };
    seen.set(type, copy);
    switch (copy.Kind) {
      case 'primitive':
        if (copy.Name !== 'Composite') {
          seen.set(type, type);
          return type;
        }
        copy.Arguments = copy.Arguments.map((argument) => typeof argument === 'number' ? argument : walk(argument, context));
        break;
      case 'nominal': {
        copy.Arguments = copy.Arguments.map((argument) => typeof argument === 'number' ? argument : walk(argument, context));
        if (reading === 'keys') break;
        // A refinement is the type its alias has here, which carries the
        // predicates that a declaration mentioning it was evaluated with.
        if (RefinedBaseOf(copy)) {
          const refined = EvaluatedRefinement(copy, context, (base) => walk(base, context));
          if (refined) {
            // A member that names an application holds the copy of it already.
            if (copy.Arguments.length) tieAliasKnot(copy, refined);
            else seen.set(type, refined);
            return seen.get(type)!;
          }
          if (context === environment) unevaluated?.push(copy);
        }
        // A higher-kinded alias argument carries the identity of the
        // declaration's activation. Looking it up never applies the alias.
        if (copy.Declaration.type === 'InterfaceDeclaration'
          || copy.Declaration.type === 'TypeAliasDeclaration' && copy.Declaration.TypeParameters && !copy.Arguments.length) {
          let published = resolvedDeclaration(context, copy.Declaration);
          if (!published) {
            const source = declarationModuleEnvironment(context, copy.Declaration);
            if (source) published = resolvedDeclaration(source, copy.Declaration);
          }
          if (published?.Kind === 'nominal' && published.DeclarationIdentity) {
            copy.DeclarationIdentity = published.DeclarationIdentity;
            // The inferred contract can still contain private checking keys.
            // Close those in the interface's activation, preserving its checked
            // member types and the already instantiated use-site arguments.
            if (copy.Declaration.type === 'InterfaceDeclaration' && copy.Structure) {
              const captured = InterfaceTypeContextOf(published);
              if (captured) copy.Structure = walk(copy.Structure, captured.Environment);
            }
          }
          break;
        }
        if (copy.Declaration.type !== 'ClassDeclaration' && copy.Declaration.type !== 'ClassExpression') break;
        if (reading === 'inferred' && (IsRepeatedClass(copy.Declaration) || copy.Arguments.some(MentionsClassByDeclaration))) {
          copy.ByDeclaration = true;
          copy.CapturedBindings = copy.CapturedBindings?.map((capture) => ({ ...capture, Type: walk(capture.Type, context) }));
          copy.Base = copy.Base && walk(copy.Base, context);
          copy.Implements = copy.Implements?.map((target) => walk(target, context));
          break;
        }
        // A specialization being verified has an actual identity and a local
        // interface graph, but deliberately has no published success record.
        if (application?.Kind === 'nominal' && copy.Declaration === application.Declaration
          && copy.Arguments.length === application.Arguments.length
          && copy.Arguments.every((argument, i) => typeof argument === 'number' || typeof application.Arguments[i] === 'number'
            ? argument === application.Arguments[i] : SameType(argument, application.Arguments[i] as TypeRecord))) {
          copy.Constructor = application.Constructor;
          copy.DeclarationIdentity = application.DeclarationIdentity;
          copy.Base = application.Base;
          copy.Implements = application.Implements;
          break;
        }
        let family = LexicalClassFamily(copy.Declaration, context);
        if (!family) {
          const source = declarationModuleEnvironment(context, copy.Declaration);
          if (source) family = LexicalClassFamily(copy.Declaration, source);
        }
        if (!family) break;
        const constructor = SpecializedClassConstructor(copy.Declaration, copy.Arguments, family) ?? family;
        const object = LookupClassType(constructor);
        const runtime = isTypeObject(object) && object.TypeRecord;
        if (!runtime || runtime.Kind !== 'nominal' || runtime.Declaration !== copy.Declaration) break;
        copy.Constructor = constructor;
        copy.DeclarationIdentity = ClassFamilyIdentityOf(family);
        // Heritage belongs to the evaluated family, including captured bases.
        // Subtyping substitutes this application's arguments in that base.
        copy.Base = runtime.Base && walk(runtime.Base, ClassTypeEnvironmentOf(family) ?? context);
        // An open family's runtime list deliberately omits dependent targets.
        // It cannot replace the checked declaration's parameterized contracts
        // with an empty completed relation. Only a concrete specialization (or
        // a nongeneric class) supplies the completed runtime list. This step
        // completes identities; it does not evaluate a specialization.
        if (constructor !== family || !copy.Declaration.TypeParameters?.TypeParameterList.length) {
          copy.Implements = runtime.Implements;
        } else {
          copy.Implements = copy.Implements?.map((target) => walk(target, ClassTypeEnvironmentOf(family) ?? context));
        }
        break;
      }
      case 'parameter':
        if (copy.Constraint) copy.Constraint = walk(copy.Constraint, context);
        break;
      case 'family-pattern':
        copy.Template = walk(copy.Template, context);
        break;
      case 'array':
        copy.Element = walk(copy.Element, context);
        if (typeof copy.Extent === 'object') copy.Extent = walk(copy.Extent, context);
        if (copy.declared) copy.declared = walk(copy.declared, context);
        break;
      case 'tuple':
        copy.Elements = copy.Elements.map((entry) => ({ ...entry, Type: walk(entry.Type, context) }));
        if (copy.declared) copy.declared = walk(copy.declared, context);
        break;
      case 'union': case 'intersection':
        copy.Members = copy.Members.map((member) => walk(member, context));
        break;
      case 'reference': case 'shared':
        copy.Target = walk(copy.Target, context);
        break;
      case 'parameterized':
        copy.Base = walk(copy.Base, context);
        break;
      case 'object':
        if (copy.Construct) copy.Construct = walk(copy.Construct, context) as FunctionRecord;
        if (copy.ConstructFamilies) copy.ConstructFamilies = copy.ConstructFamilies.map((family) => walk(family, context) as FunctionRecord);
        if (copy.Call) copy.Call = walk(copy.Call, context) as FunctionRecord;
        copy.Properties = copy.Properties.map((property) => {
          // An initialized lexical key is independent of callable/result
          // evidence. Complete it inside signatures and type arguments too,
          // without replacing a key already supplied by a producer activation.
          const key = property.key;
          if (IsSymbolicPropertyKey(key)) {
            const actual = InitializedSymbolKey(key, context);
            if (actual) property = { ...property, key: actual, keyDependency: key };
          }
          return { ...property, type: walk(property.type, context),
            ...(property.writeType ? { writeType: walk(property.writeType, context) } : {}),
            ...(property.declared ? { declared: { ...property.declared, type: walk(property.declared.type, context) } } : {}) };
        });
        copy.IndexSignatures = copy.IndexSignatures.map((index) => ({ ...index, Key: walk(index.Key, context), Value: walk(index.Value, context) }));
        break;
      case 'function':
        copy.Signatures = copy.Signatures.map((signature) => ({ ...signature,
          ...(signature.ConstructContract && { ConstructContract: PublishedConstructContract(signature.ConstructContract, context) ?? signature.ConstructContract }),
          ...(signature.TypeParameters ? { TypeParameters: signature.TypeParameters.map((parameter) => ({ ...parameter,
            Constraint: parameter.Constraint && walk(parameter.Constraint, context) })) } : {}),
          Parameters: signature.Parameters.map((parameter) => ({ ...parameter, Type: walk(parameter.Type, context) })),
          Return: signature.Return && walk(signature.Return, context),
          ...(signature.InferredReturn ? { InferredReturn: walk(signature.InferredReturn, context) } : {}),
          ...(signature.ThisType ? { ThisType: walk(signature.ThisType, context) } : {}),
          ...(signature.Narrows ? { Narrows: signature.Narrows.map((narrow) => ({ ...narrow, Type: walk(narrow.Type, context) })) } : {}),
        }));
        break;
      default:
        // Leaves and independently scoped declaration/default computations are
        // retained, including parameter identities and metadata values.
        seen.set(type, type);
        return type;
    }
    return copy;
  };
  return new Map([...bindings].map(([name, type]) => [name, walk(type)]));
}
