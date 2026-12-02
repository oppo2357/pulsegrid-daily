import { reddit } from '@devvit/web/server';
import { dateKeyToDayNumber, toUtcDateKey } from '../../shared/engine';

export const createPost = async () => {
  const today = toUtcDateKey();
  const dayNum = dateKeyToDayNumber(today);
  return await reddit.submitCustomPost({
    title: `⚡ PulseGrid #${dayNum} (${today}) — Daily Optical Circuit Puzzle`,
  });
};
