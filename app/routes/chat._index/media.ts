/** For the formats some browsers don't know, and then give an empty type */
const typesByExtension: Record<string, string> = {
   avif: "image/avif",
   heic: "image/heic",
   heif: "image/heif",
   "3gp": "video/3gpp",
   m4v: "video/x-m4v",
   mkv: "video/x-matroska",
   mov: "video/quicktime",
};

const withType = (file: File) => {
   const type = typesByExtension[file.name.split(".").at(-1)?.toLowerCase() ?? ""];
   return file.type || !type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
};

const isMedia = ({ type }: File) => type.startsWith("image/") || type.startsWith("video/");

export const splitMedia = (files: Iterable<File>) => {
   const typed = [...files].map(withType);
   return { media: typed.filter(isMedia), others: typed.filter((file) => !isMedia(file)) };
};
