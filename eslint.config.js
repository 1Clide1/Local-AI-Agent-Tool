import js from '@eslint/js';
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
    files: ['src/client/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
);
