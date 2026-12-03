import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
    env: { NODE_ENV: 'test', MONGODB_URI: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/prismflow_test?replicaSet=rs0', BCRYPT_ROUNDS: '4', UPLOAD_DIR: 'uploads-test' },
  },
});
