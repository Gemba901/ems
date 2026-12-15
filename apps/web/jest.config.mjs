import nextJest from "next/jest.js";
export default nextJest({ dir: "./" })({
  testTimeout: 30000,
  testEnvironment: "jsdom",
  testMatch: [
    "<rootDir>/tests/calendar/**/*.test.tsx",
    "<rootDir>/tests/dwms/**/*.test.tsx",
    "<rootDir>/tests/patterns/**/*.test.tsx",
    "<rootDir>/tests/templates/**/*.test.tsx",
  ],
  setupFilesAfterEnv: ["<rootDir>/tests/patterns/setup.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  clearMocks: true,
});
