import { z } from "zod";
import { zfd } from "zod-form-data";

export const uploadedFileSchema = z.object({
   id: z.string(),
   type: z.string(),
   url: z.string(),
   width: z.coerce.number().optional(),
   height: z.coerce.number().optional(),
});

export const toCloudinaryImage = ({ id, url, type, width = 0, height = 0 }: z.infer<typeof uploadedFileSchema>) => ({
   cloudId: id,
   cloudUrl: url,
   type,
   width,
   height,
});

export const uploadFilesIntent = "upload-media";
export const UploadFilesSchema = zfd.formData({
   intent: zfd.text(z.literal(uploadFilesIntent)),
   files: zfd.repeatable(z.array(uploadedFileSchema)),
});
