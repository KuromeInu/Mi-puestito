// Linter del frontend (Fase 2): hace cumplir "TypeScript estricto, nada de
// `any` sin justificar" (AGENTS.md) y las reglas de hooks de React. Corre en CI.
import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'dev-dist', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Un `any` exige justificarlo con eslint-disable y un comentario
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      // ADR-069: la página de cada módulo es <Pantalla> (src/ui/Pantalla.tsx), el único <main>
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name='main']",
          message:
            'Usa <Pantalla ancho="normal" | "amplio" aiId="…"> de src/ui/Pantalla.tsx: es el único <main> y el único lugar con el ancho de página (ADR-069).',
        },
      ],
    },
  },
  {
    // Pantalla es el <main>. El Asistente lo migra el arquitecto (Orden 6): quitarlo de aquí entonces.
    files: ['src/ui/Pantalla.tsx', 'src/componentes/asistente/Asistente.tsx'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
)
