/** The account that is built into Azurite. The key is public and the same for everyone. */
export const azuriteAccount = {
   name: "devstoreaccount1",
   key: "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==",
};

/** Follows the port of the app, so several checkouts can run e2e at the same time */
export const getAzuriteEndpoint = () => {
   const appPort = Number(new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").port || 3000);
   return `http://127.0.0.1:${appPort + 10000}/${azuriteAccount.name}`;
};
