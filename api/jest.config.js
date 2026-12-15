// More info at https://redwoodjs.com/docs/project-configuration-dev-test-build

const config = {
  rootDir: '../',
  preset: '@cedarjs/testing/config/jest/api',
  // scripts/ that change production data are tested too
  roots: ['<rootDir>/api/src', '<rootDir>/scripts'],
}

module.exports = config
