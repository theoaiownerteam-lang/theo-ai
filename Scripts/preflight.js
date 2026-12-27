import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (!existsSync(envPath)) {
  console.error('FAIL: .env is missing. Copy .env.example to .env and configure it first.');
  process.exit(1);
}
for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith('#')) continue;
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!match) continue;
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  else value = value.replace(/\s+#.*$/, '').trim();
  process.env[match[1]] = value;
}
const errors = [];
const warnings = [];
const required = (name, message) => {
  if (!process.env[name]?.trim()) errors.push(`${name}: ${message}`);
};

required('DOMAIN', 'set your real public domain (hostname only; no https://).');
required('ADMIN_EMAIL', 'set an email address you control for the first administrator.');
required('ADMIN_PASSWORD', 'set a unique administrator password of at least 16 characters.');
if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 16) errors.push('ADMIN_PASSWORD: must be at least 16 characters.');
if (process.env.ADMIN_PASSWORD === 'replace-with-a-unique-password-at-least-16-characters') errors.push('ADMIN_PASSWORD: replace the sample password.');

const domain = process.env.DOMAIN?.trim();
if (domain) {
  try {
    const parsed = new URL(`https://${domain}`);
    if (parsed.hostname !== domain || !domain.includes('.') || /example|localhost|\.test$/i.test(domain)) errors.push('DOMAIN: use a real registered domain, without a URL scheme or path.');
  } catch { errors.push('DOMAIN: enter a valid domain name.'); }
}

const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim() && process.env.OPENAI_MODEL?.trim());
const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim() && process.env.ANTHROPIC_MODEL?.trim());
if (!hasGroq && !hasOpenAI && !hasAnthropic) errors.push('AI provider: configure a Groq key, or an OpenAI/Anthropic key and model ID.');
if ((process.env.OPENAI_API_KEY && !process.env.OPENAI_MODEL) || (process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_MODEL)) warnings.push('An optional provider key is present without its model ID; that provider will not work.');

for (const file of ['public/privacy.html', 'public/terms.html']) {
  const content = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  if (/\[[^\]]*(?:your|specify|legal name|contact|jurisdiction|location)[^\]]*\]/i.test(content)
      || /starter privacy notice|replace the operator|specify after legal review/i.test(content)) {
    errors.push(`${file}: replace all legal/contact placeholders with accurate operator details and review the notice.`);
  }
}

if (!existsSync(fileURLToPath(new URL('../package-lock.json', import.meta.url)))) warnings.push('package-lock.json is absent. Generate and commit it with npm install before treating builds as reproducible.');
if (process.env.NODE_ENV !== 'production') warnings.push('NODE_ENV is not production; set NODE_ENV=production for public deployment.');
if (process.env.THEO_DB_PATH !== '/data/theo.sqlite') warnings.push('Confirm THEO_DB_PATH points to persistent storage on your server.');

for (const warning of warnings) console.warn(`WARN: ${warning}`);
for (const error of errors) console.error(`FAIL: ${error}`);
if (errors.length) {
  console.error(`\nPreflight failed: ${errors.length} item(s) must be fixed before public launch.`);
  process.exit(1);
}
console.log('Preflight passed. Complete the live staging checks and backup-restore test before opening public registration.');
