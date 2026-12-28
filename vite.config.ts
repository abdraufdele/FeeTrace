import { defineConfig } from 'vite'

// Cache Stellar's generated wire formats independently of the app and wallet.
// Only group core transaction types, so the optional contract client stays lazy.
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'stellar-xdr',
              test: /[/\\]xdr[/\\]generated[/\\](transaction-envelope|transaction-result|ledger-key)\.js$/,
            },
          ],
        },
      },
    },
  },
})
