import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
    {
        ignores: ["build/**", "dist/**", "node_modules/**", "examples/vendor/**", "fixtures/**"],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["src/**/*.ts", "test/**/*.ts"],
        languageOptions: { globals: globals.node },
    },
    {
        files: ["scripts/**/*.mjs", "eslint.config.js"],
        languageOptions: { globals: globals.node },
    },
    {
        files: ["scripts/example-mermaid*.mjs"],
        languageOptions: { globals: globals.browser },
    },
    {
        rules: {
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
        },
    },
);
