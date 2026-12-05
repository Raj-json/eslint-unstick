import react from "eslint-plugin-react";
import { settings } from "./shared-settings.js";

export default [
  {
    files: ["src/**/*.jsx"],
    ...react.configs.flat.recommended,
    settings,
  },
];
