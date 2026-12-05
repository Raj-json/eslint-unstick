import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import react from "eslint-plugin-react";
import jsxA11y from "eslint-plugin-jsx-a11y";
import importPlugin from "eslint-plugin-import";
import globals from "globals";

export default defineConfig([
  js.configs.recommended,
  react.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  importPlugin.flatConfigs.recommended,
  {
    files: ["**/*.{js,jsx}"],
    languageOptions: { globals: globals.browser, ecmaVersion: "latest", sourceType: "module" },
    settings: { react: { version: "detect" }, "import/resolver": { node: { extensions: [".js", ".jsx"] } } },
    rules: { "import/no-duplicates": "error" },
  },
]);
