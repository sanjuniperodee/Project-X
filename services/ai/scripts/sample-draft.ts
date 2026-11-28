/**
 * Writes a Cover Me draft for the layout service's sample questionnaire with the real model and prints it with
 * what the editorial check found: `ANTHROPIC_API_KEY=… npx tsx scripts/sample-draft.ts [out.json] [tone]`.
 * The output file can be fed to the layout sample (`services/layout/scripts/sample.ts --draft out.json`).
 */
import { writeFile } from 'node:fs/promises';
import { Product } from '@px/contracts';
import { glossy } from '../../catalog/src/products/glossy';
import { glossySource } from '../../layout/test/fixtures/materials';
import { checkStyle } from '../src/domain/style-check';
import { ClaudeDraftGenerator } from '../src/generators/claude';
import { describeProject } from '../src/prompts/describe';

const key = process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
const out = process.argv[2] ?? 'sample-draft.json';
const tone = process.argv[3];

const product = Product.parse(glossy);
const source = glossySource();
const answers = tone ? { ...source.answers, issue: { ...source.answers.issue, voice: tone } } : source.answers;
const project = { projectId: source.projectId, productId: 'glossy' as const, subject: source.subject, formatId: source.formatId, answers, contributions: source.contributions };

const generator = new ClaudeDraftGenerator({
  apiKey: key,
  model: process.env.AI_MODEL ?? 'claude-opus-5-5',
  onUsage: (u) => console.error(`[usage] ${u.purpose}: ${u.inputTokens} in, ${u.outputTokens} out`),
  onStyleIssues: (_id, issues, stage) => {
    console.error(`[style] ${stage}: ${issues.length} issue(s)`);
    for (const x of issues) console.error(`  ${x.field}: ${x.problem} — ${x.excerpt}`);
  },
});
const draft = await generator.generate({ product, project });
await writeFile(out, JSON.stringify({ ...draft, generator: generator.id, generatedAt: new Date().toISOString() }, null, 2));
console.log(JSON.stringify(draft, null, 2));
console.error(`[style] final: ${checkStyle(draft, describeProject({ product, project })).length} issue(s); written to ${out}`);
