module.exports = {
  testEnvironment: "node",

  extensionsToTreatAsEsm: [".ts"],

  transform: {
    "^.+\\.ts$": "babel-jest",
  },

  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",

    "^@/(.*)\\.js$": "<rootDir>/src/$1",
    "^@/(.*)$": "<rootDir>/src/$1",

    "^@configs/(.*)\\.js$": "<rootDir>/src/configs/$1",
    "^@configs/(.*)$": "<rootDir>/src/configs/$1",

    "^@utils/(.*)\\.js$": "<rootDir>/src/utils/$1",
    "^@utils/(.*)$": "<rootDir>/src/utils/$1",

    "^@middlewares/(.*)\\.js$": "<rootDir>/src/middlewares/$1",
    "^@middlewares/(.*)$": "<rootDir>/src/middlewares/$1",

    "^@routes/(.*)\\.js$": "<rootDir>/src/routes/$1",
    "^@routes/(.*)$": "<rootDir>/src/routes/$1",

    "^@schemas/(.*)\\.js$": "<rootDir>/src/schemas/$1",
    "^@schemas/(.*)$": "<rootDir>/src/schemas/$1",

    "^@controllers/(.*)\\.js$": "<rootDir>/src/controllers/$1",
    "^@controllers/(.*)$": "<rootDir>/src/controllers/$1",

    "^@services/(.*)\\.js$": "<rootDir>/src/services/$1",
    "^@services/(.*)$": "<rootDir>/src/services/$1",

    "^@validators/(.*)\\.js$": "<rootDir>/src/validators/$1",
    "^@validators/(.*)$": "<rootDir>/src/validators/$1",
  },
  testMatch: ["**/*.test.ts", "**/*.spec.ts"],

  clearMocks: true,
  restoreMocks: true,
  resetMocks: false,

  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/*.test.ts",
    "!src/**/*.spec.ts",
    "!src/server.ts",
  ],

  coverageDirectory: "coverage",

  coverageReporters: ["text", "lcov"],
};
