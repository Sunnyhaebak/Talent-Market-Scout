import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  BaseChatModel,
  type BaseChatModelCallOptions,
} from "@langchain/core/language_models/chat_models";
import {
  AIMessage,
  type BaseMessage,
  isAIMessage,
  isHumanMessage,
  isSystemMessage,
  isToolMessage,
} from "@langchain/core/messages";
import type { ChatResult } from "@langchain/core/outputs";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";

export const PRIMARY_MODEL = "gemini-4-hydrogen";
export const FALLBACK_MODEL = "gemini-3.5-flash-lite";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      "GEMINI_API_KEY is not configured in server environment variables."
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedClient;
}

function zodSchemaToGeminiSchema(schema: z.ZodTypeAny): Record<string, any> {
  // Use Zod v4 built-in toJSONSchema when available, then map JSON schema types to @google/genai Type
  let jsonSchema: Record<string, any>;
  try {
    jsonSchema = z.toJSONSchema(schema) as Record<string, any>;
  } catch {
    return { type: Type.OBJECT, properties: {} };
  }
  return convertJsonSchemaNode(jsonSchema);
}

function convertJsonSchemaNode(node: Record<string, any>): Record<string, any> {
  if (!node || typeof node !== "object") return { type: Type.STRING };
  const out: Record<string, any> = {};

  if (node.description) out.description = String(node.description);
  if (Array.isArray(node.enum)) out.enum = node.enum.map(String);

  switch (node.type) {
    case "object": {
      out.type = Type.OBJECT;
      const props: Record<string, any> = {};
      if (node.properties && typeof node.properties === "object") {
        for (const [key, val] of Object.entries(node.properties)) {
          props[key] = convertJsonSchemaNode(val as Record<string, any>);
        }
      }
      out.properties = props;
      if (Array.isArray(node.required) && node.required.length > 0) {
        out.required = node.required;
      }
      break;
    }
    case "array": {
      out.type = Type.ARRAY;
      out.items = node.items
        ? convertJsonSchemaNode(node.items as Record<string, any>)
        : { type: Type.STRING };
      break;
    }
    case "integer":
      out.type = Type.INTEGER;
      break;
    case "number":
      out.type = Type.NUMBER;
      break;
    case "boolean":
      out.type = Type.BOOLEAN;
      break;
    default:
      if (Array.isArray(node.anyOf)) {
        const nonNull = node.anyOf.find(
          (item: Record<string, any>) => item.type !== "null"
        );
        if (nonNull) {
          return convertJsonSchemaNode({
            ...nonNull,
            description: node.description || nonNull.description,
          });
        }
      }
      out.type = Type.STRING;
      break;
  }

  return out;
}

function toGeminiContents(messages: BaseMessage[]): {
  systemInstruction?: string;
  contents: Array<{ role: string; parts: Array<Record<string, any>> }>;
} {
  const systemParts: string[] = [];
  const contents: Array<{ role: string; parts: Array<Record<string, any>> }> = [];

  for (const msg of messages) {
    const textContent =
      typeof msg.content === "string"
        ? msg.content
        : JSON.stringify(msg.content);

    if (isSystemMessage(msg)) {
      systemParts.push(textContent);
    } else if (isHumanMessage(msg)) {
      contents.push({
        role: "user",
        parts: [{ text: textContent }],
      });
    } else if (isAIMessage(msg)) {
      const parts: Array<Record<string, any>> = [];
      if (textContent) {
        parts.push({ text: textContent });
      }
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        for (const tc of msg.tool_calls) {
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.args ?? {},
            },
          });
        }
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
    } else if (isToolMessage(msg)) {
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: msg.name || "tool_result",
              response: { result: textContent },
            },
          },
        ],
      });
    }
  }

  return {
    systemInstruction:
      systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
    contents:
      contents.length > 0
        ? contents
        : [{ role: "user", parts: [{ text: "Continue." }] }],
  };
}

export interface GeminiChatModelParams {
  model?: string;
  boundTools?: StructuredToolInterface[];
}

