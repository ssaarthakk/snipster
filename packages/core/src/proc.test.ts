import { describe, expect, it } from 'vitest';
import { ProcessError } from './errors.ts';
import { runProcess, startProcess } from './proc.ts';

const node = process.execPath;

describe('runProcess', () => {
  it('returns the exit code, stdout and stderr', async () => {
    const script = 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)';
    await expect(runProcess(node, ['-e', script])).resolves.toEqual({
      code: 3,
      stdout: 'out',
      stderr: 'err',
    });
  });

  it('passes input on stdin', async () => {
    const script =
      'let s=""; process.stdin.on("data", d => s += d).on("end", () => console.log(s.length))';
    const input = 'x'.repeat(100_000);
    const result = await runProcess(node, ['-e', script], { input });
    expect(result.stdout.trim()).toBe('100000');
  });

  it('passes arguments verbatim, without a shell', async () => {
    const tricky = 'a "quoted" & | ; $HOME %PATH%';
    const result = await runProcess(node, ['-e', 'console.log(process.argv[1])', tricky]);
    expect(result.stdout.trim()).toBe(tricky);
  });

  it('reports complete stdout lines as they arrive', async () => {
    const lines: string[] = [];
    const script =
      'process.stdout.write("a\\r\\nb"); setTimeout(() => process.stdout.write("c\\n"), 50)';
    await runProcess(node, ['-e', script], { onLine: (line) => lines.push(line) });
    expect(lines).toEqual(['a', 'bc']);
  });

  it('delivers a final line that has no trailing newline', async () => {
    const lines: string[] = [];
    await runProcess(node, ['-e', 'process.stdout.write("last")'], {
      onLine: (l) => lines.push(l),
    });
    expect(lines).toEqual(['last']);
  });

  it('rejects instead of crashing when the line callback throws', async () => {
    const onLine = () => {
      throw new Error('not a protocol line');
    };
    const run = runProcess(node, ['-e', 'console.log("junk"); setTimeout(() => {}, 5000)'], {
      onLine,
    });
    await expect(run).rejects.toThrow('not a protocol line');
  });

  it('kills the process and rejects when it times out', async () => {
    const run = runProcess(node, ['-e', 'setTimeout(() => {}, 10_000)'], { timeoutMs: 200 });
    await expect(run).rejects.toThrow(/timed out/);
  });

  it('rejects with a ProcessError when the command does not exist', async () => {
    await expect(runProcess('snipster-no-such-binary', [])).rejects.toBeInstanceOf(ProcessError);
  });

  it('starts a process that keeps running until it is stopped', async () => {
    const stop = startProcess(node, ['-e', 'setInterval(() => {}, 1000)']);
    const exited = stop();
    expect(await exited).toBe(true);
  });
});
