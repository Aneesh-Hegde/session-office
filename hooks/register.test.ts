import type { CommandRunInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'

const office = (args: string) => ({ command: 'office', args }) as CommandRunInput

test('/office runs the office tool, and nothing else', async ($, on) => {
  const ran: (readonly string[])[] = []
  on('process.run', (_, e) => {
    ran.push(e.argv.slice(2))
    expect(e.init?.env?.OFFICE_COMMAND).toBe('/office')

    return { value: { exitCode: 0, stdout: 'The office is closed.\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const run = (args: string) => $.command.run(office(args))

  expect((await run('')).text).toBe('The office is closed.')
  await run('setup ~/my code --port 4600')
  await run('setup --no-open')
  await run('stop --now')
  expect((await run('explode; rm -rf /')).text).toMatch(/There is no \/office explode/)
  expect(ran).toEqual([['start'], ['setup', '--port', '4600', '--', '~/my code'], ['setup', '--', '--no-open'], ['stop', '--now']])
})

test('it says what to do when Node is missing', async ($, on) => {
  on('process.run', () => {
    throw new Error('ENOENT')
  })

  expect((await $.command.run(office(''))).text).toMatch(/brew install node/)
})
