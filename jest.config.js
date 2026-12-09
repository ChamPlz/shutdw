module.exports = {
  testEnvironment: 'node',
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'server/**/*.js',
    'shared/pinPolicy.js',
  ],
  testMatch: [
    '**/__tests__/**/*.test.js',
  ],
  verbose: true,
};
