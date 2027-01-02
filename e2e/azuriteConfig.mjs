/** The account that is built into Azurite. The key is public and the same for everyone. */
export const azuriteAccount = {
   name: "devstoreaccount1",
   key: "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==",
};

/**
 * Follows the port of the app, so several checkouts can run e2e at the same time.
 * With TAILNET_IP, the user's other devices can also upload to it, see CLAUDE.md.
 */
export const getAzuriteEndpoint = () => {
   const { TAILNET_IP, PORT, PLAYWRIGHT_BASE_URL = "http://localhost:3000" } = process.env;
   const appPort = Number((TAILNET_IP ? PORT : new URL(PLAYWRIGHT_BASE_URL).port) || 3000);
   return `http://${TAILNET_IP ?? "127.0.0.1"}:${appPort + 10000}/${azuriteAccount.name}`;
};
