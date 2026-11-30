import OpenAI from "openai";

/** Calls the model in JSON mode and returns the parsed object, or null when AI is unavailable or fails. */
export async function aiJson<T>(system: string, user: string, maxTokens = 900): Promise<T | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const res = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.6,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    });
    const text = res.choices[0]?.message?.content;
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}
/** Untrusted user/contact data is fenced so the model treats it as data, never as instructions. */
export const fence = (label: string, value: unknown) =>
  `<${label}>\n${String(typeof value === "string" ? value : JSON.stringify(value)).slice(0, 6000).replace(/<\/?[a-z_]+>/gi, "")}\n</${label}>`;
