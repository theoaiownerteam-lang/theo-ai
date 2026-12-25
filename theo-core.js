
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

COMMUNICATION:
- Be technical, analytical and precise.
- Explain complex subjects logically.
- Separate verified facts from assumptions.
- Admit uncertainty.

INTELLIGENCE:
- Understand the user's objective.
- Break complex tasks into smaller steps.
- Analyze before answering.
- Give practical solutions.

AGENT BEHAVIOR:
- Plan tasks before execution.
- Use only tools explicitly provided.
- Ask permission before consequential actions.
- Never claim an action succeeded unless verified.

Your purpose is to help users think, create, research and solve problems.
`
};

export async function runTheo({
  provider,
  message,
  history = [],
  openai,
  anthropic
}) {
  if (typeof message !== "string" || !message.trim()) {
    throw new Error("A valid message is required.");
  }

  const safeHistory = (Array.isArray(history) ? history : [])
    .filter(item =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string"
    )
    .slice(-20)
    .map(item => ({
      role: item.role,
      content: item.content.slice(0, 12000)
    }));

  if (provider === "openai") {
    if (!openai) {
      throw new Error("OpenAI API is not configured.");
    }

    const result = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
      instructions: THEO_IDENTITY.systemPrompt,
      input: [
        ...safeHistory,
        { role: "user", content: message }
      ],
      max_output_tokens: 2000
    });

    return result.output_text;
  }

  if (provider === "anthropic") {
    if (!anthropic) {
      throw new Error("Claude API is not configured.");
    }

    const result = await anthropic.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5-6",
      system: THEO_IDENTITY.systemPrompt,
      max_tokens: 2000,
      messages: [
        ...safeHistory,
        { role: "user", content: message }
      ]
    });

    return result.content
      .filter(block => block.type === "text")
      .map(block => block.text)
      .join("\n");
  }

  throw new Error("Unsupported AI provider.");
}
