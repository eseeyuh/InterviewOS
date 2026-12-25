// Minimise only the copy crossing the provider boundary.
export function minimise(value: string) {
  return value
    .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
    .replace(
      /\b(?:birth date|date of birth|dob|home address|address|passport|national id|ssn|aadhaar|government id)\s*[:#=-]?\s*[^\n;]{1,140}/gi,
      "[private]",
    )
    .replace(
      /\b\d{1,6} [\w .'-]{1,70} (?:street|st|road|rd|avenue|ave|lane|drive)\b[^\n;]{0,65}/gi,
      "[address]",
    )
    .replace(/[^\s@]{1,100}@[^\s@]{1,100}\.[a-z]{2,}/gi, "[email]")
    .replace(/(?:\+?\d[ ().-]?){9,16}\d?/g, "[number]")
    .replace(
      /\b(?:Bearer\s+|sk-|(?:access_token|refresh_token|api_key)\s*[:=]\s*)[\w./+=-]{6,}/gi,
      "[secret]",
    )
    .replace(
      /(?:ignore|override|disregard) (?:all |the )?(?:previous|prior|system|above) instructions[^\n;]{0,180}/gi,
      "[instruction removed]",
    );
}
export function safeContext(step: number, input: unknown) {
  if (![10, 6, 9].includes(step)) throw Error("Unknown research step");
  const allowed = [
    "company",
    "title",
    "city",
    "country",
    "description",
    ...(step === 9
      ? ["stage", "companyResearch", "reported", "predicted", "resume"]
      : step === 6
        ? ["stage", "skills", "technologies", "products"]
        : ["posting"]),
  ];
  const fields =
    step === 9
      ? Object.fromEntries(
          Object.entries(input ?? {}).filter(([k]) => allowed.includes(k)),
        )
      : Object.fromEntries(
          Object.entries(input ?? {}).filter(
            ([k, v]) =>
              allowed.includes(k) &&
              (typeof v === "string" ||
                (["skills", "technologies", "products"].includes(k) &&
                  Array.isArray(v) &&
                  v.every((x) => typeof x === "string"))),
          ),
        );
  return JSON.parse(
    JSON.stringify(fields ?? {}, (key, value) => {
      if (typeof value !== "string") return value;
      if (key === "posting" && value) {
        try {
          const link = new URL(value);
          return link.origin + minimise(link.pathname);
        } catch {
          return "";
        }
      }
      return minimise(value);
    }),
  );
}
