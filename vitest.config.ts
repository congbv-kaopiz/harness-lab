import { realpathSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Chuẩn hoá chữ hoa/thường của ổ đĩa trên Windows (c:\ vs C:\), tránh coverage ghi trùng file
  root: realpathSync.native(process.cwd()),
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/server.ts'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 80,
        statements: 90,
      },
    },
  },
})
