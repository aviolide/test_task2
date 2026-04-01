import type { Config } from 'jest';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.e2e-spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': ['ts-jest', { tsconfig: './tsconfig.json' }],
  },
  collectCoverageFrom: ['src/**/*.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  globalSetup: './test/jest.global-setup.ts',
  setupFiles: ['./test/jest.setup.ts'],
  // maxWorkers: 1 keeps test files sequential (same effect as --runInBand in the npm script)
  maxWorkers: 1,
};

export default config;
