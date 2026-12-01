import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EXCHANGE_LISTINGS } from "@/mocks/listings";

const input = z.object({
  needs: z.string().trim().min(10, "Describe your needs in a little more detail").max(1000),
  gender: z.enum(["Male", "Female"]),
});

export const recommendListings = createServerFn({ method: "POST" })
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data }) => {
    // Gender-block rule is applied here before the model sees anything; the model only ranks.
    const pool = EXCHANGE_LISTINGS.filter((l) => l.gender === data.gender);
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      console.error("AI recommend failed: OPENAI_API_KEY is not configured.");
      return { ok: false, error: "We couldn't get recommendations right now. Please try again." };
    }

    const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(
      /\/+$/,
      "",
    );
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

    try {
      const response = await fetch(`${baseUrl}/responses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          instructions:
            "You help LPU university students find hostel room exchange listings. Rank only the listings provided. Recommend up to 3 that best fit the student's needs, and explain each fit in one or two plain sentences referencing concrete listing features. Never invent listings or policy rules.",
          input: `Student needs:\n${data.needs}\n\nOpen listings (JSON):\n${JSON.stringify(pool)}`,
          text: {
            format: {
              type: "json_schema",
              name: "recommendations",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["summary", "recommendations"],
                properties: {
                  summary: { type: "string" },
                  recommendations: {
                    type: "array",
                    items: {
                      type: "object",
                      additionalProperties: false,
                      required: ["listingId", "score", "reason"],
                      properties: {
                        listingId: { type: "string" },
                        score: { type: "integer", description: "Fit from 0 to 100" },
                        reason: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      });

      if (!response.ok) {
        console.error("AI recommend failed", response.status);
        if (response.status === 402) {
          return { ok: false, error: "AI credits have run out. Please try again later." };
        }
        if (response.status === 429) {
          return {
            ok: false,
            error: "Too many requests right now. Please wait a moment and try again.",
          };
        }
        return { ok: false, error: "We couldn't get recommendations right now. Please try again." };
      }

      const res = await response.json();
      let text = "";
      for (const item of res.output ?? []) {
        if (item.type === "message") {
          for (const c of item.content ?? []) {
            if (c.type === "output_text") text += c.text;
          }
        }
      }
      const parsed = JSON.parse(text);
      const ids = new Set(pool.map((l) => l.id));
      return {
        ok: true,
        summary: parsed.summary,
        recommendations: parsed.recommendations.filter((r) => ids.has(r.listingId)).slice(0, 3),
      };
    } catch (e) {
      console.error("AI recommend request/parse failed", e);
      return { ok: false, error: "We couldn't read the recommendations. Please try again." };
    }
  });
