import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Written before the repo had a linter. Warnings here, errors everywhere else; remove a file from the list when it is fixed (D60).
    files: ['app/(app)/home/**', 'app/(app)/crm/accounts/**', 'components/inbox/InboxView.tsx', 'components/outbound/RunResearch.tsx', 'components/shell/Shell.tsx', 'scripts/demo/create-demo-users.ts'],
    rules: { 'react-hooks/purity': 'warn', 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/refs': 'warn', '@typescript-eslint/no-explicit-any': 'warn' },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'dist/**', 'next-env.d.ts', 'design/**']),
]);
