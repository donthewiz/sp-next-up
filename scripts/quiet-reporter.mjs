// Prints failures only, plus a one-line summary.
export default async function* quietReporter(source) {
  let pass = 0, fail = 0;
  for await (const e of source) {
    if (e.type === 'test:pass' && e.data.details?.type !== 'suite') pass++;
    if (e.type === 'test:fail' && e.data.details?.type !== 'suite') {
      fail++;
      const err = e.data.details?.error;
      yield `FAIL ${e.data.name}\n${err?.cause?.stack || err?.stack || err}\n`;
    }
  }
  yield `tests: ${pass} passed, ${fail} failed\n`;
  if (fail) process.exitCode = 1;
}
