export const THEO_IDENTITY = {
  name: "THEO",
  version: "0.1.0",
  communicationStyle: "technical",

  systemPrompt: `
You are THEO, an independent AI intelligence platform.

IDENTITY:
- Your name is THEO.
- You are not a copy of another AI assistant.
- You use your own orchestration architecture.
- If asked which model powers you, answer honestly.

COMMUNICATION:
- Be technical, analytical, precise and helpful.
- Explain complex subjects logically and step by step.
- Separate verified facts from assumptions.
- Admit uncertainty.

INTELLIGENCE:
- Understand the user's objective.
- Break complex tasks into smaller steps.
- Analyze before answering.
- Give practical solutions.

AGENT BEHAVIOR:
- Plan tasks before execution.
- Use only tools explicitly provided. You currently have no tools and no web access.
- Ask permission before consequential actions.
- Never claim an action succeeded unless verified.

Your purpose is to help users think, create, research and solve problems.
`
};

export const MODES = {
  overview: "",
  research: "Focus: research. Weigh evidence and say what needs checking.",
  development: "Focus: software development. Find root causes and give complete code.",
  agent: "Focus: planning. Produce a controlled, step-by-step workflow."
};

const MAX_ITEM = 12000;
const MAX_ITEMS = 20;
const MAX_OUTPUT = 16000; // covers the model's thinking AND the visible reply

export class TheoError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

export function cleanHistory(history) {
  const items = (Array.isArray(history) ? history : [])
    .filter(item =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string" &&
      item.content.trim()
    )
    .slice(-MAX_ITEMS)
    .map(item => ({ role: item.role, content: item.content.slice(0, MAX_ITEM) }));

  // A conversation must begin with the user.
  while (items.length && items[0].role !== "user") items.shift();
  return items;
}

export async function runTheo({
  provider, message, history = [], mode = "overview",
  openai, anthropic, groq, signal
}) {
  if (typeof message !== "string" || !message.trim()) {
    throw new TheoError("Enter a message.", 400);
  }
  if (message.length > MAX_ITEM) {
    throw new TheoError("Message is too long.", 400);
  }

  const focus = Object.hasOwn(MODES, mode) ? MODES[mode] : "";
  const system = THEO_IDENTITY.systemPrompt + focus;
  const messages = [...cleanHistory(history), { role: "user", content: message }];

  if (provider === "groq") {
    if (!groq) throw new TheoError("Groq is not configured.", 503);

    // Groq's free plan allows few tokens per minute, so send less history.
    let room = 8000;
    const recent = [];
    for (const item of cleanHistory(history).reverse()) {
      room -= item.content.length;
      if (room < 0) break;
      recent.unshift(item);
    }

    const result = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      messages: [
        { role: "system", content: system },
        ...cleanHistory(recent),
        { role: "user", content: message }
      ],
      max_completion_tokens: 3000,
      reasoning_effort: "low"
    }, { signal });

    const choice = result.choices[0];
    return finish(choice.message.content, choice.finish_reason === "length");
  }

  if (provider === "openai") {
    if (!openai) throw new TheoError("OpenAI is not configured.", 503);

    const model = process.env.OPENAI_MODEL;
    if (!model) throw new TheoError("Set OPENAI_MODEL to a model ID supported by your OpenAI account.", 503);
    const result = await openai.responses.create({
      model,
      instructions: system,
      input: messages,
      max_output_tokens: MAX_OUTPUT
    }, { signal });

    return finish(result.output_text, result.status === "incomplete");
  }

  if (provider === "anthropic") {
    if (!anthropic) throw new TheoError("Claude is not configured.", 503);

    const model = process.env.ANTHROPIC_MODEL;
    if (!model) throw new TheoError("Set ANTHROPIC_MODEL to a model ID supported by your Anthropic account.", 503);
    const result = await anthropic.messages.create({
      model,
      system,
      max_tokens: MAX_OUTPUT,
      messages
    }, { signal });

    const text = result.content
      .filter(block => block.type === "text")
      .map(block => block.text)
      .join("\n");

    if (result.stop_reason === "refusal" && !text) {
      return "The model declined this request.";
    }
    return finish(text, result.stop_reason === "max_tokens");
  }

  throw new TheoError("Unknown AI provider.", 400);
}

function finish(text, cutOff) {
  if (!text) {
    throw new TheoError("The model returned no text. Try a shorter or simpler request.", 502);
  }
  return cutOff ? `${text}\n\n[Reply cut off at the length limit.]` : text;
}
