import { href } from "react-router";
import type { z } from "zod";

import type { loader } from "~/routes/api.sas-token";
import type { uploadedFileSchema } from "~/routes/event.$eventId.images/uploadFilesAction";

import { uploadNewBlob } from "./file.utils";

export function getMediaDimensions(file: File): Promise<{ width: number; height: number } | null> {
   if (file.type.startsWith("image/")) {
      return new Promise((resolve) => {
         const img = new Image();
         img.onload = () => {
            URL.revokeObjectURL(img.src);
            resolve({ width: img.naturalWidth, height: img.naturalHeight });
         };
         img.onerror = () => {
            URL.revokeObjectURL(img.src);
            resolve(null);
         };
         img.src = URL.createObjectURL(file);
      });
   }

   if (file.type.startsWith("video/")) {
      return new Promise((resolve) => {
         const video = document.createElement("video");
         video.preload = "metadata";
         video.onloadedmetadata = () => {
            URL.revokeObjectURL(video.src);
            resolve({ width: video.videoWidth, height: video.videoHeight });
         };
         video.onerror = () => {
            URL.revokeObjectURL(video.src);
            resolve(null);
         };
         video.src = URL.createObjectURL(file);
      });
   }

   return Promise.resolve(null);
}

export const fetchTokens = async ({
   eventId,
   reportId,
   userId,
   chat,
   numberOfFiles,
}: {
   eventId?: number;
   reportId?: string;
   userId?: string;
   chat?: boolean;
   numberOfFiles: number;
}) => {
   const searchParams = new URLSearchParams({ numberOfFiles: numberOfFiles.toString() });
   if (eventId) {
      searchParams.set("eventId", eventId.toString());
   }
   if (reportId) {
      searchParams.set("reportId", reportId);
   }
   if (userId) {
      searchParams.set("userId", userId);
   }
   if (chat) {
      searchParams.set("chat", "true");
   }
   // Without coverage the request can hang instead of failing
   const signal = AbortSignal.timeout(10_000);
   const response = await fetch(href("/api/sas-token") + "?" + searchParams.toString(), { signal });
   return (await response.json()) as unknown as Awaited<ReturnType<typeof loader>>;
};

export type UploadedFile = z.infer<typeof uploadedFileSchema>;

type Token = Awaited<ReturnType<typeof fetchTokens>>[number];

export const uploadMediaFile = async (file: File, token: Token): Promise<UploadedFile> => {
   const dimensions = await getMediaDimensions(file);
   return { ...(await uploadNewBlob(file, token)), ...dimensions, url: token.url };
};

/** Adds the files in the format of uploadedFileSchema */
export const appendUploadedFiles = (formData: FormData, files: UploadedFile[]) => {
   files.forEach((file, index) => {
      for (const [key, value] of Object.entries(file)) {
         formData.append(`files[${index}].${key}`, String(value));
      }
   });
};
