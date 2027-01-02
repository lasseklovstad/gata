/** Short text that stands for a message, which can be only images */
export const getQuote = (message: string, numberOfImages: number) =>
   message || (numberOfImages === 1 ? "📷 Bilde" : `📷 ${numberOfImages} bilder`);
