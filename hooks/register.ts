import type { Register } from 'claude-code'

const WORDS = ['setup', 'status', 'restart', 'stop', 'help']

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'office',
      description: 'Open your pixel office. Also: setup, status, restart, stop',
      argumentHint: '[setup <folder> | status | restart | stop]',
      immediate: true,
    })

    return next(e)
  })

  on('command.run', { command: 'office' }, async ($, e) => {
    const typed = e.args.trim()
    const [, word = '', rest = ''] = /^(\S*)\s*([\s\S]*)$/.exec(typed) ?? []
    if (word && !WORDS.includes(word)) {
      return { text: `There is no /office ${word}. Use /office, or add one of: ${WORDS.join(', ')}.`, isTextDisplayOnly: true }
    }
    const port = /(?:^|\s)--port[ =](\d+)/.exec(rest)
    const now = /(?:^|\s)--now(?=\s|$)/.test(rest)
    const folder = rest.replace(/(?:^|\s)--(?:port[ =]\d+|now)(?=\s|$)/g, '').trim().replace(/^(["'])(.*)\1$/, '$2')
    const argv = ['node', `${$.plugin.root}/bin/office.js`, word || 'start', ...(port?.[1] ? ['--port', port[1]] : []), ...(now ? ['--now'] : []), ...(word === 'setup' && folder ? ['--', folder] : [])]

    try {
      const { stdout, stderr } = await $.process.run(argv, { stdin: '', timeoutMs: 60000, env: { OFFICE_COMMAND: '/office' } })

      return { text: `${stdout}${stderr}`.trim(), isTextDisplayOnly: true }
    } catch {
      return { text: 'The office needs Node 20 or newer. On a Mac: brew install node. Elsewhere: https://nodejs.org/en/download. Then type /office setup.', isTextDisplayOnly: true }
    }
  })
}
