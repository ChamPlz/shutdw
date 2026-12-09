module.exports = [{
  files: ["**/*.js"],
  languageOptions: { ecmaVersion: "latest", sourceType: "commonjs" },
  rules: {
    "no-dupe-keys": "error",
    "no-duplicate-case": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "no-async-promise-executor": "error",
    "eqeqeq": ["error", "always", { null: "ignore" }],
  },
}];
