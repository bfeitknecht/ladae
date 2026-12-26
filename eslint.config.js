export default [
  {
    ignores: ["**/public/**"],
    rules: {
      "no-unused-vars": "error",
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-const-assign": "error",
      "no-undef": "error",
    },
    languageOptions: {
      globals: Object.fromEntries(
        "Bun console crypto process document Option Image"
          .split(" ")
          .map((k) => [k, "readonly"]),
      ),
    },
  },
];
