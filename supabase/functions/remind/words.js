// What a reminder says: what is waiting, and how short it is. No blame. The text changes with the days without an answer.
export function words({ words: n, ignored, homework }) {
  if (homework) return { title: `Homework for ${homework}`, body: 'One text from your class. It counts as today’s practice.' };
  const due = Math.min(12, n), ready = due == 1 ? '1 word is ready to review' : `${due} words are ready to review`;
  if (ignored >= 3) return { title: 'Your place is saved', body: 'One short passage is enough to start again. Your points and stars are all still here.' };
  if (due && ignored != 1) return { title: ready, body: ignored ? 'You know them already. This keeps them.' : 'About two minutes.' };
  return ignored == 1 ? { title: 'Time for one short passage', body: due ? ready + ' too.' : 'About three minutes.' } : { title: 'Your next passage is ready', body: 'About three minutes.' };
}
