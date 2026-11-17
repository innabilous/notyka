import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';

const eslintConfig = defineConfig([
	...nextVitals,
	...nextTs,
	prettier,
	{
		files: ['**/*.{ts,tsx}'],
		rules: {
			// Project rules from AGENTS.md: strict typing without escape hatches
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-non-null-assertion': 'error',
			'@typescript-eslint/consistent-type-assertions': [
				'error',
				{ assertionStyle: 'never' },
			],
			'@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
			//! Тимчасово warn: ці порушення зникнуть під час рефакторингу photo-editor / canvas-stage
			//! (див. A-1, A-3 у ._TODO_2026-11-16.md), після цього повернути на error
			'react-hooks/set-state-in-effect': 'warn',
			'react-hooks/immutability': 'warn',
		},
	},
	globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'coverage/**']),
]);

export default eslintConfig;
