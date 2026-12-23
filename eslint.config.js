// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'coverage/',
      'node_modules/',
      'assets/',
      '.cache/',
      'docs/',
      'panel/',
      'contracts/',
      'scripts/panel-screenshots*.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js', 'scripts/*.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': 'error',
      'no-debugger': 'error',
      eqeqeq: ['error', 'always'],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      // PHP helper classes with only static methods (IpAddress::pack()) keep
      // their shape: a class of static members.
      '@typescript-eslint/no-extraneous-class': ['error', { allowStaticOnly: true }],
      // Enums are string-literal unions plus const objects (see PORTING.md).
      'no-restricted-syntax': [
        'error',
        { selector: 'TSEnumDeclaration', message: 'Use a string-literal union and a const object in src/enums/.' },
      ],
    },
  },
  {
    // The inlined browser assets (scripts/generate-assets.mjs): typed as
    // string, or each .d.ts would carry the whole asset as a literal type.
    files: ['src/captcha/scripts/*.ts', 'src/captcha/styles/*.ts'],
    rules: { '@typescript-eslint/no-inferrable-types': 'off' },
  },
  {
    files: ['eslint.config.js', 'scripts/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
