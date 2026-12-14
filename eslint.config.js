import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
// @ts-expect-error -- the plugin ships no types
import drizzle from "eslint-plugin-drizzle";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist", "drizzle", "node_modules"],
  },

  js.configs.recommended,

  {
    files: ["**/*.ts", "**/*.tsx"],

    extends: [...tseslint.configs.recommended],

    plugins: {
      "@stylistic": stylistic,
      drizzle,
    },

    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },

    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],

      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_" },
      ],

      // Deleting or updating every row by accident is the one mistake a query builder makes easy.
      "drizzle/enforce-delete-with-where": [
        "error",
        { drizzleObjectName: ["db", "tx"] },
      ],
      "drizzle/enforce-update-with-where": [
        "error",
        { drizzleObjectName: ["db", "tx"] },
      ],

      // Room to breathe: a blank line around blocks, before returns and after declarations.
      "@stylistic/padding-line-between-statements": [
        "warn",
        { blankLine: "always", prev: "*", next: "return" },
        { blankLine: "always", prev: ["const", "let"], next: "*" },
        { blankLine: "any", prev: ["const", "let"], next: ["const", "let"] },
        {
          blankLine: "always",
          prev: "*",
          next: ["if", "for", "while", "try", "switch"],
        },
        {
          blankLine: "always",
          prev: ["if", "for", "while", "try", "switch"],
          next: "*",
        },
        { blankLine: "always", prev: "*", next: ["function", "export"] },
        { blankLine: "always", prev: "directive", next: "*" },
      ],
    },
  },

  {
    files: ["src/web/**/*.tsx", "src/web/**/*.ts"],

    plugins: { "react-hooks": reactHooks },

    rules: reactHooks.configs.recommended.rules,
  },
);
