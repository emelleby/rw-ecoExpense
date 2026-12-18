// More info at https://redwoodjs.com/docs/project-configuration-dev-test-build

const path = require('path')

const presetModule = require('@cedarjs/testing/config/jest/web/jest-preset')
// Cedar's preset is compiled as an ES module, so the config is on `default`
const preset = presetModule.default ?? presetModule

const config = {
  rootDir: '../',
  preset: '@cedarjs/testing/config/jest/web',
  // Keep Cedar's setup and add ours (Clerk + Google Maps mocks)
  setupFilesAfterEnv: [
    ...preset.setupFilesAfterEnv,
    path.join(__dirname, 'jest.setup.ts'),
  ],
}

module.exports = config
