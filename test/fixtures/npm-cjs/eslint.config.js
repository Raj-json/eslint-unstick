"use strict";
const react = require("eslint-plugin-react");

module.exports = [
  {
    files: ["**/*.jsx"],
    plugins: { react },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } }, sourceType: "module" },
    settings: { react: { version: "detect" } },
    rules: {
      "no-unused-vars": "warn",
      "react/prop-types": "error",
      "react/jsx-uses-vars": "error",
      "react/no-unknown-property": "error",
    },
  },
];
