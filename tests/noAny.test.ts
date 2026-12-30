import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');

const isAny = (type: ts.Type | undefined): boolean => type !== undefined && (type.flags & ts.TypeFlags.Any) !== 0;
const isNamed = (node: ts.Node): node is ts.VariableDeclaration | ts.ParameterDeclaration | ts.BindingElement | ts.PropertyDeclaration | ts.PropertySignature | ts.PropertyAssignment =>
  ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node) || ts.isPropertyDeclaration(node) || ts.isPropertySignature(node) || ts.isPropertyAssignment(node);

/** Whether a function gives back `any`, at once or as a promise. */
function returnsAny(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!ts.isFunctionLike(node)) return false;
  const signature = checker.getSignatureFromDeclaration(node);
  const type = signature && checker.getReturnTypeOfSignature(signature);
  return isAny(type) || isAny(type && checker.getAwaitedType(type));
}

/** Every place in the files whose type is `any`: written there, or only worked out by TypeScript. */
function placesWithAny(files: string[], options: ts.CompilerOptions): string[] {
  const program = ts.createProgram(files, options);
  const checker = program.getTypeChecker();
  const found: string[] = [];
  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile || file.fileName.includes('/node_modules/')) continue;
    const visit = (node: ts.Node): void => {
      const isName = isNamed(node) && ts.isIdentifier(node.name) && isAny(checker.getTypeAtLocation(node.name));
      if (node.kind === ts.SyntaxKind.AnyKeyword || isName || returnsAny(node, checker)) {
        found.push(`${path.relative(ROOT, file.fileName)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText().slice(0, 60)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return found;
}

test('nothing in the TypeScript files has the type any', () => {
  const { config } = ts.readConfigFile(path.join(ROOT, 'tsconfig.json'), (file) => ts.sys.readFile(file)) as { config: unknown };
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, ROOT);
  assert.ok(fileNames.length > 400);
  assert.deepEqual(placesWithAny(fileNames, options), []);
});