interface GeminiCallOptions extends BaseChatModelCallOptions {
  tools?: StructuredToolInterface[];
}

/**
 * LangChain BaseChatModel backed directly by the official @google/genai SDK.
 * Supports bindTools() for real LangChain @tool function calling and fallback model recovery.
 */
export class GeminiChatModel extends BaseChatModel<GeminiCallOptions> {
  model: string;
  boundTools: StructuredToolInterface[];

  constructor(params: GeminiChatModelParams = {}) {
    super({});
    this.model = params.model ?? PRIMARY_MODEL;
    this.boundTools = params.boundTools ?? [];
  }

  _llmType(): string {
    return "google_genai_sdk";
  }

  bindTools(tools: StructuredToolInterface[]): GeminiChatModel {
    return new GeminiChatModel({
      model: this.model,
      boundTools: tools,
    });
  }

  async _generate(
    messages: BaseMessage[],
    options: this["ParsedCallOptions"]
  ): Promise<ChatResult> {
    const ai = getGeminiClient();
    const { systemInstruction, contents } = toGeminiContents(messages);
    const activeTools = options?.tools?.length ? options.tools : this.boundTools;

    const functionDeclarations = activeTools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: zodSchemaToGeminiSchema(t.schema as z.ZodTypeAny),
    }));

    const modelsToTry = [this.model, FALLBACK_MODEL].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );

    let lastError: unknown;
    for (let idx = 0; idx < modelsToTry.length; idx++) {
      const modelName = modelsToTry[idx];
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction,
            ...(modelName === PRIMARY_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            ...(functionDeclarations.length > 0
              ? { tools: [{ functionDeclarations }] }
              : {}),
          },
        });

        const parts = response.candidates?.[0]?.content?.parts ?? [];
        const toolCalls = parts
          .filter((p) => p.functionCall)
          .map((p, tcIdx) => ({
            id: `call_${Date.now()}_${tcIdx}`,
            name: p.functionCall!.name ?? "",
            args: (p.functionCall!.args as Record<string, any>) ?? {},
            type: "tool_call" as const,
          }));

        const text = response.text ?? "";
        const message = new AIMessage({
          content: text,
          tool_calls: toolCalls,
        });

        return {
          generations: [{ text, message }],
        };
      } catch (err) {
        lastError = err;
        if (idx < modelsToTry.length - 1) {
          await new Promise((r) => setTimeout(r, 800 * (idx + 1)));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Gemini model generation failed.");
  }
}

/**
 * Structured output helper using @google/genai responseSchema + Zod validation,
 * with exponential backoff on transient errors, malformed-output retries, and fallback model.
 */
export async function invokeStructuredOutput<T extends z.ZodTypeAny>(
  schema: T,
  systemInstruction: string,
  userPrompt: string
): Promise<{ data: z.infer<T>; modelUsed: string; retries: number }> {
  const ai = getGeminiClient();
  const geminiSchema = convertJsonSchemaNode(
    z.toJSONSchema(schema) as Record<string, any>
  );

  const attempts = [
    { model: PRIMARY_MODEL, repairHint: "" },
    {
      model: PRIMARY_MODEL,
      repairHint:
        "\n\nIMPORTANT: Ensure strictly valid JSON matching all required fields and enums.",
    },
    {
      model: FALLBACK_MODEL,
      repairHint:
        "\n\nCRITICAL: Return ONLY valid JSON matching the exact schema.",
    },
    {
      model: FALLBACK_MODEL,
      repairHint:
        "\n\nCRITICAL: Output strict JSON matching all required fields.",
    },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: `${userPrompt}${attempt.repairHint}`,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: geminiSchema as any,
          ...(attempt.model === PRIMARY_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
      const rawText = (response.text ?? "{}").trim();
      const parsedJson = JSON.parse(rawText);
      const validated = schema.parse(parsedJson);
      return { data: validated, modelUsed: attempt.model, retries: i };
    } catch (err) {
      lastError = err;
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      }
    }
  }

  throw new Error(
    `Structured LLM output failed validation after retries and fallback: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}
