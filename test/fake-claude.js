#!/usr/bin/env node
import fs from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'agents') {
  process.stdout.write(fs.readFileSync(process.env.FAKE_AGENTS, 'utf8'));
} else if (args.includes('--strict-mcp-config')) {
  const commands = [
    { name: 'compact', description: 'Free up context', argumentHint: '<optional instructions>', builtin: true },
    { name: 'clear', description: 'Start a new session', argumentHint: '[name]', aliases: ['reset', 'new'], builtin: true },
    { name: 'model', description: 'Set the AI model', argumentHint: '<model>', builtin: true },
    { name: 'rename', description: 'Rename this session', argumentHint: '[name]', builtin: true },
    { name: 'bug-bounty', description: 'What broke overnight (user)', argumentHint: '', source: 'user', descriptionEnding: ' (user)' },
    { name: 'langfuse:langfuse', description: 'Look at traces', argumentHint: '' },
    { name: '__hidden', description: '', argumentHint: '' },
  ];
  fs.appendFileSync(process.env.FAKE_CALLS, JSON.stringify({ args, cwd: process.cwd(), pid: process.pid }) + '\n');
  process.stdin.on('data', () => console.log(JSON.stringify({ type: 'control_response', response: { response: { commands, models: [{ value: 'opus', displayName: 'Opus 5.6' }, { value: 'haiku', displayName: 'Haiku 5.5' }] } } })));
} else {
  const prompt = fs.readFileSync(0, 'utf8');
  fs.appendFileSync(process.env.FAKE_CALLS, JSON.stringify({ args, prompt, cwd: process.cwd() }) + '\n');
  const out = (o) => console.log(JSON.stringify(o));
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/x/deploy.yaml' } }] } });
  setTimeout(() => {
    out({
      type: 'result', is_error: prompt.includes('fail'), duration_ms: 1234, total_cost_usd: 0.01,
      result: `## Summary\n\nFinished: **${prompt}**\n\n- Checked \`deploy.yaml\`\n- Found 2 stale replicas\n\n| Service | Status |\n|---|---|\n| api | healthy |\n| worker | restarted |`,
      permission_denials: prompt.includes('denied') ? [{ tool_name: 'Write', tool_input: { file_path: '/x/a.txt' } }] : [],
    });
  }, Number(process.env.FAKE_MS || 100));
}
