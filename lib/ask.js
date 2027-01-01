import { spawn } from 'node:child_process';
import { childEnv, UserError } from './office.js';

export function ask({ bin = 'claude', cwd, prompt, model = 'haiku', schema, mcpTools, timeout = 120000 }) {
  const args = ['-p', '--model', model, '--no-session-persistence', '--permission-prompts', 'none', '--output-format', 'json'];
  if (schema) args.push('--json-schema', JSON.stringify(schema));
  if (mcpTools) args.push('--tools', 'ToolSearch', '--allowedTools', 'ToolSearch', ...mcpTools);
  else args.push('--strict-mcp-config', '--tools', '');
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, env: childEnv(), timeout });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    child.on('error', () => reject(new UserError('Could not start Claude.')));
    child.on('close', () => {
      try {
        const r = JSON.parse(out);
        if (r.is_error || (schema && !r.structured_output)) throw new Error();
        resolve(schema ? r.structured_output : r.result);
      } catch {
        reject(new UserError('Claude did not answer. Try again in a moment.'));
      }
    });
  });
}
