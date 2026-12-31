import axios, { isAxiosError, type AxiosResponse } from "axios";
import { z } from "zod";

import { hasValue, isDefined } from "../../../lib/checks/checks.js";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiModelConfig {
  model: string;
  thinkingLevel?: "LOW";
}

// Prefer Gemini 4 Hydrogen for lower hallucination rates (with low thinking so
// it answers within a Netlify function timeout). Fall back to Flash-Lite if
// Hydrogen hits a rate limit (429), where free-tier quotas are tighter.
const PRIMARY_MODEL: GeminiModelConfig = {
  model: "gemini-4-hydrogen",
  thinkingLevel: "LOW",
};
const FALLBACK_MODEL: GeminiModelConfig = {
  model: "gemini-3.5-flash-lite",
};

// Gemini's 503 "high demand" responses usually clear within a second.
const RETRY_DELAYS_MS = [250, 750];

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
  }[];
}

const geminiErrorSchema = z.object({ error: z.object({ message: z.string() }) });

interface GenerateJsonOptions<T> {
  prompt: string;
  /** OpenAPI-style structured-output schema enforced by Gemini server-side. */
  responseSchema: Record<string, unknown>;
  /** Validates the JSON Gemini returns and types the result. */
  schema: z.ZodType<T>;
}

/**
 * Generic Gemini call: send a prompt with a structured-output schema, get back
 * validated JSON. Callers own their prompts and schemas — this module knows
 * nothing about what is being generated.
 */
export async function generateJson<T>(options: GenerateJsonOptions<T>): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!hasValue(apiKey)) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const response = await postWithFallback(apiKey, options);

  const rawText = response.data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!hasValue(rawText)) {
    throw new Error("Gemini returned no text content");
  }

  const parsed = options.schema.safeParse(JSON.parse(rawText));
  if (!parsed.success) {
    throw new Error(`Gemini returned malformed JSON: ${parsed.error.message}`);
  }

  return parsed.data;
}

async function postWithFallback(
  apiKey: string,
  options: { prompt: string; responseSchema: Record<string, unknown> },
): Promise<AxiosResponse<GeminiResponse>> {
  try {
    return await postModel(apiKey, PRIMARY_MODEL, options);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 429) {
      try {
        return await postModel(apiKey, FALLBACK_MODEL, options);
      } catch (fallbackError) {
        throw toGeminiError(fallbackError);
      }
    }
    throw toGeminiError(error);
  }
}

function postModel(
  apiKey: string,
  config: GeminiModelConfig,
  options: { prompt: string; responseSchema: Record<string, unknown> },
): Promise<AxiosResponse<GeminiResponse>> {
  const endpoint = `${GEMINI_API_BASE}/${config.model}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema: options.responseSchema,
  };
  if (isDefined(config.thinkingLevel)) {
    generationConfig.thinkingConfig = { thinkingLevel: config.thinkingLevel };
  }

  return post(apiKey, endpoint, {
    contents: [{ parts: [{ text: options.prompt }] }],
    generationConfig,
  });
}

async function post(
  apiKey: string,
  endpoint: string,
  body: unknown,
  attempt = 0,
): Promise<AxiosResponse<GeminiResponse>> {
  try {
    return await axios.post<GeminiResponse>(endpoint, body, {
      headers: { "x-goog-api-key": apiKey },
    });
  } catch (error) {
    const delay = RETRY_DELAYS_MS[attempt];
    if (isAxiosError(error) && error.response?.status === 503 && isDefined(delay)) {
      await new Promise((resolve) => {
        setTimeout(resolve, delay);
      });
      return post(apiKey, endpoint, body, attempt + 1);
    }
    throw error;
  }
}

// An AxiosError carries the request config and socket, headers included, and
// the router logs thrown errors whole — so it must not escape with the key
// inside. Rethrow a plain Error naming only the status and Google's reason.
function toGeminiError(error: unknown): Error {
  if (!isAxiosError(error)) {
    return error instanceof Error ? error : new Error(String(error));
  }
  if (!isDefined(error.response)) {
    return new Error(`Gemini request failed: ${error.message}`);
  }
  const parsed = geminiErrorSchema.safeParse(error.response.data);
  const reason = parsed.success ? parsed.data.error.message : error.message;
  return new Error(`Gemini request failed with status ${error.response.status}: ${reason}`);
}
