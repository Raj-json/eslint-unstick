import jsxA11y from "eslint-plugin-jsx-a11y";

export default [
  {
    files: ["**/*.jsx"],
    ...jsxA11y.flatConfigs.recommended,
    languageOptions: { ...jsxA11y.flatConfigs.recommended.languageOptions, sourceType: "module" },
  },
];
