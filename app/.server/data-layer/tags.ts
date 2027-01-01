/**
 * Finds who is tagged with an @ in a message
 * @param names everyone who can be meant, so "@Ola Nordmann" isn't mistaken for "Ola"
 */
export const getTaggedNames = (message: string, names: string[]) => {
   const longestFirst = [...names].sort((a, b) => b.length - a.length);
   const tagged = [...message.matchAll(/@/g)]
      .map(({ index }) => message.slice(index + 1))
      .map((text) =>
         longestFirst.find((name) => text.startsWith(name) && !/^[\p{L}\p{N}]/u.test(text.slice(name.length)))
      );
   return new Set(tagged);
};
