import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TYPESCRIPT = ['src/**/*.{ts,tsx}', 'tests/**/*.ts'];

export default tseslint.config(
  { ignores: ['dist/', 'public/build/', 'vendor/', 'models/', '.harness/'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  { files: ['public/*.js'], languageOptions: { globals: { ...globals.browser, ...globals.serviceworker } } },
  {
    // The strictest sets. They use the types, so they also find values that are `any` without saying so.
    files: TYPESCRIPT,
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Short functions such as `() => save()` are clear, and so are numbers in texts.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true, ignoreVoidOperator: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // The test runner waits for these by itself.
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test', 'before', 'after'] }] }],
      // React ignores what event handlers return.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
    },
  },
  // Stand-ins in the tests have to return promises like the real thing, also when they have nothing to wait for.
  // And after `assert.equal(a.state, 'x')` TypeScript thinks that the state can never change again.
  { files: ['tests/**/*.ts'], rules: { '@typescript-eslint/require-await': 'off', '@typescript-eslint/no-unnecessary-condition': 'off' } },
  {
    // React with the rules of its makers, and the rules that keep the pages usable with a keyboard and a screen reader.
    files: ['src/client/**/*.{ts,tsx}'],
    extends: [react.configs.flat.recommended, react.configs.flat['jsx-runtime'], reactHooks.configs.flat['recommended-latest'], jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
    settings: { react: { version: 'detect' } },
    rules: {
      'react-hooks/exhaustive-deps': 'error',
      'react/jsx-no-target-blank': 'error',
      'react/jsx-no-useless-fragment': ['error', { allowExpressions: true }],
      'react/no-unstable-nested-components': 'error',
      'react/jsx-no-constructed-context-values': 'error',
      'react/self-closing-comp': 'error',
      'react/button-has-type': 'off', // no button here is inside a form by accident, and forms say type="button" where it matters
      // TypeScript checks the props.
      'react/prop-types': 'off',
      // A dialog should put the focus on its main button, and the login on the password.
      'jsx-a11y/no-autofocus': 'off',
      // The videos are made by a model, and nobody knows what is heard in them.
      'jsx-a11y/media-has-caption': 'off',
      // Labels here hold a title and an explanation, which lie a little deeper.
      'jsx-a11y/label-has-associated-control': ['error', { depth: 5, controlComponents: ['Input', 'TextArea', 'Select', 'Check', 'Switch'] }],
    },
  },
);
