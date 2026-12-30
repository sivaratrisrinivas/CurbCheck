/** Takes out what identifies a person: links, emails, phones, the serial part of a VIN, street addresses. Names still need a human look. */
const RULES: [RegExp, string][] = [
  [/https?:\/\/\S+|\bwww\.\S+/gi, "[link]"],
  [/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, "[email]"],
  [/(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?!\d)/g, "[phone]"],
  [/\b(?=\w*\d)(?=\w*[A-Z])([A-HJ-NPR-Z0-9]{11})[A-HJ-NPR-Z0-9]{6}\b/gi, "$1******"],
  [/\b\d{1,5}\s+(?:[NSEW]\.?\s+)?(?:[A-Z][a-z]+\s+){1,3}(?:Street|Avenue|Ave|Road|Rd|Blvd|Drive|Dr|Lane|Ln|Court|Way|Hwy|Pkwy)\b/g, "[address]"],
];
export const scrub = (s: string) => RULES.reduce((out, [pattern, mark]) => out.replace(pattern, mark), s);
