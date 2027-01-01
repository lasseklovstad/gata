/**
 * Finds who is tagged with an @ in a message
 * @param names everyone who can be meant, so "@Ola Nordmann" isn't mistaken for "Ola"
 */
export const getTaggedNames = (message: string, names: string[]) => {
   const longestFirst = [...names].sort((a, b) => b.length - a.length);
   const tagged = message
      .split("@")
      .slice(1)
      // A name can contain an @ itself, so look at everything after this one
      .map((_, index, parts) => parts.slice(index).join("@"))
      .map((text) =>
         longestFirst.find((name) => text.startsWith(name) && !/^[\p{L}\p{N}]/u.test(text.slice(name.length)))
      );
   return new Set(tagged);
};
