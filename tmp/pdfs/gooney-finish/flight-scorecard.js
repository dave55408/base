const storagePrefix = 'alpine-flight-scorecard-v1:';

function readScore(raw) {
  try {
    const record = JSON.parse(raw);
    if (record && Number.isFinite(record.score) && Array.isArray(record.rows) && record.rows.every(row =>
      row && typeof row.label === 'string' && Number.isFinite(row.points) && Number.isFinite(row.max)
    )) return { ...record, completed: record.completed !== false };
  } catch {
    // A damaged entry should leave the rest of the scorecard readable.
  }
  return null;
}

export function createFlightScorecard(storage) {
  const sessionScores = new Map();
  const storageForScores = () => storage ?? globalThis.localStorage;

  function bestFor(gameId) {
    let best = sessionScores.get(gameId) ?? null;
    const gamePrefix = storagePrefix + gameId + ':';
    try {
      const saved = storageForScores();
      for (const key of Object.keys(saved)) {
        if (!key.startsWith(gamePrefix)) continue;
        const record = readScore(saved.getItem(key));
        if (record && (!best || record.score > best.score)) best = record;
      }
    } catch {
      // Scores can still be viewed for this session when browser storage is unavailable.
    }
    return best;
  }

  function record(gameId, result) {
    const completed = result.completed !== false;
    if (!completed && (gameId !== 'obstacle-course' || result.score <= 0)) return;
    if (result.score < (bestFor(gameId)?.score ?? 0)) return;
    const entry = {
      score: result.score,
      completed,
      rows: result.rows.map(({ label, points, max }) => ({ label, points, max })),
    };
    sessionScores.set(gameId, entry);
    try {
      // A score-specific key keeps simultaneous attempts from overwriting a better score.
      storageForScores().setItem(storagePrefix + gameId + ':' + entry.score, JSON.stringify(entry));
    } catch {
      // Keep the entry in the current session if saving fails.
    }
  }

  return { bestFor, record };
}
