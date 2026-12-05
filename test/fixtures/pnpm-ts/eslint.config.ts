import js from "@eslint/js";
import react from "eslint-plugin-react";
import jsxA11y from "eslint-plugin-jsx-a11y";
import type { Linter } from "eslint";

const config: Linter.Config[] = [
  js.configs.recommended,
  { ...react.configs.flat.recommended, settings: { react: { version: "detect" } } },
  jsxA11y.flatConfigs.strict,
  { files: ["**/*.jsx"], languageOptions: { globals: { document: "readonly" } } },
];

export default config;
