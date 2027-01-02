import { z } from "zod";

import { getRequiredUser } from "~/utils/auth.server";
import { createBlobSas } from "~/utils/azure.server";
import { RoleName } from "~/utils/roleUtils";

import type { Route } from "./+types/api.sas-token";

const expireInMin = 5;
const expireInMs = expireInMin * 60 * 1000;

export const loader = async ({ request }: Route.LoaderArgs) => {
   const searchParams = new URL(request.url).searchParams;
   const eventId = z.coerce.number().nullable().parse(searchParams.get("eventId"));
   const reportId = z.string().nullable().parse(searchParams.get("reportId"));
   const userId = z.string().nullable().parse(searchParams.get("userId"));
   const numberOfFiles = z.coerce.number().max(100).parse(searchParams.get("numberOfFiles"));
   const isChat = searchParams.get("chat") === "true";
   await getRequiredUser(request, isChat ? [RoleName.Member] : undefined);
   const endpoint = process.env.AZURE_BLOB_ENDPOINT ?? `https://${process.env.AZURE_BLOB_NAME}.blob.core.windows.net`;
   const containerName = process.env.NODE_ENV === "production" ? "gata" : "gata-local";

   return Promise.all(
      Array(numberOfFiles)
         .fill(null)
         .map(async () => {
            const id = crypto.randomUUID();
            const blobName = getBlobName({ eventId, id, isChat, reportId, userId });
            return {
               id,
               token: await createBlobSas({
                  endpoint,
                  accountKey: process.env.AZURE_BLOB_KEY,
                  accountName: process.env.AZURE_BLOB_NAME,
                  containerName,
                  blobName,
                  permissions: "c", // create, no overwrite
                  expiresOn: new Date(new Date().valueOf() + expireInMs),
                  protocol: endpoint.startsWith("http://") ? "https,http" : "https",
               }),
               url: `${endpoint}/${containerName}/${blobName}`,
            };
         })
   );
};

const getBlobName = ({
   eventId,
   reportId,
   id,
   isChat,
   userId,
}: {
   eventId?: number | null;
   reportId?: string | null;
   userId?: string | null;
   isChat: boolean;
   id: string;
}) => {
   if (eventId) {
      return `event/${eventId}/${id}`;
   }
   if (reportId) {
      return `report/${reportId}/${id}`;
   }
   if (userId) {
      return `user/${userId}/${id}`;
   }
   if (isChat) {
      return `chat/${id}`;
   }
   throw new Error("Could not generate blobname for token!");
};
